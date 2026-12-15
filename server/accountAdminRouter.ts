import {and,desc,eq,ne} from "drizzle-orm";
import {z} from "zod";
import {TRPCError} from "@trpc/server";
import {adminProcedure,protectedProcedure,router} from "./_core/trpc";
import {getDb} from "./db";
import {users,handymanAccountStates,handymanAccountEvents,notifications} from "../drizzle/schema";
import {accountManagementEnabled,accountState,commissionRestriction} from "./accountAccess";
import {accountStatuses,effectiveAccountStatus} from "../shared/accountModeration";
import {sendCommunicationEmail} from "./email";
import {sendTransactionalSms,normalizePhoneNumber} from "./sms";
import {smsUpgradeEnabled,matchingSmsAccounts,isSmsSuppressed} from "./smsLedger";
const id=z.number().int().positive();
function requireEnabled(){if(!accountManagementEnabled())throw new TRPCError({code:"PRECONDITION_FAILED",message:"Account management is not enabled."});}
const inputSchema=z.object({userId:id,action:z.enum(["status","message","warning","note"]),status:z.enum(accountStatuses).optional(),reason:z.string().trim().min(2).max(160),message:z.string().trim().min(3).max(2000),duration:z.enum(["indefinite","24h","7d","30d"]).default("indefinite"),email:z.boolean().default(false),sms:z.boolean().default(false)});
const durationMs={"24h":86400000,"7d":7*86400000,"30d":30*86400000};
export const accountAdminRouter=router({
 enabled:adminProcedure.query(()=>accountManagementEnabled()),
 detail:adminProcedure.input(z.object({userId:id})).query(async({input})=>{
   requireEnabled();const db=await getDb();
   const [person]=await db.select({id:users.id,name:users.name,email:users.email,phoneNumber:users.phoneNumber,smsConsent:users.smsConsent,smsOptedOutAt:users.smsOptedOutAt}).from(users).where(and(eq(users.id,input.userId),eq(users.role,"user"),eq(users.userType,"handyman"))).limit(1);
   if(!person)throw new TRPCError({code:"NOT_FOUND"});
   const state=await accountState(person.id,db);
   const history=await db.select().from(handymanAccountEvents).where(eq(handymanAccountEvents.userId,person.id)).orderBy(desc(handymanAccountEvents.id)).limit(100);
   return {person,status:effectiveAccountStatus(state),state,history,commissionRestricted:await commissionRestriction(person.id,db)};
 }),
 mine:protectedProcedure.input(z.object({userId:id})).query(async({ctx,input})=>{
   if(input.userId!==ctx.user.id)throw new TRPCError({code:"FORBIDDEN"});
   if(!accountManagementEnabled()||ctx.user.role==="admin")return {enabled:false,status:"active" as const,notice:null,history:[]};
   const db=await getDb(),state=await accountState(ctx.user.id,db);
   const history=await db.select({id:handymanAccountEvents.id,action:handymanAccountEvents.action,reason:handymanAccountEvents.reason,message:handymanAccountEvents.message,createdAt:handymanAccountEvents.createdAt}).from(handymanAccountEvents).where(and(eq(handymanAccountEvents.userId,ctx.user.id),ne(handymanAccountEvents.action,"note"))).orderBy(desc(handymanAccountEvents.id)).limit(20);
   const manual=effectiveAccountStatus(state),financial=await commissionRestriction(ctx.user.id,db);
   const status=manual==="active"&&financial?"restricted":manual;
   return {enabled:true,status,notice:manual!=="active"&&state?{reason:state.reason,message:state.message,expiresAt:state.expiresAt}:financial?{reason:"Outstanding job commission",message:"Review the commission requests below. Paying or resolving all restricted requests restores access unless a separate restriction remains.",expiresAt:null}:null,history};
 }),
 saveAction:adminProcedure.input(inputSchema).mutation(async({ctx,input})=>{
   requireEnabled();
   if(input.action==="status"&&!input.status)throw new TRPCError({code:"BAD_REQUEST",message:"Choose a status."});
   if(input.action!=="status"&&input.status)throw new TRPCError({code:"BAD_REQUEST",message:"Only status actions can change access."});
   if(input.action==="note"&&(input.email||input.sms))throw new TRPCError({code:"BAD_REQUEST",message:"Private notes cannot be sent."});
   const db=await getDb();
   const result=await db.transaction(async tx=>{
     const [person]=await tx.select({id:users.id,name:users.name,email:users.email,emailVerified:users.emailVerified,phoneNumber:users.phoneNumber,smsConsent:users.smsConsent,smsOptedOutAt:users.smsOptedOutAt}).from(users).where(and(eq(users.id,input.userId),eq(users.role,"user"),eq(users.userType,"handyman"))).for("update");
     if(!person||person.id===ctx.user.id)throw new TRPCError({code:"FORBIDDEN",message:"Only non-admin handyman accounts can be managed."});
     const state=await accountState(person.id,tx),previousStatus=effectiveAccountStatus(state);
     const status=input.action==="status"?input.status!:previousStatus;
     const expiresAt=input.action==="status"&&status!=="active"&&input.duration!=="indefinite"?new Date(Date.now()+durationMs[input.duration]):null;
     if(input.action==="status"){
       const values={status,reason:input.reason,message:input.message,expiresAt,updatedBy:ctx.user.id};
       await tx.insert(handymanAccountStates).values({userId:person.id,...values}).onDuplicateKeyUpdate({set:values});
     }
     await tx.insert(handymanAccountEvents).values({userId:person.id,adminId:ctx.user.id,action:input.action,previousStatus,status,reason:input.reason,message:input.message,expiresAt});
     const title=input.action==="status"?(status==="active"?"Account access restored":"Account "+status):input.action==="warning"?"SaskHandy account warning":"Message from SaskHandy";
     if(input.action!=="note")await tx.insert(notifications).values({userId:person.id,type:"system",title,message:input.reason+"\n"+input.message,link:"/handyman/dashboard"});
     return {person,status,title};
   });
   // Keep external delivery outside the database transaction; never roll back a saved notice on delivery failure.
   let emailResult="not requested",smsResult="not requested";
   if(input.email){
     if(!result.person.email||!result.person.emailVerified)emailResult="skipped: no verified email";
     else try{await sendCommunicationEmail({to:result.person.email,subject:result.title,body:input.reason+"\n"+input.message,path:"/handyman/dashboard"});emailResult="submitted";}catch{emailResult="failed";}
   }
   if(input.sms)try{
     const phone=normalizePhoneNumber(result.person.phoneNumber);
     if(!smsUpgradeEnabled())smsResult="skipped: SMS workspace disabled";
     else if(!phone||!result.person.smsConsent||result.person.smsOptedOutAt||await isSmsSuppressed(phone))smsResult="skipped: recipient unavailable or opted out";
     else {const accounts=await matchingSmsAccounts(phone);if(accounts.length!==1||accounts[0].id!==result.person.id||!accounts[0].smsConsent||accounts[0].smsOptedOutAt)smsResult="skipped: recipient could not be verified";else{const sent=await sendTransactionalSms({label:"account notice",user:{...result.person,phoneNumber:phone},adminId:ctx.user.id,interactive:true,body:"SaskHandy: "+result.title+". Sign in to view the account notice."});smsResult=sent?"submitted":"skipped or failed";}}
   }catch{smsResult="failed";}
   return {status:result.status,emailResult,smsResult};
 })
});
