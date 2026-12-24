import {stripe,retrievePaymentIntent} from "./stripe";
import {matchesIntent} from "../shared/paymentIntegrity";
import {reconcilePayment} from "./paymentReconciliation";
import {and,eq,gt,gte,lt,lte,inArray,asc,isNull,notInArray} from "drizzle-orm";
import {z} from "zod";
import {TRPCError} from "@trpc/server";
import {router,protectedProcedure,publicProcedure} from "./_core/trpc";
import {getDb} from "./db";
import {instantSlots,users,handymanProfiles,professionalAvailability,jobAppointments,jobs,bids,payments,notifications} from "../drizzle/schema";
import {BOOKABLE_SERVICES,bookingEnabled,validSlotPrice,splitPrice,priceRange} from "../shared/instantBooking";
import {intervalsOverlap} from "../shared/appointmentPolicy";
import {localDateBounds,planBookingSchedule,validBookingWindow,MAX_BOOKING_SLOTS,type BookingWindow} from "../shared/bookingSchedule";
import {eligibleForJobInvitation} from "../shared/jobMatching";
const service=z.enum(Object.keys(BOOKABLE_SERVICES) as [keyof typeof BOOKABLE_SERVICES,...(keyof typeof BOOKABLE_SERVICES)[]]);
const id=z.number().int().positive();
type Tx=Parameters<Parameters<Awaited<ReturnType<typeof getDb>>["transaction"]>[0]>[0];
const unavailable=()=>new TRPCError({code:"CONFLICT",message:"That time is no longer available. Choose another appointment."});
function requireEnabled(){if(!bookingEnabled())throw new TRPCError({code:"PRECONDITION_FAILED",message:"Instant booking is not available yet."});}
import {accountCanAcquireWork,restrictedAccountIds} from "./accountAccess";
async function eligible(tx:Tx,handymanId:number,key:keyof typeof BOOKABLE_SERVICES){
 const [person]=await tx.select().from(users).where(eq(users.id,handymanId)).for("update");
 const [profile]=await tx.select().from(handymanProfiles).where(eq(handymanProfiles.userId,handymanId)).limit(1);
 const [availability]=await tx.select().from(professionalAvailability).where(eq(professionalAvailability.handymanId,handymanId)).limit(1);
 return !!person&&await accountCanAcquireWork(handymanId,tx)&&person.userType==="handyman"&&person.emailVerified&&!!person.name&&!!profile&&!!profile.profileImageUrl&&!!profile.bio&&profile.bio.trim().length>=25&&availability?.acceptingJobs!==false&&eligibleForJobInvitation(profile,{category:BOOKABLE_SERVICES[key].category,location:"Saskatoon"});
}
async function overlaps(tx:Tx,handymanId:number,start:Date,end:Date){
 const conflict=await tx.select({id:jobAppointments.jobId}).from(jobAppointments).innerJoin(jobs,eq(jobs.id,jobAppointments.jobId)).where(and(eq(jobAppointments.handymanId,handymanId),eq(jobAppointments.status,"confirmed"),inArray(jobs.status,["awaiting_payment","in_progress"]),lt(jobAppointments.startAt,end),gt(jobAppointments.endAt,start))).limit(1).for("update");
 return !!conflict.length;
}
const listing=z.object({service,scope:z.string().trim().min(5).max(500),price:z.number().refine(validSlotPrice)});
const daily=z.object({start:z.string().max(5),end:z.string().max(5),duration:z.number().int(),gap:z.number().int()});
const scheduleInput=z.discriminatedUnion("mode",[
 daily.extend({mode:z.literal("dates"),dates:z.array(z.string().max(10)).min(1).max(61)}),
 daily.extend({mode:z.literal("weekly"),from:z.string().max(10),through:z.string().max(10),weekdays:z.array(z.number().int().min(0).max(6)).min(1).max(7)})
]);
async function publishWindows(handymanId:number,input:z.infer<typeof listing>,windows:BookingWindow[]){
 const db=await getDb();
 return db.transaction(async tx=>{
  if(!await eligible(tx,handymanId,input.service))throw new TRPCError({code:"FORBIDDEN",message:"Complete your verified profile, service category and Saskatoon service area before publishing."});
  const now=new Date();
  if(!windows.length||windows.length>MAX_BOOKING_SLOTS||windows.some(w=>!validBookingWindow(w.startAt,w.endAt,now)))
    throw new TRPCError({code:"BAD_REQUEST",message:"Choose a 30-minute to 4-hour slot at least one hour ahead, within 60 days."});
  // Both publishing and reservations lock the professional first. All services share the same calendar.
  const available=await tx.select({startAt:instantSlots.startAt,endAt:instantSlots.endAt}).from(instantSlots)
   .where(and(eq(instantSlots.handymanId,handymanId),eq(instantSlots.status,"available"),gt(instantSlots.endAt,now))).for("update");
  if(available.length+windows.length>MAX_BOOKING_SLOTS)throw new TRPCError({code:"BAD_REQUEST",message:"You can have up to 200 upcoming available appointments. Withdraw unused times or shorten the schedule."});
  const first=windows[0].startAt,last=windows[windows.length-1].endAt;
  const confirmed=await tx.select({startAt:jobAppointments.startAt,endAt:jobAppointments.endAt}).from(jobAppointments)
   .innerJoin(jobs,eq(jobs.id,jobAppointments.jobId)).where(and(eq(jobAppointments.handymanId,handymanId),eq(jobAppointments.status,"confirmed"),inArray(jobs.status,["awaiting_payment","in_progress"]),lt(jobAppointments.startAt,last),gt(jobAppointments.endAt,first))).for("update");
  const occupied=[...available,...confirmed];
  const clash=windows.find(w=>occupied.some(o=>o.startAt&&o.endAt&&intervalsOverlap(w.startAt,w.endAt,o.startAt,o.endAt)));
  if(clash)throw new TRPCError({code:"CONFLICT",message:"An appointment overlaps existing availability or a confirmed booking: "+new Intl.DateTimeFormat("en-CA",{timeZone:"America/Regina",dateStyle:"medium",timeStyle:"short"}).format(clash.startAt)+". Nothing was published; adjust the dates or times."});
  await tx.insert(instantSlots).values(windows.map(w=>({handymanId,service:input.service,scope:input.scope,price:input.price.toFixed(2),...w})));
  return {success:true,count:windows.length};
 });
}
export const instantBookingRouter=router({
 catalog:publicProcedure.input(z.object({service:service.optional(),handymanId:id.optional(),date:z.string().max(10).optional()}).optional()).query(async({input})=>{
  if(!bookingEnabled())return {enabled:false,slots:[],guidance:[]};
  const db=await getDb(),now=new Date(Date.now()+3600000);
  let bounds:ReturnType<typeof localDateBounds>|undefined;
  try{if(input?.date)bounds=localDateBounds(input.date);}catch(e){throw new TRPCError({code:"BAD_REQUEST",message:(e as Error).message});}
  const restricted=await restrictedAccountIds(db);
  const rows=await db.select({slot:instantSlots,profile:handymanProfiles,user:users,availability:professionalAvailability}).from(instantSlots).innerJoin(users,eq(users.id,instantSlots.handymanId)).innerJoin(handymanProfiles,eq(handymanProfiles.userId,users.id)).leftJoin(professionalAvailability,eq(professionalAvailability.handymanId,users.id)).where(and(eq(instantSlots.status,"available"),gt(instantSlots.startAt,now),eq(users.userType,"handyman"),eq(users.emailVerified,true),input?.service?eq(instantSlots.service,input.service):undefined,input?.handymanId?eq(instantSlots.handymanId,input.handymanId):undefined,bounds?gte(instantSlots.startAt,bounds.startAt):undefined,bounds?lt(instantSlots.startAt,bounds.endAt):undefined,restricted.size?notInArray(users.id,[...restricted]):undefined)).orderBy(asc(instantSlots.startAt),asc(instantSlots.id)).limit(100);
  const slots=rows.filter(({slot,profile,user,availability})=>!restricted.has(user.id)&&Object.hasOwn(BOOKABLE_SERVICES,slot.service)&&!!user.name&&!!profile.profileImageUrl&&!!profile.bio&&profile.bio.trim().length>=25&&availability?.acceptingJobs!==false&&eligibleForJobInvitation(profile,{category:BOOKABLE_SERVICES[slot.service as keyof typeof BOOKABLE_SERVICES].category,location:"Saskatoon"})).map(({slot,user})=>({id:slot.id,handymanId:slot.handymanId,name:user.name,service:slot.service,scope:slot.scope,price:slot.price,startAt:slot.startAt,endAt:slot.endAt}));
  // Public guidance is a range of real listed offers, not a prediction for an unknown job.
  return {enabled:true,slots,guidance:Object.keys(BOOKABLE_SERVICES).map(key=>({service:key,range:priceRange(slots.filter(s=>s.service===key))}))};
 }),
 mine:protectedProcedure.query(async({ctx})=>{
  if(ctx.user.userType!=="handyman")throw new TRPCError({code:"FORBIDDEN"});
  if(!bookingEnabled())return {enabled:false,slots:[]};
  const db=await getDb();return {enabled:true,slots:await db.select().from(instantSlots).where(and(eq(instantSlots.handymanId,ctx.user.id),inArray(instantSlots.status,["available","reserved"]),gt(instantSlots.endAt,new Date()))).orderBy(asc(instantSlots.startAt),asc(instantSlots.id))};
 }),
 publish:protectedProcedure.input(listing.extend({startAt:z.string().datetime(),endAt:z.string().datetime()})).mutation(async({ctx,input})=>{
  requireEnabled();if(ctx.user.userType!=="handyman")throw new TRPCError({code:"FORBIDDEN"});
  return publishWindows(ctx.user.id,input,[{startAt:new Date(input.startAt),endAt:new Date(input.endAt)}]);
 }),
 publishSchedule:protectedProcedure.input(listing.extend({schedule:scheduleInput})).mutation(async({ctx,input})=>{
  requireEnabled();if(ctx.user.userType!=="handyman")throw new TRPCError({code:"FORBIDDEN"});
  let windows:BookingWindow[];
  try{windows=planBookingSchedule(input.schedule);}catch(e){throw new TRPCError({code:"BAD_REQUEST",message:(e as Error).message});}
  return publishWindows(ctx.user.id,input,windows);
 }),
 withdraw:protectedProcedure.input(z.object({id})).mutation(async({ctx,input})=>{
  requireEnabled();if(ctx.user.userType!=="handyman")throw new TRPCError({code:"FORBIDDEN"});const db=await getDb();
  await db.update(instantSlots).set({status:"withdrawn"}).where(and(eq(instantSlots.id,input.id),eq(instantSlots.handymanId,ctx.user.id),eq(instantSlots.status,"available")));return {success:true};
 }),
 withdrawMany:protectedProcedure.input(z.object({ids:z.array(id).min(1).max(MAX_BOOKING_SLOTS)})).mutation(async({ctx,input})=>{
  requireEnabled();if(ctx.user.userType!=="handyman")throw new TRPCError({code:"FORBIDDEN"});
  const db=await getDb();
  const [result]=await db.update(instantSlots).set({status:"withdrawn"}).where(and(inArray(instantSlots.id,input.ids),eq(instantSlots.handymanId,ctx.user.id),eq(instantSlots.status,"available")));
  return {success:true,count:result.affectedRows};
 }),
 reserve:protectedProcedure.input(z.object({id,expectedPrice:z.number().refine(validSlotPrice),acceptedScope:z.literal(true)})).mutation(async({ctx,input})=>{
  requireEnabled();if(ctx.user.userType!=="homeowner"||!ctx.user.emailVerified)throw new TRPCError({code:"FORBIDDEN",message:"Verify your homeowner account before booking."});
  const db=await getDb();return db.transaction(async tx=>{
   const [initial]=await tx.select().from(instantSlots).where(eq(instantSlots.id,input.id)).limit(1);
   if(!initial||!Object.hasOwn(BOOKABLE_SERVICES,initial.service))throw unavailable();
   const key=initial.service as keyof typeof BOOKABLE_SERVICES;
   if(!await eligible(tx,initial.handymanId,key))throw unavailable();
   const [slot]=await tx.select().from(instantSlots).where(eq(instantSlots.id,input.id)).for("update");
   if(!slot)throw unavailable();
   if(slot.status==="reserved"&&slot.jobId){const [existing]=await tx.select().from(jobs).where(eq(jobs.id,slot.jobId)).limit(1);if(existing?.homeownerId===ctx.user.id&&existing.status!=="cancelled")return {jobId:existing.id};}
   if(slot.status!=="available"||Number(slot.price)!==input.expectedPrice||slot.startAt.getTime()<Date.now()+3600000||await overlaps(tx,slot.handymanId,slot.startAt,slot.endAt))throw unavailable();
   const spec=BOOKABLE_SERVICES[key],money=splitPrice(Number(slot.price)),holdUntil=new Date(Date.now()+20*60000);
   const [j]=await tx.insert(jobs).values({homeownerId:ctx.user.id,title:spec.label,description:spec.description+"\nPublished scope: "+slot.scope,category:spec.category,location:"Saskatoon, SK",budgetMin:money.amount,budgetMax:money.amount,status:"awaiting_payment",selectedHandymanId:slot.handymanId});
   const jobId=Number(j.insertId);
   const [b]=await tx.insert(bids).values({jobId,handymanId:slot.handymanId,bidAmount:money.amount,status:"accepted",message:spec.description+"\n"+slot.scope,availability:slot.startAt.toISOString()});
   await tx.update(jobs).set({selectedBidId:Number(b.insertId)}).where(eq(jobs.id,jobId));
   await tx.insert(payments).values({jobId,homeownerId:ctx.user.id,handymanId:slot.handymanId,...money,status:"pending"});
   await tx.insert(jobAppointments).values({jobId,homeownerId:ctx.user.id,handymanId:slot.handymanId,status:"confirmed",startAt:slot.startAt,endAt:slot.endAt});
   await tx.update(instantSlots).set({status:"reserved",jobId,holdUntil}).where(eq(instantSlots.id,slot.id));
   await tx.insert(notifications).values({userId:slot.handymanId,type:"system",title:"Appointment reserved — awaiting payment",message:spec.label+" has been reserved. Do not start work until payment is confirmed.",link:"/handyman/jobs/"+jobId});
   return {jobId};
  });
 }),
 status:protectedProcedure.input(z.object({jobId:id})).query(async({ctx,input})=>{
  if(!bookingEnabled())return null;const db=await getDb();
  const [row]=await db.select({slot:instantSlots,job:jobs}).from(instantSlots).innerJoin(jobs,eq(jobs.id,instantSlots.jobId)).where(and(eq(instantSlots.jobId,input.jobId),eq(jobs.homeownerId,ctx.user.id))).limit(1);
  return row?{startAt:row.slot.startAt,endAt:row.slot.endAt,holdUntil:row.slot.holdUntil,checkoutStarted:!!row.slot.checkoutStartedAt,status:row.slot.status}:null;
 }),
 adminExceptions:protectedProcedure.query(async({ctx})=>{if(ctx.user.role!=="admin")throw new TRPCError({code:"FORBIDDEN"});if(!bookingEnabled())return [];const db=await getDb();return db.select({jobId:jobs.id,holdUntil:instantSlots.holdUntil,checkoutStartedAt:instantSlots.checkoutStartedAt}).from(instantSlots).innerJoin(jobs,eq(jobs.id,instantSlots.jobId)).where(and(eq(jobs.status,"awaiting_payment"),eq(instantSlots.status,"reserved"),lte(instantSlots.holdUntil,new Date(Date.now()-15*60000)))).limit(100);}),
 cancelHold:protectedProcedure.input(z.object({jobId:id})).mutation(async({ctx,input})=>{
  requireEnabled();if(!await cancelUnpaidHold(input.jobId,ctx.user.id)&&!await reconcileExpiredBooking(input.jobId,ctx.user.id))throw new TRPCError({code:"CONFLICT",message:"If checkout started, wait until the hold expires so we can verify the payment. Processing or uncertain payments need review."});return {success:true};
 }),
});
export async function claimBookingCheckout(jobId:number,homeownerId:number){
 // Keep booking enabled until outstanding reservations are reconciled.
 const db=await getDb();return db.transaction(async tx=>{
  const [job]=await tx.select().from(jobs).where(eq(jobs.id,jobId)).for("update");
  if(!job||job.homeownerId!==homeownerId||job.status!=="awaiting_payment")throw new TRPCError({code:"BAD_REQUEST",message:"This job is not awaiting payment."});
  if(!bookingEnabled())return false;
  const [slot]=await tx.select().from(instantSlots).where(eq(instantSlots.jobId,jobId)).for("update");
  if(!slot)return false;
  if(slot.status!=="reserved"||slot.startAt<=new Date()||(!slot.holdUntil||slot.holdUntil<=new Date()))throw unavailable();
  if(!slot.checkoutStartedAt)await tx.update(instantSlots).set({checkoutStartedAt:new Date()}).where(eq(instantSlots.id,slot.id));
  return true;
 });
}
async function cancelUnpaidHold(jobId:number,owner?:number,confirmedCancelledIntent?:string){
 const db=await getDb();return db.transaction(async tx=>{
  const [job]=await tx.select().from(jobs).where(eq(jobs.id,jobId)).for("update");
  if(!job||job.status!=="awaiting_payment"||(owner!==undefined&&job.homeownerId!==owner))return false;
  const [slot]=await tx.select().from(instantSlots).where(eq(instantSlots.jobId,jobId)).for("update");
  const [payment]=await tx.select().from(payments).where(eq(payments.jobId,jobId)).for("update");
  if(!slot||slot.status!=="reserved"||!payment||!["pending","failed"].includes(payment.status)|| (confirmedCancelledIntent ? payment.stripePaymentIntentId!==confirmedCancelledIntent : !!slot.checkoutStartedAt||!!payment.stripePaymentIntentId)|| (owner===undefined&&(!slot.holdUntil||slot.holdUntil>new Date())))return false;
  await tx.update(instantSlots).set({status:"withdrawn"}).where(eq(instantSlots.id,slot.id));
  await tx.update(jobs).set({status:"cancelled",cancelReason:"booking_hold_cancelled",cancelledAt:new Date()}).where(eq(jobs.id,jobId));
  await tx.update(bids).set({status:"cancelled"}).where(eq(bids.jobId,jobId));
  await tx.update(payments).set({status:"failed"}).where(eq(payments.jobId,jobId));
  await tx.update(jobAppointments).set({status:"cancelled"}).where(eq(jobAppointments.jobId,jobId));
  for(const userId of [job.homeownerId,slot.handymanId])await tx.insert(notifications).values({userId,type:"system",title:"Unpaid reservation cancelled",message:"The appointment reservation ended. No payment was collected.",link:userId===job.homeownerId?"/jobs/"+jobId:"/handyman/jobs/"+jobId});
  return true;
 });
}
export async function reconcileExpiredBooking(jobId:number,owner?:number){
 const db=await getDb();const [row]=await db.select({slot:instantSlots,job:jobs,payment:payments}).from(instantSlots).innerJoin(jobs,eq(jobs.id,instantSlots.jobId)).innerJoin(payments,eq(payments.jobId,jobs.id)).where(eq(jobs.id,jobId)).limit(1);
 if(!row||row.job.status!=="awaiting_payment"||row.slot.status!=="reserved"||!row.slot.holdUntil||row.slot.holdUntil>new Date()||(owner!==undefined&&row.job.homeownerId!==owner))return false;
 const id=row.payment.stripePaymentIntentId;if(!id)return cancelUnpaidHold(jobId,owner);
 const intent=await retrievePaymentIntent(id);const expected={id,amount:row.payment.amount,jobId,homeownerId:row.job.homeownerId,handymanId:row.slot.handymanId};
 if(!matchesIntent(intent,expected))return false;
 if(intent.status==="succeeded"){await reconcilePayment(intent);return false;}
 if(intent.status==="processing"||intent.status==="requires_capture")return false;
 const cancelled=intent.status==="canceled"?intent:await stripe.paymentIntents.cancel(id,{}, {idempotencyKey:"booking-expiry-"+id});
 if(cancelled.status!=="canceled"||!matchesIntent(cancelled,expected)||cancelled.amount_received!==0)return false;
 return cancelUnpaidHold(jobId,owner,id);
}
export async function checkBookingHolds(now:Date){
 if(!bookingEnabled())return;const db=await getDb();
 const rows=await db.select({jobId:instantSlots.jobId}).from(instantSlots).innerJoin(jobs,eq(jobs.id,instantSlots.jobId)).where(and(eq(instantSlots.status,"reserved"),eq(jobs.status,"awaiting_payment"),lte(instantSlots.holdUntil,now))).orderBy(asc(instantSlots.holdUntil)).limit(50);
 for(const row of rows)if(row.jobId)try{await reconcileExpiredBooking(row.jobId);}catch(e){console.error("[Booking] hold cleanup failed",row.jobId,e);}
}
