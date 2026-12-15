import {z} from "zod";
import {TRPCError} from "@trpc/server";
import {and,desc,eq,isNull,sql,or,inArray,like} from "drizzle-orm";
import {router,adminProcedure} from "./_core/trpc";
import {getDb} from "./db";
import {smsMessages,communicationEvents,users} from "../drizzle/schema";
import {smsUpgradeEnabled,matchingSmsAccounts,isSmsSuppressed} from "./smsLedger";
import {sendTransactionalSms,normalizePhoneNumber} from "./sms";
const unreadCondition=and(eq(smsMessages.direction,"inbound"),isNull(smsMessages.readAt))!;
const failedCondition=and(eq(smsMessages.direction,"outbound"),inArray(smsMessages.status,["failed","undelivered","canceled"]))!;
const exceptionCondition=or(eq(communicationEvents.status,"failed"),eq(communicationEvents.status,"claimed"))!;
const phoneInput=z.string().regex(/^\+\d{10,15}$/);
const pageInput=z.number().int().min(0).max(100000).default(0);
async function summaryCounts(){
 const db=await getDb();
 const [[unread],[failed],[exceptions]]=await Promise.all([
  db.select({n:sql<number>`count(*)`}).from(smsMessages).where(unreadCondition),
  db.select({n:sql<number>`count(*)`}).from(smsMessages).where(failedCondition),
  db.select({n:sql<number>`count(*)`}).from(communicationEvents).where(exceptionCondition),
 ]);
 return {unread:Number(unread?.n||0),failed:Number(failed?.n||0),exceptions:Number(exceptions?.n||0)};
}
function requireEnabled(){if(!smsUpgradeEnabled())throw new TRPCError({code:"PRECONDITION_FAILED",message:"SMS inbox is disabled."});}
export const smsAdminRouter=router({
 enabled:adminProcedure.query(()=>smsUpgradeEnabled()),
 recipients:adminProcedure.input(z.object({search:z.string().trim().min(2).max(100)})).query(async({input})=>{
  requireEnabled();const db=await getDb();
  // Literal substring search, not a user-controlled LIKE pattern.
  const rows=await db.select({id:users.id,name:users.name,phoneNumber:users.phoneNumber,userType:users.userType,smsConsent:users.smsConsent,smsOptedOutAt:users.smsOptedOutAt}).from(users)
   .where(and(eq(users.role,"user"),sql`locate(lower(${input.search}), lower(${users.name})) > 0`)).orderBy(users.name,users.id).limit(20);
  return Promise.all(rows.map(async row=>{
   const phone=normalizePhoneNumber(row.phoneNumber);
   const blocked=!phone?"No valid phone number.":!row.smsConsent||row.smsOptedOutAt?"SMS consent missing or withdrawn.":await isSmsSuppressed(phone)?"Number opted out.":(await matchingSmsAccounts(phone)).length!==1?"Number not uniquely associated with an account.":null;
   return {id:row.id,name:row.name,userType:row.userType,phone,blocked};
  }));
 }),
 recipientById:adminProcedure.input(z.object({userId:z.number().int().positive()})).query(async({input})=>{
  requireEnabled();const db=await getDb();
  const [row]=await db.select({id:users.id,name:users.name,phoneNumber:users.phoneNumber,userType:users.userType,smsConsent:users.smsConsent,smsOptedOutAt:users.smsOptedOutAt}).from(users).where(and(eq(users.id,input.userId),eq(users.role,"user"))).limit(1);
  if(!row)throw new TRPCError({code:"NOT_FOUND"});
  const phone=normalizePhoneNumber(row.phoneNumber);
  const matches=phone&&row.smsConsent&&!row.smsOptedOutAt?await matchingSmsAccounts(phone):[];
  const blocked=!phone?"No valid phone number.":!row.smsConsent||row.smsOptedOutAt?"SMS consent missing or withdrawn.":await isSmsSuppressed(phone)?"Number opted out.":matches.length!==1||matches[0].id!==row.id?"Number not uniquely associated with this account.":null;
  return {id:row.id,name:row.name,userType:row.userType,phone,blocked};
 }),
 compose:adminProcedure.input(z.object({userId:z.number().int().positive(),phone:phoneInput,body:z.string().trim().min(1).max(480),confirmPermission:z.literal(true)})).mutation(async({input,ctx})=>{
  requireEnabled();const db=await getDb();
  const [user]=await db.select({id:users.id,phoneNumber:users.phoneNumber,smsConsent:users.smsConsent,smsOptedOutAt:users.smsOptedOutAt}).from(users).where(and(eq(users.id,input.userId),eq(users.role,"user"))).limit(1);
  const phone=normalizePhoneNumber(user?.phoneNumber);
  if(!user||!phone||phone!==input.phone||!user.smsConsent||user.smsOptedOutAt||await isSmsSuppressed(phone))throw new TRPCError({code:"BAD_REQUEST",message:"Recipient unavailable or SMS consent missing. Search again."});
  const matches=await matchingSmsAccounts(phone);
  if(matches.length!==1||matches[0].id!==user.id||!matches[0].smsConsent||matches[0].smsOptedOutAt)throw new TRPCError({code:"BAD_REQUEST",message:"Recipient or consent could not be verified."});
  const sent=await sendTransactionalSms({label:"admin customer service",user:{...user,phoneNumber:phone},body:"SaskHandy: "+input.body,adminId:ctx.user.id,interactive:true});
  if(!sent)throw new TRPCError({code:"PRECONDITION_FAILED",message:"SMS was not accepted."});
  return {success:true,phone};
 }),
 summary:adminProcedure.query(async()=>{requireEnabled();return summaryCounts();}),
 conversations:adminProcedure.input(z.object({filter:z.enum(["all","unread","failed"]).default("all"),search:z.string().trim().max(30).default(""),page:pageInput})).query(async({input})=>{
  requireEnabled();const db=await getDb(),size=25;
  const digits=input.search.replace(/\D/g,"");
  if(input.search&&!digits)return {rows:[],hasMore:false};
  const unread=sql<number>`sum(case when ${unreadCondition} then 1 else 0 end)`;
  const failed=sql<number>`sum(case when ${failedCondition} then 1 else 0 end)`;
  const latest=sql<Date>`max(${smsMessages.createdAt})`;
  const grouped=await db.select({phone:smsMessages.phone,lastAt:latest,unread,failed}).from(smsMessages)
    .where(digits?like(smsMessages.phone,"%"+digits+"%"):undefined)
    .groupBy(smsMessages.phone).having(input.filter==="unread"?sql`${unread}>0`:input.filter==="failed"?sql`${failed}>0`:undefined)
    .orderBy(desc(latest),smsMessages.phone).limit(size+1).offset(input.page*size);
  const rows=await Promise.all(grouped.slice(0,size).map(async g=>{
   const [last]=await db.select({body:smsMessages.body,direction:smsMessages.direction,status:smsMessages.status,label:smsMessages.label,name:users.name}).from(smsMessages).leftJoin(users,eq(smsMessages.userId,users.id)).where(eq(smsMessages.phone,g.phone)).orderBy(desc(smsMessages.createdAt),desc(smsMessages.id)).limit(1);
   return {...g,unread:Number(g.unread),failed:Number(g.failed),preview:last?.body.slice(0,150)||"",direction:last?.direction,status:last?.status,name:last?.name||null};
  }));
  return {rows,hasMore:grouped.length>size};
 }),
 thread:adminProcedure.input(z.object({phone:phoneInput,page:pageInput})).query(async({input})=>{
  requireEnabled();const db=await getDb(),size=40;
  const [rows,anchors,accounts,suppressed]=await Promise.all([
   db.select().from(smsMessages).where(eq(smsMessages.phone,input.phone)).orderBy(desc(smsMessages.createdAt),desc(smsMessages.id)).limit(size+1).offset(input.page*size),
   db.select({id:smsMessages.id,label:smsMessages.label}).from(smsMessages).where(and(eq(smsMessages.phone,input.phone),eq(smsMessages.direction,"inbound"))).orderBy(desc(smsMessages.createdAt),desc(smsMessages.id)).limit(1),
   matchingSmsAccounts(input.phone),isSmsSuppressed(input.phone)
  ]);
  const anchor=anchors[0];
  const blocked=suppressed||anchor?.label==="opt-out"?"This number has opted out.":accounts.length>1?"Multiple accounts use this number.":accounts.some(a=>!a.smsConsent||a.smsOptedOutAt)?"Account SMS consent is missing.":!anchor?"No incoming customer message to reply to.":null;
  return {rows:rows.slice(0,size),hasMore:rows.length>size,account:accounts.length===1?{id:accounts[0].id,name:accounts[0].name}:null,ambiguous:accounts.length>1,replyId:blocked?null:anchor?.id??null,blocked};
 }),
 readShown:adminProcedure.input(z.object({phone:phoneInput,ids:z.array(z.string().uuid()).min(1).max(40)})).mutation(async({input})=>{
  requireEnabled();const db=await getDb();
  await db.update(smsMessages).set({readAt:new Date()}).where(and(eq(smsMessages.phone,input.phone),inArray(smsMessages.id,input.ids),unreadCondition));
  return {success:true};
 }),
 exceptions:adminProcedure.input(z.object({page:pageInput})).query(async({input})=>{
  requireEnabled();const db=await getDb(),size=30;
  const rows=await db.select().from(communicationEvents).where(exceptionCondition).orderBy(desc(communicationEvents.createdAt),communicationEvents.eventKey).limit(size+1).offset(input.page*size);
  return {rows:rows.slice(0,size),hasMore:rows.length>size};
 }),
 list:adminProcedure.query(async()=>{
  requireEnabled();const db=await getDb();
  const rows=await db.select().from(smsMessages).orderBy(desc(smsMessages.createdAt)).limit(100);
  const [count]=await db.select({n:sql<number>`count(*)`}).from(smsMessages).where(and(eq(smsMessages.direction,"inbound"),isNull(smsMessages.readAt)));
  const exceptions=await db.select().from(communicationEvents).where(or(eq(communicationEvents.status,"failed"),eq(communicationEvents.status,"claimed"))).orderBy(desc(communicationEvents.createdAt)).limit(50);
  return {rows,unread:Number(count?.n||0),exceptions};
 }),
 read:adminProcedure.input(z.object({id:z.string().uuid()})).mutation(async({input})=>{
  requireEnabled();const db=await getDb();await db.update(smsMessages).set({readAt:new Date()}).where(and(eq(smsMessages.id,input.id),eq(smsMessages.direction,"inbound")));return {success:true};
 }),
 reply:adminProcedure.input(z.object({id:z.string().uuid(),body:z.string().trim().min(1).max(480),confirmPermission:z.literal(true)})).mutation(async({input,ctx})=>{
  requireEnabled();const db=await getDb();
  const [row]=await db.select().from(smsMessages).where(and(eq(smsMessages.id,input.id),eq(smsMessages.direction,"inbound"))).limit(1);
  if(!row||row.label==="opt-out"||await isSmsSuppressed(row.phone))throw new TRPCError({code:"BAD_REQUEST",message:"Reply unavailable: recipient opted out or message missing."});
  const accounts=await matchingSmsAccounts(row.phone);
  if(accounts.length>1||accounts.some(a=>!a.smsConsent||a.smsOptedOutAt))throw new TRPCError({code:"BAD_REQUEST",message:"Consent is missing or phone belongs to multiple accounts."});
  const sent=await sendTransactionalSms({label:"admin reply",user:{id:accounts[0]?.id,phoneNumber:row.phone,smsConsent:true},body:"SaskHandy: "+input.body,adminId:ctx.user.id,interactive:true});
  if(!sent)throw new TRPCError({code:"PRECONDITION_FAILED",message:"SMS was not accepted."});
  return {success:true};
 })
});
