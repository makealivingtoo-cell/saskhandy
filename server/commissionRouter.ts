import {and,eq,desc,sql} from "drizzle-orm";
import {TRPCError} from "@trpc/server";
import {z} from "zod";
import {adminProcedure,protectedProcedure,router} from "./_core/trpc";
import {getDb} from "./db";
import {accountManagementEnabled} from "./accountAccess";
import {stripe} from "./stripe";
import {externalJobCompletions,commissionRequests,commissionEvents,jobs,payments,users,notifications} from "../drizzle/schema";
import {marketplaceCommissionCents,commissionPaymentMatches} from "../shared/commissionPolicy";
type Tx=Parameters<Parameters<Awaited<ReturnType<typeof getDb>>["transaction"]>[0]>[0];
type Request=typeof commissionRequests.$inferSelect;
const id=z.number().int().positive(),reason=z.string().trim().min(10).max(2000);
function enabled(){if(!accountManagementEnabled())throw new TRPCError({code:"PRECONDITION_FAILED",message:"Commission resolution is disabled."});}
function conflict(message:string):never{throw new TRPCError({code:"CONFLICT",message});}
async function locked(tx:Tx,jobId:number){
 const [row]=await tx.select().from(commissionRequests).where(eq(commissionRequests.jobId,jobId)).for("update");
 if(!row)throw new TRPCError({code:"NOT_FOUND"});return row;
}
async function log(tx:Tx,jobId:number,actorId:number|null,action:string,reason:string){
 await tx.insert(commissionEvents).values({jobId,actorId,action,reason});
}
async function notice(tx:Tx,row:{handymanId:number;jobId:number},title:string,message:string){
 await tx.insert(notifications).values({userId:row.handymanId,type:"system",title,message,link:"/handyman/dashboard"});
}
async function readSession(row:Request){
 if(!row.checkoutId)return null;
 return stripe.checkout.sessions.retrieve(row.checkoutId,{expand:["payment_intent"]});
}
async function settle(tx:Tx,row:Request){
 const session=await readSession(row);
 if(!session||!commissionPaymentMatches(session,row))return false;
 if(row.status==="paid")return true;
 if(row.status!=="pending")conflict("A payment arrived on a closed or disputed request. Manual reconciliation required.");
 const pi=session.payment_intent;
 if(!pi||typeof pi==="string")return false;
 await tx.update(commissionRequests).set({status:"paid",paymentIntentId:pi.id,paidAt:new Date()}).where(eq(commissionRequests.jobId,row.jobId));
 await log(tx,row.jobId,null,"stripe_paid","Stripe verified full payment "+pi.id);
 await notice(tx,row,"Commission paid","Payment confirmed for job #"+row.jobId+". Any restriction from this request has ended.");
 return true;
}
// Close a live checkout before any administrative waiver/cancellation or dispute.
// Never clear a completed or processing checkout without verifying payment.
async function closeCheckout(row:Request){
 const session=await readSession(row);
 if(!session)return;
 if(session.status==="expired")return;
 if(session.status!=="open")conflict("Checkout is completed or processing. Refresh payment status before changing this request.");
 const expired=await stripe.checkout.sessions.expire(session.id);
 if(expired.status!=="expired")conflict("Checkout could not be closed.");
}
function publicRow(row:Request){return {jobId:row.jobId,handymanId:row.handymanId,jobAmount:row.jobAmount,rate:row.rate,amountCents:row.amountCents,status:row.status,reason:row.reason,deadline:row.deadline,restrictUntilPaid:row.restrictUntilPaid,paidAt:row.paidAt,createdAt:row.createdAt};}
export async function reconcileCommissionCheckout(jobId:number,checkoutId?:string){
 if(!accountManagementEnabled())return false;
 const db=await getDb();return db.transaction(async tx=>{
  const row=await locked(tx,jobId);
  if(checkoutId&&row.checkoutId!==checkoutId)return false;
  return settle(tx,row);
 });
}
export const commissionRouter=router({
 summary:adminProcedure.query(async()=>{
  enabled();const db=await getDb();const rows=await db.select({status:commissionRequests.status,count:sql<number>`count(*)`,cents:sql<number>`coalesce(sum(${commissionRequests.amountCents}),0)`}).from(commissionRequests).groupBy(commissionRequests.status);
  return rows.map(r=>({status:r.status,count:Number(r.count),cents:Number(r.cents)}));
 }),
 adminList:adminProcedure.input(z.object({userId:id})).query(async({input})=>{
  enabled();const db=await getDb();
  const completed=await db.select({jobId:externalJobCompletions.jobId,amount:externalJobCompletions.jobAmount,title:jobs.title}).from(externalJobCompletions).innerJoin(jobs,eq(jobs.id,externalJobCompletions.jobId)).where(eq(externalJobCompletions.handymanId,input.userId)).orderBy(desc(externalJobCompletions.createdAt));
  const requests=await db.select().from(commissionRequests).where(eq(commissionRequests.handymanId,input.userId)).orderBy(desc(commissionRequests.createdAt));
  const history=await db.select({jobId:commissionEvents.jobId,action:commissionEvents.action,reason:commissionEvents.reason,createdAt:commissionEvents.createdAt,actorId:commissionEvents.actorId}).from(commissionEvents).innerJoin(commissionRequests,eq(commissionRequests.jobId,commissionEvents.jobId)).where(eq(commissionRequests.handymanId,input.userId)).orderBy(desc(commissionEvents.id)).limit(100);
  return {eligible:completed.filter(j=>!requests.some(r=>r.jobId===j.jobId)).map(j=>({...j,amountCents:(()=>{try{return marketplaceCommissionCents(j.amount)}catch{return null}})()})),requests:requests.map(publicRow),history};
 }),
 create:adminProcedure.input(z.object({userId:id,jobId:id,reason,deadlineDays:z.union([z.literal(0),z.literal(7),z.literal(14),z.literal(30)]),restrictUntilPaid:z.boolean(),verified:z.literal(true)})).mutation(async({ctx,input})=>{
  enabled();const db=await getDb();return db.transaction(async tx=>{
   const [job]=await tx.select().from(jobs).where(eq(jobs.id,input.jobId)).for("update");
   const [external]=await tx.select().from(externalJobCompletions).where(eq(externalJobCompletions.jobId,input.jobId)).limit(1);
   if(!job||!external||job.status!=="completed"||external.handymanId!==input.userId||job.selectedHandymanId!==input.userId||job.selectedBidId!==external.bidId)conflict("Job does not have verified external completion.");
   const [person]=await tx.select({id:users.id}).from(users).where(and(eq(users.id,input.userId),eq(users.role,"user"),eq(users.userType,"handyman"))).for("update");
   if(!person)conflict("Handyman account unavailable.");
   const [payment]=await tx.select({id:payments.id}).from(payments).where(eq(payments.jobId,job.id)).limit(1);
   if(payment)conflict("Platform payment records exist. Reconcile before requesting commission.");
   const [existing]=await tx.select({jobId:commissionRequests.jobId}).from(commissionRequests).where(eq(commissionRequests.jobId,job.id)).limit(1);
   if(existing)conflict("A commission record already exists for this job.");
   let amountCents:number;try{amountCents=marketplaceCommissionCents(external.jobAmount);}catch{throw new TRPCError({code:"BAD_REQUEST",message:"Original job amount is outside supported commission limits."});}
   await tx.insert(commissionRequests).values({jobId:job.id,handymanId:input.userId,jobAmount:external.jobAmount,rate:"20.00",amountCents,reason:input.reason,deadline:input.deadlineDays?new Date(Date.now()+input.deadlineDays*86400000):null,restrictUntilPaid:input.restrictUntilPaid,createdBy:ctx.user.id});
   await log(tx,job.id,ctx.user.id,"created",input.reason);
   await notice(tx,{jobId:job.id,handymanId:input.userId},"Outstanding commission","Review the commission request for "+job.title+" in your account.");
   return {success:true};
  });
 }),
 mine:protectedProcedure.input(z.object({userId:id})).query(async({ctx,input})=>{
  if(ctx.user.id!==input.userId)throw new TRPCError({code:"FORBIDDEN"});
  if(!accountManagementEnabled()||ctx.user.role==="admin")return [];
  const db=await getDb();return (await db.select().from(commissionRequests).where(eq(commissionRequests.handymanId,ctx.user.id)).orderBy(desc(commissionRequests.createdAt))).map(publicRow);
 }),
 checkout:protectedProcedure.input(z.object({jobId:id})).mutation(async({ctx,input})=>{
  enabled();const db=await getDb();return db.transaction(async tx=>{
   const row=await locked(tx,input.jobId);
   if(row.handymanId!==ctx.user.id)throw new TRPCError({code:"NOT_FOUND"});
   if(row.status!=="pending")conflict("This request is not payable.");
   if(await settle(tx,row))return {url:null,paid:true};
   const existing=await readSession(row);
   if(existing?.status==="open"&&existing.url)return {url:existing.url,paid:false};
   if(existing&&existing.status!=="expired")conflict("Payment is processing or needs reconciliation.");
   const attempt=row.attempt+1;
   const meta={kind:"saskhandy_commission",commissionJobId:String(row.jobId),handymanId:String(row.handymanId),attempt:String(attempt)};
   const app=(process.env.APP_URL||"https://saskhandy.com").replace(/\/$/,"");
   // Idempotency key survives a lost DB response. No caller-controlled price or destination.
   const session=await stripe.checkout.sessions.create({mode:"payment",payment_method_types:["card"],line_items:[{quantity:1,price_data:{currency:"cad",unit_amount:row.amountCents,product_data:{name:"SaskHandy commission — job #"+row.jobId}}}],metadata:meta,payment_intent_data:{metadata:meta},success_url:app+"/handyman/dashboard?commission=return",cancel_url:app+"/handyman/dashboard?commission=cancel"},{idempotencyKey:"saskhandy-commission-"+row.jobId+"-"+attempt});
   if(!session.url)conflict("Checkout could not be started.");
   await tx.update(commissionRequests).set({checkoutId:session.id,attempt}).where(eq(commissionRequests.jobId,row.jobId));
   return {url:session.url,paid:false};
  });
 }),
 refresh:protectedProcedure.input(z.object({jobId:id})).mutation(async({ctx,input})=>{
  enabled();const db=await getDb();return db.transaction(async tx=>{
   const row=await locked(tx,input.jobId);
   if(row.handymanId!==ctx.user.id&&ctx.user.role!=="admin")throw new TRPCError({code:"NOT_FOUND"});
   return {paid:row.status==="paid"||await settle(tx,row)};
  });
 }),
 dispute:protectedProcedure.input(z.object({jobId:id,reason})).mutation(async({ctx,input})=>{
  enabled();const db=await getDb();return db.transaction(async tx=>{
   const row=await locked(tx,input.jobId);
   if(row.handymanId!==ctx.user.id)throw new TRPCError({code:"NOT_FOUND"});
   if(row.status!=="pending")conflict("Only outstanding requests may be disputed.");
   if(await settle(tx,row))return {paid:true};
   await closeCheckout(row);
   await tx.update(commissionRequests).set({status:"disputed"}).where(eq(commissionRequests.jobId,row.jobId));
   await log(tx,row.jobId,ctx.user.id,"disputed",input.reason);return {paid:false};
  });
 }),
 adminResolve:adminProcedure.input(z.object({jobId:id,action:z.enum(["waive","cancel","manual_paid","resume","remind"]),reason})).mutation(async({ctx,input})=>{
  enabled();const db=await getDb();return db.transaction(async tx=>{
   const row=await locked(tx,input.jobId);
   if(!["pending","disputed"].includes(row.status))conflict("This request is already closed.");
   if(input.action==="remind"){
    if(row.status!=="pending")conflict("Resolve the dispute before reminding.");
    await notice(tx,row,"Commission reminder",input.reason);await log(tx,row.jobId,ctx.user.id,"reminder",input.reason);return {status:row.status};
   }
   if(input.action==="resume"){
    if(row.status!=="disputed")conflict("Only disputed requests can be resumed.");
    await tx.update(commissionRequests).set({status:"pending"}).where(eq(commissionRequests.jobId,row.jobId));
    await log(tx,row.jobId,ctx.user.id,"resumed",input.reason);await notice(tx,row,"Commission review completed",input.reason);return {status:"pending" as const};
   }
   if(await settle(tx,row))return {status:"paid" as const};
   await closeCheckout(row);
   const status=input.action==="waive"?"waived":input.action==="cancel"?"cancelled":"paid";
   await tx.update(commissionRequests).set({status,...(status==="paid"?{paidAt:new Date()}:{})}).where(eq(commissionRequests.jobId,row.jobId));
   await log(tx,row.jobId,ctx.user.id,input.action,input.reason);await notice(tx,row,"Commission "+status,input.reason);return {status};
  });
 })
});
