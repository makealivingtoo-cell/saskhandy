import {and,eq,ne,inArray,sql} from "drizzle-orm";
import {TRPCError} from "@trpc/server";
import {z} from "zod";
import {adminProcedure,router} from "./_core/trpc";
import {getDb} from "./db";
import {accountManagementEnabled} from "./accountAccess";
import {jobs,bids,payments,users,externalJobCompletions,handymanProfiles} from "../drizzle/schema";
const id=z.number().int().positive();
function requireEnabled(){if(!accountManagementEnabled())throw new TRPCError({code:"PRECONDITION_FAILED",message:"Job corrections are not enabled."});}
function eligible(job:{status:string;selectedBidId:number|null;selectedHandymanId:number|null},paymentCount:number){
 return job.status==="cancelled"&&!job.selectedBidId&&!job.selectedHandymanId&&paymentCount===0;
}
export const externalJobAdminRouter=router({
 detail:adminProcedure.input(z.object({jobId:id})).query(async({input})=>{
  requireEnabled();const db=await getDb();
  const [job]=await db.select().from(jobs).where(eq(jobs.id,input.jobId)).limit(1);
  if(!job)throw new TRPCError({code:"NOT_FOUND"});
  const [payment]=await db.select({id:payments.id}).from(payments).where(eq(payments.jobId,job.id)).limit(1);
  const [existing]=await db.select().from(externalJobCompletions).where(eq(externalJobCompletions.jobId,job.id)).limit(1);
  const offers=await db.select({id:bids.id,handymanId:bids.handymanId,amount:bids.bidAmount,status:bids.status,name:users.name}).from(bids).innerJoin(users,eq(users.id,bids.handymanId)).where(and(eq(bids.jobId,job.id),eq(users.role,"user"),eq(users.userType,"handyman"),inArray(bids.status,["pending","cancelled"])));
  return {title:job.title,status:job.status,eligible:eligible(job,payment?1:0)&&!existing,bids:offers,existing:existing??null};
 }),
 complete:adminProcedure.input(z.object({jobId:id,bidId:id,reason:z.string().trim().min(10).max(2000),confirmed:z.literal(true)})).mutation(async({ctx,input})=>{
  requireEnabled();const db=await getDb();
  return db.transaction(async tx=>{
   const [job]=await tx.select().from(jobs).where(eq(jobs.id,input.jobId)).for("update");
   if(!job)throw new TRPCError({code:"NOT_FOUND"});
   const [existing]=await tx.select().from(externalJobCompletions).where(eq(externalJobCompletions.jobId,job.id)).limit(1);
   if(existing)throw new TRPCError({code:"CONFLICT",message:"This job has already been corrected."});
   const payment=await tx.select({id:payments.id}).from(payments).where(eq(payments.jobId,job.id)).for("update");
   if(!eligible(job,payment.length))throw new TRPCError({code:"CONFLICT",message:"Only unassigned cancelled jobs without platform payment records can be corrected here. Other jobs require payment reconciliation."});
   const [bid]=await tx.select().from(bids).where(and(eq(bids.id,input.bidId),eq(bids.jobId,job.id))).for("update");
   if(!bid||!["pending","cancelled"].includes(bid.status)||!Number.isFinite(Number(bid.bidAmount))||Number(bid.bidAmount)<=0)throw new TRPCError({code:"BAD_REQUEST",message:"Choose the original bid for this job."});
   const [person]=await tx.select({id:users.id}).from(users).where(and(eq(users.id,bid.handymanId),eq(users.role,"user"),eq(users.userType,"handyman"))).for("update");
   if(!person)throw new TRPCError({code:"BAD_REQUEST",message:"Handyman account no longer available."});
   await tx.insert(externalJobCompletions).values({jobId:job.id,bidId:bid.id,handymanId:bid.handymanId,homeownerId:job.homeownerId,adminId:ctx.user.id,previousStatus:"cancelled",previousCancelReason:job.cancelReason,previousCancelDetails:job.cancelDetails,previousCancelledAt:job.cancelledAt,jobAmount:bid.bidAmount,reason:input.reason});
   await tx.update(bids).set({status:"accepted"}).where(eq(bids.id,bid.id));
   await tx.update(bids).set({status:"cancelled"}).where(and(eq(bids.jobId,job.id),ne(bids.id,bid.id),eq(bids.status,"pending")));
   await tx.update(jobs).set({status:"completed",selectedBidId:bid.id,selectedHandymanId:bid.handymanId,cancelReason:null,cancelDetails:null,cancelledAt:null}).where(eq(jobs.id,job.id));
   // Count completed work, not platform earnings. No payment or payout is created.
   await tx.update(handymanProfiles).set({totalJobs:sql`coalesce(${handymanProfiles.totalJobs},0)+1`}).where(eq(handymanProfiles.userId,bid.handymanId));
   return {success:true,jobId:job.id,handymanId:bid.handymanId,jobAmount:bid.bidAmount};
  });
 })
});
