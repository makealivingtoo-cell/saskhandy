import {z} from "zod";
import {TRPCError} from "@trpc/server";
import {and,desc,eq,isNull,sql} from "drizzle-orm";
import {router,adminProcedure} from "./_core/trpc";
import {getDb} from "./db";
import {smsMessages} from "../drizzle/schema";
import {smsUpgradeEnabled,matchingSmsAccounts,isSmsSuppressed} from "./smsLedger";
import {sendTransactionalSms} from "./sms";
function requireEnabled(){if(!smsUpgradeEnabled())throw new TRPCError({code:"PRECONDITION_FAILED",message:"SMS inbox is disabled."});}
export const smsAdminRouter=router({
 enabled:adminProcedure.query(()=>smsUpgradeEnabled()),
 list:adminProcedure.query(async()=>{
  requireEnabled();const db=await getDb();
  const rows=await db.select().from(smsMessages).orderBy(desc(smsMessages.createdAt)).limit(100);
  const [count]=await db.select({n:sql<number>`count(*)`}).from(smsMessages).where(and(eq(smsMessages.direction,"inbound"),isNull(smsMessages.readAt)));
  return {rows,unread:Number(count?.n||0)};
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
