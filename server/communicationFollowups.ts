import { MARKETPLACE_BOOKING_COPY } from "../shared/marketplaceBookingCopy";
import {and,eq,gte,gt,lte,inArray,sql,isNotNull,or,isNull} from "drizzle-orm";
import {getDb} from "./db";
import {jobs,bids,users,notifications,communicationEvents,payments,quotes,jobAppointments,referralJobs,reviews} from "../drizzle/schema";
import {claimCommunication,finishCommunication,smsUpgradeEnabled} from "./smsLedger";
import {smsQuietHours} from "../shared/smsPolicy";
import {sendTransactionalSms} from "./sms";
import {sendCommunicationEmail} from "./email";
const day=86400000;
const base=()=> (process.env.APP_URL||"https://saskhandy.com").replace(/\/$/,"");
export function communicationStart(){
 if(!smsUpgradeEnabled())return null;
 const raw=process.env.SASKHANDY_COMMUNICATION_START_AT;
 if(!raw)return null;
 const start=new Date(raw);
 return Number.isFinite(start.getTime())?start:null;
}
function missing(key:ReturnType<typeof sql>){
 return sql`NOT EXISTS (SELECT 1 FROM ${communicationEvents} WHERE ${communicationEvents.eventKey} = ${key})`;
}
async function once(key:string,work:()=>Promise<boolean|void>){
 if(!communicationStart())return;
 try{
  if(!await claimCommunication(key))return;
  try{const outcome=await work();await finishCommunication(key,outcome===false?"skipped":"done");}
  catch{await finishCommunication(key,"failed");console.error("[Communications] Event failed; review admin ledger",key);}
 }catch{console.error("[Communications] Event could not be recorded",key);}
}
async function account(id:number){
 const db=await getDb();
 const [u]=await db.select().from(users).where(eq(users.id,id)).limit(1);
 return u&&u.role!=="admin"?u:null;
}
async function email(userId:number,subject:string,body:string,path:string){
 const u=await account(userId);if(!u?.email)return false;
 await sendCommunicationEmail({to:u.email,subject,body,path});return true;
}
async function textUser(userId:number,label:string,body:string,path:string){
 const u=await account(userId);if(!u)return false;
 return sendTransactionalSms({label,user:u,body:"SaskHandy: "+body+" "+base()+path+" Reply STOP to opt out."});
}
export async function confirmJobPosted(jobId:number,userId:number){
 const start=communicationStart();if(!start)return;
 await once("job-confirm:"+jobId,async()=>{
  const db=await getDb();const [job]=await db.select().from(jobs).where(eq(jobs.id,jobId)).limit(1);
  if(!job||job.homeownerId!==userId||job.createdAt<start||job.status==="cancelled")return false;
  return email(userId,"Your SaskHandy request is live",`Your request has been posted. Local professionals can review it and send quotes. We'll notify you when a quote arrives. ${MARKETPLACE_BOOKING_COPY.quoteNextStep}\n\n${MARKETPLACE_BOOKING_COPY.paymentHold}`,"/jobs/"+jobId);
 });
}
export async function sendScheduledJobSms(jobId:number,kind:"bid"|"payment"){
 const start=communicationStart();if(!start||smsQuietHours())return;
 await once(kind+"-sms:"+jobId,async()=>{
  const db=await getDb();const [job]=await db.select().from(jobs).where(eq(jobs.id,jobId)).limit(1);
  if(!job||job.createdAt<start)return false;
  if(kind==="bid"){
   if(job.status!=="open"||job.selectedBidId)return false;
   const [bid]=await db.select({id:bids.id}).from(bids).where(and(eq(bids.jobId,jobId),eq(bids.status,"pending"))).limit(1);
   if(!bid)return false;
   return textUser(job.homeownerId,"quote reminder","A quote is waiting. Review, choose your handyman and continue to payment when ready.","/jobs/"+jobId);
  }
  if(job.status!=="awaiting_payment")return false;
  return textUser(job.homeownerId,"payment reminder","Continue to payment to secure your booking. Payment is held until you confirm completion.","/jobs/"+jobId);
 });
}
export async function checkCommunicationFollowups(now=new Date()){
 const start=communicationStart();if(!start||smsQuietHours(now))return;
 const db=await getDb();
 // Catch any confirmation not attempted during the original successful submission.
 const newJobs=await db.select({id:jobs.id,owner:jobs.homeownerId}).from(jobs).where(and(gte(jobs.createdAt,start),eq(jobs.status,"open"),missing(sql`concat('job-confirm:',${jobs.id})`))).limit(40);
 for(const j of newJobs)await confirmJobPosted(j.id,j.owner);
 // Only new open requests without ANY bid, not expired or manually cancelled.
 const unquoted=await db.select({id:jobs.id}).from(jobs).where(and(gte(jobs.createdAt,start),lte(jobs.createdAt,new Date(now.getTime()-day)),eq(jobs.status,"open"),or(isNull(jobs.expiresAt),gt(jobs.expiresAt,now)),sql`NOT EXISTS (SELECT 1 FROM ${bids} WHERE ${bids.jobId}=${jobs.id})`,missing(sql`concat('no-quote:',${jobs.id})`))).limit(40);
 for(const j of unquoted)await once("no-quote:"+j.id,async()=>{
  const [job]=await db.select().from(jobs).where(eq(jobs.id,j.id)).limit(1);
  if(!job||job.status!=="open"||(job.expiresAt&&job.expiresAt<=now))return false;
  const [bid]=await db.select({id:bids.id}).from(bids).where(eq(bids.jobId,j.id)).limit(1);
  if(bid||!await account(job.homeownerId))return false;
  const admins=await db.select({id:users.id}).from(users).where(eq(users.role,"admin"));
  await db.transaction(async tx=>{
   await tx.insert(notifications).values({userId:job.homeownerId,type:"system",title:"Your request is still open",message:"You haven't received a quote yet. You can update your request or contact support if your plans change.",link:"/jobs/"+j.id});
   if(admins.length)await tx.insert(notifications).values(admins.map(a=>({userId:a.id,type:"system" as const,title:"Job needs matching attention",message:"A new homeowner request has no quotes after 24 hours (job #"+j.id+").",link:"/admin"})));
  });
  await email(job.homeownerId,"Your SaskHandy request is still open","No quote has arrived yet. Your request is still open; you can update it or contact support if your plans change.","/jobs/"+j.id);
 });
 // Only messages backed by an existing confirmed-payment notification. Never infer payment from an accepted bid.
 const secured=await db.selectDistinct({id:jobs.id,pro:jobs.selectedHandymanId,owner:jobs.homeownerId}).from(jobs).innerJoin(payments,eq(payments.jobId,jobs.id)).innerJoin(notifications,and(eq(notifications.userId,jobs.selectedHandymanId),eq(notifications.type,"payment_received"),eq(notifications.link,sql`concat('/handyman/jobs/',${jobs.id})`),gte(notifications.createdAt,start))).where(and(eq(jobs.status,"in_progress"),eq(payments.status,"pending"),eq(payments.handymanId,jobs.selectedHandymanId),eq(payments.homeownerId,jobs.homeownerId),isNotNull(payments.stripePaymentIntentId),missing(sql`concat('payment-confirm:',${jobs.id})`))).limit(40);
 for(const j of secured)await once("payment-confirm:"+j.id,async()=>{
  if(!j.pro)return false;
  const [job]=await db.select().from(jobs).where(eq(jobs.id,j.id)).limit(1);
  if(!job||job.status!=="in_progress"||job.selectedHandymanId!==j.pro)return false;
  const results=await Promise.allSettled([
   textUser(j.pro,"payment received SMS","Payment was confirmed for your job. Arrange the work with the homeowner.","/handyman/jobs/"+j.id),
   email(j.pro,"Your SaskHandy job payment is confirmed","Payment is secured. Please arrange the work with the homeowner.","/handyman/jobs/"+j.id),
   email(j.owner,"Your SaskHandy payment is confirmed",`You're booked! Your payment has been confirmed. ${MARKETPLACE_BOOKING_COPY.paymentHold} Arrange the visit with your handyman in your job chat.`,"/jobs/"+j.id)
  ]);
  if(results.some(r=>r.status==="rejected"))throw Error("Payment communication incomplete");
 });
 // Quick Quote payment: only notify the registered professional, not a customer without recorded account consent.
 const paidQuotes=await db.select({id:quotes.id,pro:quotes.handymanId}).from(quotes).where(and(eq(quotes.status,"paid"),gte(quotes.paidAt,start),missing(sql`concat('quick-payment:',${quotes.id})`))).limit(40);
 for(const q of paidQuotes)await once("quick-payment:"+q.id,async()=>{
  const [row]=await db.select().from(quotes).where(eq(quotes.id,q.id)).limit(1);
  if(!row||row.status!=="paid"||row.handymanId!==q.pro)return false;
  await email(q.pro,"Your Quick Quote payment is confirmed","A customer has paid your quote. Open your dashboard to review the details.","/handyman/dashboard");
  await textUser(q.pro,"quick quote payment","A Quick Quote payment has been confirmed. Review your dashboard.","/handyman/dashboard");
 });
 // One reminder per confirmed appointment version, after normal in-app scheduler.
 const appointments=await db.select({id:jobAppointments.jobId,version:jobAppointments.version}).from(jobAppointments).innerJoin(jobs,eq(jobs.id,jobAppointments.jobId)).where(and(eq(jobs.status,"in_progress"),eq(jobAppointments.status,"confirmed"),gte(jobAppointments.updatedAt,start),gt(jobAppointments.startAt,now),lte(jobAppointments.startAt,new Date(now.getTime()+day)),missing(sql`concat('appointment:',${jobAppointments.jobId},':',${jobAppointments.version})`))).limit(40);
 for(const a of appointments)await once("appointment:"+a.id+":"+a.version,async()=>{
  const [row]=await db.select().from(jobAppointments).where(eq(jobAppointments.jobId,a.id)).limit(1);
  const [job]=await db.select().from(jobs).where(eq(jobs.id,a.id)).limit(1);
  if(!row||!job||job.status!=="in_progress"||row.version!==a.version||row.status!=="confirmed"||!row.startAt||row.startAt<=now||row.startAt>new Date(now.getTime()+day)||job.homeownerId!==row.homeownerId||job.selectedHandymanId!==row.handymanId)return false;
  const results=await Promise.allSettled([textUser(row.homeownerId,"appointment reminder","Your confirmed appointment is within 24 hours. Review the time in SaskHandy.","/jobs/"+a.id),textUser(row.handymanId,"appointment reminder","Your confirmed appointment is within 24 hours. Review the time in SaskHandy.","/handyman/jobs/"+a.id)]);
  if(results.some(r=>r.status==="rejected"))throw Error("Appointment communication incomplete");
 });
 // Referral reminders go to the assigned professional and admin, not an unconsented customer phone.
 const referrals=await db.select({id:referralJobs.id,status:referralJobs.status}).from(referralJobs).where(and(gte(referralJobs.createdAt,start),or(and(eq(referralJobs.status,"sent"),lte(referralJobs.createdAt,new Date(now.getTime()-day))),and(eq(referralJobs.status,"accepted"),lte(referralJobs.acceptedAt,new Date(now.getTime()-2*day)))),missing(sql`concat('referral:',${referralJobs.id},':',${referralJobs.status})`))).limit(40);
 for(const r of referrals)await once("referral:"+r.id+":"+r.status,async()=>{
  const [row]=await db.select().from(referralJobs).where(eq(referralJobs.id,r.id)).limit(1);
  if(!row||row.status!==r.status)return false;
  const body=row.status==="sent"?"A referral is awaiting your response. Please review it and accept or decline.":"Your accepted referral is awaiting a quote or an update. Please contact the customer or update your dashboard.";
  await db.insert(notifications).values({userId:row.createdByAdminId,type:"system",title:"Referral needs attention",message:"Referral #"+row.id+" is waiting for an update.",link:"/admin"});
  await email(row.handymanId,"SaskHandy referral reminder",body,"/handyman/dashboard");
 });
 // One post-completion review invitation, no SMS, no marketing.
 const finished=await db.select({id:jobs.id,owner:jobs.homeownerId}).from(jobs).innerJoin(payments,eq(payments.jobId,jobs.id)).where(and(eq(jobs.status,"completed"),eq(payments.status,"completed"),gte(payments.updatedAt,start),lte(payments.updatedAt,new Date(now.getTime()-day)),sql`NOT EXISTS (SELECT 1 FROM ${reviews} WHERE ${reviews.jobId}=${jobs.id} AND ${reviews.reviewerId}=${jobs.homeownerId})`,missing(sql`concat('review:',${jobs.id})`))).limit(40);
 for(const j of finished)await once("review:"+j.id,async()=>{
  const [job]=await db.select().from(jobs).where(eq(jobs.id,j.id)).limit(1);
  if(!job||job.status!=="completed"||job.homeownerId!==j.owner)return false;
  const [review]=await db.select({id:reviews.id}).from(reviews).where(and(eq(reviews.jobId,j.id),eq(reviews.reviewerId,j.owner))).limit(1);if(review)return false;
  return email(j.owner,"How did your SaskHandy job go?","Thank you for using SaskHandy. If you have a moment, share an honest review of your experience.","/jobs/"+j.id);
 });
}
