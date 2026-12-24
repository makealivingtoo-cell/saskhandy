import {receiveSms,beginSms,updateSmsStatus,isSmsSuppressed,claimChatSms} from "./smsLedger";
import {smsMessages} from "../drizzle/schema";
import {describe,it,expect,beforeAll,afterAll,vi} from "vitest";
import {eq,and} from "drizzle-orm";
import {getDb,closeDb,createJob,getJobById,createLocalUser} from "./db";
import {appRouter} from "./routers";
import {checkMatchingWorkflows} from "./jobMatchingWorker";
import {checkAppointmentReminders} from "./appointmentRouter";
import {checkHomeMaintenance} from "./myHomeRouter";
import {reconcilePayment} from "./paymentReconciliation";
import {claimBookingCheckout,reconcileExpiredBooking} from "./instantBookingRouter";
import {checkRefundCases,finalizeSecuredJob} from "./refundRouter";
import {checkRecurringRequests} from "./serviceWorkflows";
import {jobAppointments,recurringRequests} from "../drizzle/schema";
import {stripe,retrievePaymentIntent} from "./stripe";
import type Stripe from "stripe";
import {reconcileCommissionCheckout} from "./commissionRouter";
import {instantSlots} from "../drizzle/schema";
import {saskatoonDate} from "../shared/bookingSchedule";
import {sendNewJobPostedEmail} from "./email";
import {users,handymanProfiles,jobs,bids,payments,quotes,jobMatchRuns,jobMatchInvitations,notifications} from "../drizzle/schema";
import type {TrpcContext} from "./_core/context";
const run=process.env.GITHUB_ACTIONS==="true"&&process.env.SASKHANDY_V2_INTEGRATION==="1"&&(()=>{try{const u=new URL(process.env.DATABASE_URL??"");return u.hostname==="127.0.0.1"&&u.pathname==="/saskhandy_v2_integration_ci";}catch{return false;}})();
describe.skipIf(!run)("V2 real MySQL integration (isolated CI)",()=>{
 const ctx=(id:number,role:"homeowner"|"handyman"|"admin"="homeowner"):TrpcContext=>({user:{id,openId:"ci-"+id,name:"CI user "+id,email:null,role:role==="admin"?"admin":"user",userType:role==="admin"?"homeowner":role,emailVerified:true} as TrpcContext["user"],req:{} as TrpcContext["req"],res:{} as TrpcContext["res"]});
 const caller=(id:number,role:"homeowner"|"handyman"|"admin"="homeowner")=>appRouter.createCaller(ctx(id,role));
 const jobData={homeownerId:1,title:"Install shelves",description:"Install two shelves in the living room.",category:"Carpentry",location:"Saskatoon, SK"};
 beforeAll(async()=>{
  for(const flag of ["MATCHING","APPOINTMENTS","HOME","PRO","BOOKING","RESOLUTION","SERVICE_WORKFLOWS"])vi.stubEnv("SASKHANDY_V2_"+flag,"1");
  const db=await getDb();
  await db.insert(users).values([{id:1,openId:"ci-1",name:"CI homeowner",userType:"homeowner",emailVerified:true},{id:2,openId:"ci-2",name:"CI professional",email:"ci-pro@example.invalid",userType:"handyman",emailVerified:true},{id:3,openId:"ci-3",name:"Other homeowner",userType:"homeowner",emailVerified:true},{id:4,openId:"ci-4",name:"Other professional",userType:"handyman",emailVerified:true},{id:5,openId:"ci-5",name:"CI admin",role:"admin",userType:"homeowner",emailVerified:true}]);
  await db.insert(handymanProfiles).values([{userId:2,bio:"Experienced carpenter providing home installation services.",categories:'["Carpentry"]',serviceArea:"Saskatoon",identityVerificationStatus:"approved",profileImageUrl:"https://example.invalid/p.png"},{userId:4,bio:"Experienced carpenter providing home installation services.",categories:'["Carpentry"]',serviceArea:"Regina",identityVerificationStatus:"approved",profileImageUrl:"https://example.invalid/p.png"}]);
 });
 afterAll(async()=>{vi.unstubAllEnvs();await closeDb();});
 it("blocks normalized duplicate sign-ups, including concurrent requests, without changing existing rows",async()=>{
  const db=await getDb();
  const now=new Date();
  const person={name:"Registration CI",email:"registration-ci@example.invalid",phoneNumber:"3065550101",passwordHash:"test",userType:"homeowner" as const,termsVersionAccepted:"ci",privacyVersionAccepted:"ci",termsAcceptedAt:now,privacyAcceptedAt:now,ageConfirmedAt:now,marketingOptIn:false};
  const registered=await createLocalUser(person);
  expect(registered.phoneNumber).toBe("+13065550101");
  await expect(createLocalUser({...person,email:" REGISTRATION-CI@EXAMPLE.INVALID ",phoneNumber:"3065550102"})).rejects.toMatchObject({code:"CONFLICT"});
  await expect(createLocalUser({...person,email:"registration-other@example.invalid",phoneNumber:"+1 (306) 555-0101",userType:"handyman"})).rejects.toMatchObject({code:"CONFLICT"});
  // Two requests may both begin before either has inserted a user.
  const parallel=await Promise.allSettled([
   createLocalUser({...person,email:"registration-race-a@example.invalid",phoneNumber:"3065550103"}),
   createLocalUser({...person,email:"registration-race-b@example.invalid",phoneNumber:"1 (306) 555-0103"})
  ]);
  expect(parallel.filter(result=>result.status==="fulfilled")).toHaveLength(1);
  expect(parallel.filter(result=>result.status==="rejected")).toMatchObject([{reason:{code:"CONFLICT"}}]);
  const sameEmail=await Promise.allSettled([
   createLocalUser({...person,email:"registration-race-email@example.invalid",phoneNumber:"3065550104"}),
   createLocalUser({...person,email:"REGISTRATION-RACE-EMAIL@example.invalid",phoneNumber:"3065550105"})
  ]);
  expect(sameEmail.filter(result=>result.status==="fulfilled")).toHaveLength(1);
  expect(sameEmail.filter(result=>result.status==="rejected")).toMatchObject([{reason:{code:"CONFLICT"}}]);

  // Pre-existing duplicates and legacy formats must not be modified.
  await db.insert(users).values([
    {openId:"ci-legacy-signup-1",name:"Legacy one",email:"registration-legacy@example.invalid",phoneNumber:"(306) 555-0106"},
    {openId:"ci-legacy-signup-2",name:"Legacy two",email:"registration-legacy@example.invalid",phoneNumber:"+13065550106"},
    {openId:"deleted_ci_signup",name:"Deleted User",email:"deleted-ci@example.invalid",phoneNumber:"3065550107",userType:"unset"}
  ]);
  await expect(createLocalUser({...person,email:"registration-legacy@example.invalid",phoneNumber:"3065550108"})).rejects.toMatchObject({code:"CONFLICT"});
  await expect(createLocalUser({...person,email:"registration-fresh@example.invalid",phoneNumber:"3065550106"})).rejects.toMatchObject({code:"CONFLICT"});
  expect(await db.select({id:users.id}).from(users).where(eq(users.email,"registration-legacy@example.invalid"))).toHaveLength(2);
  expect((await createLocalUser({...person,email:"registration-reused@example.invalid",phoneNumber:"3065550107"})).phoneNumber).toBe("+13065550107");
  // The lock must be released on both success and conflict.
  await expect(createLocalUser({...person,email:"registration-final@example.invalid",phoneNumber:"3065550109"})).resolves.toMatchObject({email:"registration-final@example.invalid"});
 },15000);
 it("corrects external jobs, derives commission and preserves unrelated restrictions",async()=>{
  const db=await getDb(),admin=caller(5,"admin"),pro=caller(2,"handyman");
  vi.stubEnv("SASKHANDY_ACCOUNT_MANAGEMENT","1");
  try{
   const [j]=await db.insert(jobs).values({...jobData,status:"cancelled",cancelReason:"hired_outside_saskhandy"});
   const jobId=Number(j.insertId);
   const [b]=await db.insert(bids).values({jobId,handymanId:2,bidAmount:"350.00",status:"pending"});
   const bidId=Number(b.insertId);
   const correction={jobId,bidId,reason:"CI verified work and agreed price",confirmed:true as const};
   await expect(pro.externalJobAdmin.complete(correction)).rejects.toThrow();
   await admin.externalJobAdmin.complete(correction);
   await expect(admin.externalJobAdmin.complete(correction)).rejects.toThrow();
   expect((await getJobById(jobId))?.status).toBe("completed");
   expect(await db.select().from(payments).where(eq(payments.jobId,jobId))).toHaveLength(0);
   const request={userId:2,jobId,reason:"CI verified full commission unpaid",deadlineDays:7 as const,restrictUntilPaid:true,verified:true as const};
   await expect(pro.commission.create(request)).rejects.toThrow();
   await admin.commission.create(request);
   await expect(admin.commission.create(request)).rejects.toThrow();
   expect((await pro.commission.mine({userId:2}))[0].amountCents).toBe(7000);
   expect((await pro.accountManagement.mine({userId:2})).status).toBe("restricted");
   await expect(caller(4,"handyman").commission.checkout({jobId})).rejects.toThrow();
   await expect(pro.auth.setUserType({userType:"homeowner"})).rejects.toThrow();
   await admin.accountManagement.saveAction({userId:2,action:"status",status:"locked",reason:"Separate review",message:"Separate restriction",duration:"indefinite",email:false,sms:false});
   await admin.commission.adminResolve({jobId,action:"manual_paid",reason:"CI verified full external payment"});
   expect((await pro.accountManagement.mine({userId:2})).status).toBe("locked");
   await admin.accountManagement.saveAction({userId:2,action:"status",status:"active",reason:"Review resolved",message:"Access restored",duration:"indefinite",email:false,sms:false});
   expect((await pro.accountManagement.mine({userId:2})).status).toBe("active");
  }finally{vi.stubEnv("SASKHANDY_ACCOUNT_MANAGEMENT","0");}
 });
 it("reuses checkout, verifies exact Stripe settlement and releases only the paid hold",async()=>{
  const db=await getDb(),admin=caller(5,"admin"),pro=caller(2,"handyman");
  vi.stubEnv("SASKHANDY_ACCOUNT_MANAGEMENT","1");
  try{
   async function request(){
    const [j]=await db.insert(jobs).values({...jobData,status:"cancelled",cancelReason:"hired_outside_saskhandy"});
    const jobId=Number(j.insertId);
    const [b]=await db.insert(bids).values({jobId,handymanId:2,bidAmount:"100.00",status:"pending"});
    await admin.externalJobAdmin.complete({jobId,bidId:Number(b.insertId),reason:"CI verified external work and price",confirmed:true});
    await admin.commission.create({userId:2,jobId,reason:"CI verified commission unpaid",deadlineDays:7,restrictUntilPaid:true,verified:true});
    return jobId;
   }
   const jobId=await request(),otherJobId=await request();
   const metadata={kind:"saskhandy_commission",commissionJobId:String(jobId),handymanId:"2",attempt:"1"};
   const open={id:"cs_test_commission",url:"https://checkout.stripe.com/c/pay/cs_test_commission",status:"open",payment_status:"unpaid",amount_total:2000,currency:"cad",metadata,payment_intent:null} as Stripe.Response<Stripe.Checkout.Session>;
   const create=vi.mocked(stripe.checkout.sessions.create);
   const retrieve=vi.mocked(stripe.checkout.sessions.retrieve);
   create.mockResolvedValueOnce(open);
   expect((await pro.commission.checkout({jobId})).url).toBe(open.url);
   expect(create).toHaveBeenLastCalledWith(expect.objectContaining({line_items:[expect.objectContaining({price_data:expect.objectContaining({unit_amount:2000,currency:"cad"})})]}),expect.objectContaining({idempotencyKey:"saskhandy-commission-"+jobId+"-1"}));
   retrieve.mockResolvedValueOnce(open).mockResolvedValueOnce(open);
   expect((await pro.commission.checkout({jobId})).url).toBe(open.url);
   const paid={...open,status:"complete",payment_status:"paid",payment_intent:{id:"pi_test_commission",status:"succeeded",amount_received:2000,currency:"cad"}} as Stripe.Response<Stripe.Checkout.Session>;
   retrieve.mockResolvedValueOnce({...paid,amount_total:1});
   expect(await reconcileCommissionCheckout(jobId,open.id)).toBe(false);
   retrieve.mockResolvedValueOnce(paid);
   expect(await reconcileCommissionCheckout(jobId,open.id)).toBe(true);
   retrieve.mockResolvedValueOnce(paid);
   expect(await reconcileCommissionCheckout(jobId,open.id)).toBe(true);
   expect((await pro.accountManagement.mine({userId:2})).status).toBe("restricted");
   await pro.commission.dispute({jobId:otherJobId,reason:"CI disputed the second charge"});
   expect((await pro.accountManagement.mine({userId:2})).status).toBe("active");
   await admin.commission.adminResolve({jobId:otherJobId,action:"waive",reason:"CI reviewed and waived disputed charge"});
   expect(await db.select().from(payments).where(eq(payments.jobId,jobId))).toHaveLength(0);
  }finally{vi.stubEnv("SASKHANDY_ACCOUNT_MANAGEMENT","0");}
 });
 it("stores one inbound reply, synchronizes STOP, and rejects non-admin inbox access",async()=>{
  const db=await getDb(),phone="+13065550199";
  await db.update(users).set({phoneNumber:"(306) 555-0199",smsConsent:true}).where(eq(users.id,3));
  vi.stubEnv("SASKHANDY_SMS_UPGRADE","1");
  try{
   const inbound={From:phone,MessageSid:"SM"+"a".repeat(32),Body:"Thanks"};
   await receiveSms(inbound);await receiveSms(inbound);
   let rows=await db.select().from(smsMessages).where(eq(smsMessages.phone,phone));
   expect(rows).toHaveLength(1);expect(rows[0].userId).toBe(3);
   await expect(caller(3).smsAdmin.list()).rejects.toThrow();
   const list=await caller(5,"admin").smsAdmin.list();
   expect(list.rows.some(r=>r.providerSid===inbound.MessageSid)).toBe(true);
   await caller(5,"admin").smsAdmin.read({id:rows[0].id});
   await receiveSms({From:phone,MessageSid:"SM"+"b".repeat(32),Body:"STOP"});
   const [u]=await db.select().from(users).where(eq(users.id,3));
   expect(u.smsConsent).toBe(false);expect(u.smsOptedOutAt).not.toBeNull();expect(await isSmsSuppressed(phone)).toBe(true);
   await expect(caller(5,"admin").smsAdmin.reply({id:rows[0].id,body:"Thanks",confirmPermission:true})).rejects.toThrow();
  }finally{vi.stubEnv("SASKHANDY_SMS_UPGRADE","0");}
 });
 it("restricts new customer SMS to authorized admins and eligible unique recipients",async()=>{
  const db=await getDb(),phone="+13065550195",admin=caller(5,"admin").smsAdmin;
  const payload={userId:1,phone,body:"CI service message",confirmPermission:true as const};
  vi.stubEnv("SASKHANDY_SMS_UPGRADE","1");
  try{
   await db.update(users).set({phoneNumber:phone,smsConsent:true}).where(eq(users.id,1));
   await expect(caller(1).smsAdmin.recipients({search:"CI homeowner"})).rejects.toThrow();
   await expect(caller(1).smsAdmin.compose(payload)).rejects.toThrow();
   expect(await admin.recipients({search:"CI homeowner"})).toEqual([expect.objectContaining({id:1,phone,blocked:null})]);
   await expect(admin.compose({...payload,phone:"+13065550194"})).rejects.toThrow();
   await db.update(users).set({phoneNumber:phone,smsConsent:true}).where(eq(users.id,2));
   expect((await admin.recipients({search:"CI homeowner"}))[0].blocked).toBeTruthy();
   await expect(admin.compose(payload)).rejects.toThrow();
   await db.update(users).set({phoneNumber:null,smsConsent:false}).where(eq(users.id,2));
   await db.update(users).set({smsConsent:false}).where(eq(users.id,1));
   await expect(admin.compose(payload)).rejects.toThrow();
   expect((await admin.recipients({search:"CI homeowner"}))[0].blocked).toBeTruthy();
   await db.update(users).set({smsConsent:true}).where(eq(users.id,1));
   await receiveSms({From:phone,MessageSid:"SM"+"9".repeat(32),Body:"STOP"});
   await expect(admin.compose(payload)).rejects.toThrow();
   expect((await admin.recipients({search:"CI homeowner"}))[0].blocked).toBeTruthy();
  }finally{
   await db.update(users).set({phoneNumber:null,smsConsent:false,smsOptedOutAt:null}).where(eq(users.id,1));
   await db.update(users).set({phoneNumber:null,smsConsent:false}).where(eq(users.id,2));
   vi.stubEnv("SASKHANDY_SMS_UPGRADE","0");
  }
 });
 it("groups SMS by phone, keeps unread counts and scopes read updates to shown messages",async()=>{
  const db=await getDb(),phone="+13065550197",other="+13065550196";
  vi.stubEnv("SASKHANDY_SMS_UPGRADE","1");
  try{
   await receiveSms({From:phone,MessageSid:"SM"+"d".repeat(32),Body:"First"});
   await receiveSms({From:phone,MessageSid:"SM"+"e".repeat(32),Body:"Second"});
   await receiveSms({From:other,MessageSid:"SM"+"f".repeat(32),Body:"Other"});
   const id=await beginSms(phone,"admin reply","Reply");await updateSmsStatus(id,"SM"+"1".repeat(32),"failed","30000");
   const admin=caller(5,"admin").smsAdmin;
   const groups=await admin.conversations({filter:"unread",search:"5550197",page:0});
   expect(groups.rows).toHaveLength(1);expect(groups.rows[0].unread).toBe(2);expect(groups.rows[0].failed).toBe(1);
   const history=await admin.thread({phone,page:0});expect(history.rows).toHaveLength(3);expect(history.replyId).toBeTruthy();
   const first=history.rows.find(r=>r.body==="First")!,otherRow=(await admin.thread({phone:other,page:0})).rows[0];
   await admin.readShown({phone,ids:[first.id,otherRow.id]});
   expect((await admin.conversations({filter:"unread",search:"5550197",page:0})).rows[0].unread).toBe(1);
   expect((await admin.thread({phone:other,page:0})).rows[0].readAt).toBeNull();
   expect((await admin.conversations({filter:"failed",search:"5550197",page:0})).rows).toHaveLength(1);
   await expect(caller(3).smsAdmin.thread({phone,page:0})).rejects.toThrow();
   await expect(caller(3).smsAdmin.summary()).rejects.toThrow();
  }finally{vi.stubEnv("SASKHANDY_SMS_UPGRADE","0");}
 });
 it("serializes chat cooldown and does not regress delivered status",async()=>{
  const db=await getDb(),phone="+13065550198",now=new Date();
  const claims=await Promise.all([claimChatSms(phone,now),claimChatSms(phone,now)]);
  expect(claims.filter(Boolean)).toHaveLength(1);
  const id=await beginSms(phone,"quote link","SaskHandy: https://saskhandy.com/quote/private-token");
  const sid="SM"+"c".repeat(32);
  await updateSmsStatus(id,sid,"delivered");
  await updateSmsStatus(id,sid,"sent");
  const [row]=await db.select().from(smsMessages).where(eq(smsMessages.id,id));
  expect(row.status).toBe("delivered");expect(row.body).not.toContain("private-token");
 });
 it("queues matching, respects eligibility, retries a failed email and never duplicates the in-app invitation",async()=>{
  const db=await getDb(),id=await createJob(jobData,true);
  vi.mocked(sendNewJobPostedEmail).mockRejectedValueOnce(new Error("CI simulated mail outage"));
  await checkMatchingWorkflows(new Date(Date.now()+1000));
  let invite=await db.select().from(jobMatchInvitations).where(eq(jobMatchInvitations.jobId,id));
  expect(invite.map(i=>i.handymanId)).toEqual([2]);expect(invite[0].attempts).toBe(1);expect(invite[0].emailStatus).toBe("pending");
  await db.update(jobMatchInvitations).set({nextAttemptAt:new Date(Date.now()-1000)}).where(eq(jobMatchInvitations.jobId,id));
  await checkMatchingWorkflows(new Date(Date.now()+2000));
  invite=await db.select().from(jobMatchInvitations).where(eq(jobMatchInvitations.jobId,id));expect(invite).toHaveLength(1);expect(invite[0].emailStatus).toBe("sent");expect(invite[0].attempts).toBe(2);
  const notices=await db.select().from(notifications).where(and(eq(notifications.userId,2),eq(notifications.link,"/handyman/jobs/"+id)));expect(notices).toHaveLength(1);
  expect((await caller(1).jobs.matchingStatus({jobId:id}))?.invited).toBe(1);
  await expect(caller(3).jobs.matchingStatus({jobId:id})).rejects.toThrow();
  await expect(caller(1).admin.matchingHealth()).rejects.toThrow();
  expect(await caller(5,"admin").admin.matchingHealth()).not.toBeNull();
  await db.insert(bids).values({jobId:id,handymanId:2,bidAmount:"90.00"});
  await db.update(jobMatchRuns).set({nextRunAt:new Date(Date.now()-1000)}).where(eq(jobMatchRuns.jobId,id));
  await checkMatchingWorkflows();expect((await caller(1).jobs.matchingStatus({jobId:id}))?.status).toBe("quote_received");
 });
 it("handles no-quote exhaustion and does not notify closed requests",async()=>{
  const db=await getDb();const id=await createJob({...jobData,category:"Painting"},true);const closed=await createJob({...jobData,status:"cancelled"},true);
  await db.update(jobMatchRuns).set({wave:3,nextRunAt:new Date(Date.now()-1000)}).where(eq(jobMatchRuns.jobId,id));
  await checkMatchingWorkflows(new Date(Date.now()+1000));
  expect((await caller(1).jobs.matchingStatus({jobId:id}))?.status).toBe("no_quote");expect((await db.select().from(jobMatchRuns).where(eq(jobMatchRuns.jobId,closed)))[0].status).toBe("closed");
  await checkMatchingWorkflows(new Date(Date.now()+2000));expect(await db.select().from(notifications).where(and(eq(notifications.userId,1),eq(notifications.link,"/jobs/"+id)))).toHaveLength(1);
 });
 it("enforces two-party appointments, rejects overlap, preserves job/payment when cancelled and sends one reminder",async()=>{
  const db=await getDb();const id=await createJob({...jobData,status:"in_progress",selectedHandymanId:2});const otherId=await createJob({...jobData,homeownerId:3,status:"in_progress",selectedHandymanId:2});
  await db.insert(payments).values({jobId:id,homeownerId:1,handymanId:2,amount:"100.00",platformFee:"20.00",handymanPayout:"80.00",status:"completed"});
  const start=new Date(Date.now()+3*3600000),end=new Date(start.getTime()+3600000),input={jobId:id,version:0,startAt:start.toISOString(),endAt:end.toISOString()};
  await expect(caller(3).appointments.propose(input)).rejects.toThrow();await caller(1).appointments.propose(input);await expect(caller(1).appointments.respond({jobId:id,version:1,accept:true})).rejects.toThrow();await caller(2,"handyman").appointments.respond({jobId:id,version:1,accept:true});
  expect((await caller(1).appointments.getForJob({jobId:id})).appointment?.status).toBe("confirmed");
  await caller(3).appointments.propose({...input,jobId:otherId});await expect(caller(2,"handyman").appointments.respond({jobId:otherId,version:1,accept:true})).rejects.toThrow();
  await checkAppointmentReminders(new Date());await checkAppointmentReminders(new Date());
  const reminders=await db.select().from(notifications).where(eq(notifications.title,"Your appointment is coming up"));expect(reminders).toHaveLength(2);
  await caller(1).appointments.cancel({jobId:id,version:2});expect((await getJobById(id))?.status).toBe("in_progress");expect((await db.select().from(payments).where(eq(payments.jobId,id)))[0].status).toBe("completed");
 });
 it("isolates saved professionals and maintenance tasks by homeowner",async()=>{
  await caller(1).myHome.addProperty({label:"Home",city:"Saskatoon"});const p=(await caller(1).myHome.overview()).properties[0];expect(p).toBeDefined();
  await expect(caller(3).myHome.addTask({propertyId:p.id,title:"Furnace filter",dueDate:"2026-01-01"})).rejects.toThrow();
  await caller(1).myHome.addTask({propertyId:p.id,title:"Furnace filter",dueDate:"2026-01-01"});
  await caller(1).myHome.save({handymanId:2,saved:true});await caller(1).myHome.save({handymanId:2,saved:true});
  expect((await caller(1).myHome.overview()).saved).toHaveLength(1);expect((await caller(3).myHome.overview()).properties).toHaveLength(0);
  const t=(await caller(1).myHome.overview()).maintenance[0];await caller(3).myHome.completeTask({id:t.id,completed:true});expect((await caller(1).myHome.overview()).maintenance[0].completed).toBe(false);
  await checkHomeMaintenance(new Date("2026-02-01T12:00:00Z"));await checkHomeMaintenance(new Date("2026-02-01T12:00:00Z"));
  const db=await getDb();expect(await db.select().from(notifications).where(and(eq(notifications.userId,1),eq(notifications.title,"Home maintenance reminder")))).toHaveLength(1);
 });
 it("shows past professionals only to their homeowner, without requiring a saved favourite",async()=>{
  const db=await getDb();
  const [inserted]=await db.insert(jobs).values({...jobData,homeownerId:3,location:"Regina",status:"completed",selectedHandymanId:4});
  const overview=await caller(3).myHome.overview();
  const pro=overview.professionals.find(p=>p.id===4);
  expect(pro).toMatchObject({id:4,saved:false,lastProject:{id:Number(inserted.insertId)},canRequest:true});
  expect(pro).not.toHaveProperty("emailVerified");
  expect(pro).not.toHaveProperty("bio");
  expect((await caller(3).myHome.isSaved({handymanId:4})).saved).toBe(false);
  expect((await caller(1).myHome.overview()).professionals.some(p=>p.lastProject?.id===Number(inserted.insertId))).toBe(false);
  await expect(caller(2,"handyman").myHome.overview()).rejects.toThrow();
  vi.stubEnv("SASKHANDY_V2_MATCHING","0");
  try{
   expect((await caller(3).myHome.overview()).professionals.find(p=>p.id===4)?.canRequest).toBe(false);
  }finally{vi.stubEnv("SASKHANDY_V2_MATCHING","1");}
 });
 it("keeps quote templates and customer information private",async()=>{
  const db=await getDb();const [q]=await db.insert(quotes).values({handymanId:2,sourceType:"handyman_customer",homeownerName:"CI customer",homeownerEmail:"customer@example.invalid",title:"Repair",scope:"Repair a cabinet",subtotal:"100.00",totalAmount:"100.00",platformFeeRate:"0.00",platformFeeAmount:"0.00",status:"paid",publicToken:"x".repeat(64)});
  const quoteId=Number(q.insertId);
  await expect(caller(4,"handyman").proTools.saveTemplate({quoteId,name:"Repair"})).rejects.toThrow();
  await caller(2,"handyman").proTools.saveTemplate({quoteId,name:"Cabinet repair"});const overview=await caller(2,"handyman").proTools.overview();
  expect(overview.templates).toHaveLength(1);expect(overview.templates[0]).not.toHaveProperty("homeownerEmail");expect(overview.templates[0]).not.toHaveProperty("publicToken");expect(overview.summary?.paidAmount).toBe(100);
  expect((await caller(4,"handyman").proTools.overview()).customers).toHaveLength(0);await expect(caller(1).proTools.overview()).rejects.toThrow();
 });
 it("reserves one fixed-price slot and reconciles only the exact paid intent",async()=>{
  const db=await getDb();await db.update(handymanProfiles).set({categories:'["Carpentry","General Helper"]'}).where(eq(handymanProfiles.userId,2));
  const start=new Date(Date.now()+30*3600000),end=new Date(start.getTime()+3600000);
  await caller(2,"handyman").instantBooking.publish({service:"assembly",scope:"One small table, instructions provided",price:100,startAt:start.toISOString(),endAt:end.toISOString()});
  const slot=(await caller(1).instantBooking.catalog()).slots[0];expect(slot).toBeDefined();
  const input={id:slot.id,expectedPrice:100,acceptedScope:true as const};
  const results=await Promise.allSettled([caller(1).instantBooking.reserve(input),caller(3).instantBooking.reserve(input)]);
  const winners=results.filter(r=>r.status==="fulfilled");expect(winners).toHaveLength(1);const jobId=(winners[0] as PromiseFulfilledResult<{jobId:number}>).value.jobId;
  const job=await getJobById(jobId);expect(job?.status).toBe("awaiting_payment");const owner=job!.homeownerId;
  expect((await caller(owner).instantBooking.reserve(input)).jobId).toBe(jobId);
  await claimBookingCheckout(jobId,owner);await expect(caller(owner).instantBooking.cancelHold({jobId})).rejects.toThrow();
  await db.update(payments).set({stripePaymentIntentId:"pi_ci_booking"}).where(eq(payments.jobId,jobId));
  const intent={id:"pi_ci_booking",amount:10000,amount_received:10000,currency:"cad",status:"succeeded",metadata:{jobId:String(jobId),homeownerId:String(owner),handymanId:"2"}};
  expect(await reconcilePayment({...intent,amount_received:99})).toBe("ignored");expect((await getJobById(jobId))?.status).toBe("awaiting_payment");
  expect(await reconcilePayment(intent)).toBe("applied");expect((await getJobById(jobId))?.status).toBe("in_progress");
  expect(await reconcilePayment({...intent,status:"requires_payment_method"})).toBe("ignored");expect(await reconcilePayment(intent)).toBe("ignored");
  expect((await getJobById(jobId))?.status).toBe("in_progress");
 });
 it("cancels an unpaid reservation without moving money",async()=>{
  const db=await getDb(),start=new Date(Date.now()+48*3600000),end=new Date(start.getTime()+3600000);
  await caller(2,"handyman").instantBooking.publish({service:"assembly",scope:"One small shelf kit, no anchoring",price:80,startAt:start.toISOString(),endAt:end.toISOString()});
  const slot=(await caller(1).instantBooking.catalog()).slots.find(s=>Number(s.price)===80)!;
  const {jobId}=await caller(1).instantBooking.reserve({id:slot.id,expectedPrice:80,acceptedScope:true});
  await expect(caller(3).instantBooking.cancelHold({jobId})).rejects.toThrow();
  await caller(1).instantBooking.cancelHold({jobId});
  expect((await getJobById(jobId))?.status).toBe("cancelled");const [payment]=await db.select().from(payments).where(eq(payments.jobId,jobId));expect(payment.stripePaymentIntentId).toBeNull();expect(payment.status).toBe("failed");
 });

 it("keeps private repeat requests out of other professionals' and guests' feeds",async()=>{
  await caller(1).myHome.save({handymanId:2,saved:true});
  const {jobId}=await caller(1).jobs.create({title:"Private repeat work",description:"Repair a small freestanding wooden chair.",category:"Carpentry",location:"Saskatoon, SK",requestedHandymanId:2});
  const guest=appRouter.createCaller({...ctx(1),user:null});
  await expect(guest.jobs.getById({jobId})).rejects.toThrow();await expect(caller(4,"handyman").jobs.getById({jobId})).rejects.toThrow();
  expect((await caller(2,"handyman").jobs.getById({jobId})).id).toBe(jobId);
  expect((await guest.jobs.getOpen({limit:100,offset:0})).some(j=>j.id===jobId)).toBe(false);
  expect((await caller(2,"handyman").jobs.getOpen({limit:100,offset:0})).some(j=>j.id===jobId)).toBe(true);
  await expect(caller(4,"handyman").bids.create({jobId,bidAmount:50})).rejects.toThrow();
  await checkMatchingWorkflows(new Date(Date.now()+1000));
  const db=await getDb();expect((await db.select().from(jobMatchInvitations).where(eq(jobMatchInvitations.jobId,jobId))).map(r=>r.handymanId)).toEqual([2]);
 });
 it("releases an expired checkout only after Stripe confirms zero collected funds",async()=>{
  const db=await getDb(),start=new Date(Date.now()+72*3600000),end=new Date(start.getTime()+3600000);
  await caller(2,"handyman").instantBooking.publish({service:"assembly",scope:"One small assembly kit",price:85,startAt:start.toISOString(),endAt:end.toISOString()});
  const slot=(await caller(1).instantBooking.catalog()).slots.find(s=>Number(s.price)===85)!;
  const {jobId}=await caller(1).instantBooking.reserve({id:slot.id,expectedPrice:85,acceptedScope:true});
  await claimBookingCheckout(jobId,1);await db.update(instantSlots).set({holdUntil:new Date(Date.now()-1000)}).where(eq(instantSlots.jobId,jobId));
  expect(await reconcileExpiredBooking(jobId,1)).toBe(false);
  await db.update(payments).set({stripePaymentIntentId:"pi_expiry_ci"}).where(eq(payments.jobId,jobId));
  const intent={id:"pi_expiry_ci",amount:8500,amount_received:0,currency:"cad",status:"requires_payment_method",metadata:{jobId:String(jobId),homeownerId:"1",handymanId:"2"}} as Stripe.PaymentIntent;
  vi.mocked(retrievePaymentIntent).mockResolvedValueOnce({...intent,status:"processing"});expect(await reconcileExpiredBooking(jobId,1)).toBe(false);
  vi.mocked(retrievePaymentIntent).mockResolvedValueOnce(intent);vi.mocked(stripe.paymentIntents.cancel).mockResolvedValueOnce({...intent,status:"canceled"} as Stripe.Response<Stripe.PaymentIntent>);
  expect(await reconcileExpiredBooking(jobId,1)).toBe(true);expect((await getJobById(jobId))?.status).toBe("cancelled");
 });
 it("publishes multiple days atomically, filters dates, and only withdraws unreserved owned slots",async()=>{
  const db=await getDb(),pro=caller(2,"handyman"),owner=caller(1);
  const dateAt=(days:number)=>saskatoonDate(new Date(Date.now()+days*86400000));
  const first=dateAt(20),second=dateAt(21),third=dateAt(22);
  const listing={service:"assembly" as const,scope:"CI multi-day assembly",price:91,schedule:{mode:"dates" as const,dates:[first,second],start:"09:00",end:"11:30",duration:60,gap:30}};
  await expect(owner.instantBooking.publishSchedule(listing)).rejects.toMatchObject({code:"FORBIDDEN"});
  expect(await pro.instantBooking.publishSchedule(listing)).toMatchObject({count:4});
  const offers=(await owner.instantBooking.catalog({handymanId:2,service:"assembly",date:first})).slots;
  expect(offers).toHaveLength(2);expect(offers.every(s=>s.scope===listing.scope&&Number(s.price)===91)).toBe(true);
  // A conflict on the first day must leave the otherwise-free third day untouched.
  await expect(pro.instantBooking.publishSchedule({...listing,service:"carpentry",schedule:{...listing.schedule,dates:[first,third]}})).rejects.toMatchObject({code:"CONFLICT"});
  expect((await owner.instantBooking.catalog({handymanId:2,date:third})).slots).toHaveLength(0);
  const {jobId}=await owner.instantBooking.reserve({id:offers[0].id,expectedPrice:91,acceptedScope:true});
  expect(await caller(4,"handyman").instantBooking.withdrawMany({ids:offers.map(s=>s.id)})).toMatchObject({count:0});
  expect(await pro.instantBooking.withdrawMany({ids:offers.map(s=>s.id)})).toMatchObject({count:1});
  const reserved=(await pro.instantBooking.mine()).slots.find(s=>s.id===offers[0].id);
  expect(reserved?.status).toBe("reserved");
  await expect(pro.instantBooking.publishSchedule({...listing,schedule:{...listing.schedule,dates:[first],end:"10:00"}})).rejects.toMatchObject({code:"CONFLICT"});
  await owner.instantBooking.cancelHold({jobId});
  const otherOffers=(await owner.instantBooking.catalog({handymanId:2,date:second})).slots;
  const customJob=await createJob({...jobData,status:"in_progress",selectedHandymanId:2});
  await owner.appointments.propose({jobId:customJob,version:0,startAt:otherOffers[0].startAt.toISOString(),endAt:otherOffers[0].endAt.toISOString()});
  await pro.appointments.respond({jobId:customJob,version:1,accept:true});
  expect((await owner.instantBooking.catalog({handymanId:2,date:second})).slots.map(s=>s.id)).toEqual([otherOffers[1].id]);
  await owner.appointments.cancel({jobId:customJob,version:2});
  await pro.instantBooking.withdrawMany({ids:[otherOffers[1].id]});
  // Concurrent overlapping publishes cannot both succeed.
  const race={...listing,schedule:{...listing.schedule,dates:[third],end:"10:00"}};
  const results=await Promise.allSettled([pro.instantBooking.publishSchedule(race),pro.instantBooking.publishSchedule(race)]);
  expect(results.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  const raceSlots=(await owner.instantBooking.catalog({handymanId:2,date:third})).slots;
  expect(raceSlots).toHaveLength(1);await pro.instantBooking.withdrawMany({ids:raceSlots.map(s=>s.id)});
 });
 it("settles an agreed partial refund exactly once and rejects competing completion",async()=>{
  const db=await getDb(),jobId=await createJob({...jobData,status:"in_progress",selectedHandymanId:2});
  await db.insert(payments).values({jobId,homeownerId:1,handymanId:2,amount:"100.00",platformFee:"20.00",handymanPayout:"80.00",status:"pending",stripePaymentIntentId:"pi_refund_ci"});
  await expect(caller(3).refunds.propose({jobId,amount:25,reason:"Partial settlement for work",settlementAcknowledged:true})).rejects.toThrow();
  await caller(1).refunds.propose({jobId,amount:25,reason:"Agreed partial work settlement",settlementAcknowledged:true});
  await expect(finalizeSecuredJob(jobId,2)).rejects.toThrow();
  await expect(caller(1).refunds.respond({jobId,accept:true,settlementAcknowledged:true})).rejects.toThrow();
  await caller(2,"handyman").refunds.respond({jobId,accept:true,settlementAcknowledged:true});
  const intent={id:"pi_refund_ci",amount:10000,amount_received:10000,currency:"cad",status:"succeeded",metadata:{jobId:String(jobId),homeownerId:"1",handymanId:"2"}} as Stripe.PaymentIntent;
  vi.mocked(retrievePaymentIntent).mockResolvedValueOnce(intent);vi.mocked(stripe.refunds.create).mockResolvedValueOnce({id:"re_ci",amount:2500,currency:"cad",payment_intent:intent.id,status:"pending"} as Stripe.Response<Stripe.Refund>);
  await checkRefundCases();expect((await caller(1).refunds.status({jobId})).case?.status).toBe("processing");expect((await getJobById(jobId))?.status).toBe("disputed");
  vi.mocked(retrievePaymentIntent).mockResolvedValueOnce(intent);vi.mocked(stripe.refunds.retrieve).mockResolvedValueOnce({id:"re_ci",amount:2500,currency:"cad",payment_intent:intent.id,status:"succeeded"} as Stripe.Response<Stripe.Refund>);
  await checkRefundCases();await checkRefundCases();
  const [p]=await db.select().from(payments).where(eq(payments.jobId,jobId));expect(p.amount).toBe("100.00");expect(p.platformFee).toBe("15.00");expect(p.handymanPayout).toBe("60.00");expect(p.status).toBe("completed");expect((await caller(1).refunds.status({jobId})).case?.status).toBe("settled");
 });

 it("keeps additional quotes separate and accepts one quote atomically",async()=>{
  const db=await getDb(),parent=await createJob({...jobData,status:"in_progress",selectedHandymanId:2});
  const input={jobId:parent,title:"Additional shelf",scope:"Install one additional small shelf",price:50,requestKey:"11111111-1111-4111-8111-111111111111"};
  await expect(caller(4,"handyman").serviceWorkflows.proposeAddition(input)).rejects.toThrow();
  const {jobId}=await caller(2,"handyman").serviceWorkflows.proposeAddition(input);
  expect((await caller(2,"handyman").serviceWorkflows.proposeAddition(input)).jobId).toBe(jobId);
  expect((await caller(1).serviceWorkflows.additions({jobId:parent})).items).toHaveLength(1);
  const [bid]=await db.select().from(bids).where(eq(bids.jobId,jobId));
  const calls=await Promise.allSettled([caller(1).bids.accept({bidId:bid.id}),caller(1).bids.accept({bidId:bid.id})]);expect(calls.filter(x=>x.status==="fulfilled")).toHaveLength(1);
  const paymentRows=await db.select().from(payments).where(eq(payments.jobId,jobId));expect(paymentRows).toHaveLength(1);expect(paymentRows[0].amount).toBe("50.00");
  expect((await getJobById(parent))?.status).toBe("in_progress");await expect(caller(1).bids.reject({bidId:bid.id})).rejects.toThrow();
 });
 it("creates one recurring private request, never a charge, and honors pause",async()=>{
  const db=await getDb();await caller(1).myHome.save({handymanId:2,saved:true});
  const next=new Date(Date.now()+2*86400000);
  await caller(1).serviceWorkflows.createPlan({handymanId:2,title:"Recurring wood care",description:"Check freestanding wooden furniture.",category:"Carpentry",location:"Saskatoon",intervalDays:14,firstDate:next.toISOString().slice(0,10),consent:true});
  const plan=(await caller(1).serviceWorkflows.recurring()).plans[0];await db.update(recurringRequests).set({nextRunAt:new Date(Date.now()-1000)}).where(eq(recurringRequests.id,plan.id));
  await Promise.all([checkRecurringRequests(new Date()),checkRecurringRequests(new Date())]);
  const result=(await caller(1).serviceWorkflows.recurring()).plans[0];expect(result.lastJobId).toBeTruthy();
  expect((await getJobById(result.lastJobId!))?.requestedHandymanId).toBe(2);
  expect(await db.select().from(payments).where(eq(payments.jobId,result.lastJobId!))).toHaveLength(0);
  expect((await caller(3).serviceWorkflows.recurring()).plans).toHaveLength(0);
  await caller(1).serviceWorkflows.setPlanStatus({id:plan.id,status:"paused"});await db.update(recurringRequests).set({nextRunAt:new Date(Date.now()-1000)}).where(eq(recurringRequests.id,plan.id));await checkRecurringRequests(new Date());expect((await caller(1).serviceWorkflows.recurring()).plans[0].lastJobId).toBe(result.lastJobId);
 });
 it("unlocks visit contact only for the paid selected quote and preserves payment restrictions",async()=>{
  const db=await getDb(),jobId=await createJob({...jobData,status:"awaiting_payment",selectedHandymanId:2});
  const [accepted]=await db.insert(bids).values({jobId,handymanId:2,bidAmount:"100.00",status:"accepted"});
  const [rejected]=await db.insert(bids).values({jobId,handymanId:4,bidAmount:"110.00",status:"rejected"});
  const bidId=Number(accepted.insertId),otherBidId=Number(rejected.insertId);
  await db.update(jobs).set({selectedBidId:bidId}).where(eq(jobs.id,jobId));
  await db.insert(payments).values({jobId,homeownerId:1,handymanId:2,amount:"100.00",platformFee:"20.00",handymanPayout:"80.00",status:"pending",stripePaymentIntentId:"pi_ci_contact"});
  const input={jobId,bidId},owner=caller(1),pro=caller(2,"handyman"),other=caller(4,"handyman");
  vi.stubEnv("SASKHANDY_BOOKING_CONTACT","1");
  try{
   expect((await owner.messages.contactPolicy(input)).canShare).toBe(false);
   await expect(owner.messages.create({...input,content:"My phone number is 306-555-0100"})).rejects.toThrow();
   await expect(owner.messages.create({...input,content:"The job address is 10 Test Street"})).rejects.toThrow();
   expect(await reconcilePayment({id:"pi_ci_contact",amount:10000,amount_received:10000,currency:"cad",status:"succeeded",metadata:{jobId:String(jobId),homeownerId:"1",handymanId:"2"}})).toBe("applied");
   expect((await owner.messages.contactPolicy(input)).canShare).toBe(true);
   expect((await pro.messages.contactPolicy(input)).canShare).toBe(true);
   expect((await other.messages.contactPolicy({jobId,bidId:otherBidId})).canShare).toBe(false);
   await expect(other.messages.create({jobId,bidId:otherBidId,content:"My phone number is 306-555-0101"})).rejects.toThrow();
   await expect(owner.messages.create({...input,content:"Please pay cash"})).rejects.toThrow();
   await owner.messages.create({...input,content:"The job address is 10 Test Street"});
   expect((await pro.messages.getForJob(input)).some(m=>m.content==="The job address is 10 Test Street")).toBe(true);
   expect((await other.messages.getForJob({jobId,bidId:otherBidId,includeJobThread:true})).some(m=>m.content.includes("10 Test Street"))).toBe(false);
   await db.update(jobs).set({status:"disputed"}).where(eq(jobs.id,jobId));
   expect((await owner.messages.contactPolicy(input)).canShare).toBe(false);
   await expect(owner.messages.create({...input,content:"My phone number is 306-555-0100"})).rejects.toThrow();
   await expect(owner.admin.bookingAttention()).rejects.toThrow();
   expect((await caller(5,"admin").admin.bookingAttention()).enabled).toBe(true);
  }finally{vi.stubEnv("SASKHANDY_BOOKING_CONTACT","0");}
 });
 it("allows missed appointment reports only after an assigned appointment",async()=>{
  const db=await getDb(),jobId=await createJob({...jobData,status:"in_progress",selectedHandymanId:2});
  await db.insert(jobAppointments).values({jobId,homeownerId:1,handymanId:2,status:"confirmed",startAt:new Date(Date.now()-7200000),endAt:new Date(Date.now()-3600000)});
  await expect(caller(3).serviceWorkflows.reportMissed({jobId,details:"Professional did not arrive."})).rejects.toThrow();
  await caller(1).serviceWorkflows.reportMissed({jobId,details:"The professional did not arrive."});
  expect((await getJobById(jobId))?.status).toBe("disputed");
  await expect(caller(1).serviceWorkflows.reportMissed({jobId,details:"The professional did not arrive."})).rejects.toThrow();
 });

});
