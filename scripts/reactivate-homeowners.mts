/**
 * One-off SaskHandy homeowner reactivation (December 2026).
 * Default: read-only dry run. Nothing runs on build/start/deploy.
 *
 * On production Render shell (use existing secrets, never commit them):
 *   pnpm exec tsx scripts/reactivate-homeowners.mts --dry-run
 * After checking copy, consent, sender, postal address, counts and plan hash:
 *   REACTIVATION_ENABLE_SEND=1 pnpm exec tsx scripts/reactivate-homeowners.mts --send --approve-plan=<hash>
 * Requires REACTIVATION_FROM_EMAIL (verified Brevo sender) and
 * REACTIVATION_MAILING_ADDRESS (valid business mailing address). Both must be
 * set before the final dry run so the hash binds the exact content/config.
 * SMS is disabled unless REACTIVATION_SMS_PERMISSIONS is set to a JSON array
 * of separately documented, current promotional-SMS consent records:
 * [{ "userId": 123, "phone": "+13065550100", "evidence": "internal consent record reference" }]
 * These examples are fictitious. The signup SMS checkbox is transactional
 * and is NOT promotional consent. Never synthesize permissions from it.
 *
 * This file can be removed after the run; do not delete communication_events
 * or sms_messages. A claimed campaign is deliberately NEVER retried by this
 * script, even after a failure or an uncertain provider response.
 */
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";

const RUN = "homeowner-reactivation-2026-12";
const PREFIX = "campaign:" + RUN + ":";
const MAX = 100;
const SUBJECT = "SaskHandy just got better!";
const LINK = "https://saskhandy.com/post-job";
const link = (channel: "email" | "sms") => LINK + "?utm_source=" + (channel === "email" ? "brevo" : "twilio") + "&utm_medium=" + channel + "&utm_campaign=homeowner_reactivation_dec2026";
const normalizeEmail = (value: unknown) => typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? value.trim().toLowerCase() : "";
function normalizePhone(value: unknown) {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+") && digits.length >= 10 && digits.length <= 15) return "+" + digits;
  if (digits.length === 10) return "+1" + digits;
  if (digits.length === 11 && digits.startsWith("1")) return "+" + digits;
  return "";
}
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const html = (s: string) => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const yes = (v: unknown) => v === true || v === 1;
type User = {id:number; role:string; userType:string; email:string|null; emailVerified:unknown; phoneNumber:string|null; marketingOptIn:unknown; marketingOptInAt:unknown; smsConsent:unknown; smsConsentAt:unknown; smsOptedOutAt:unknown};
type Permission = {userId:number; phone:string; evidence:string};
type Recipient = {id:number; channel:"email"|"sms"; destination:string};
type Contact = {email?:string; emailBlacklisted?:boolean};
type Snapshot = {users:User[]; excludedIds:Set<number>; excludedEmails:Set<string>; excludedPhones:Set<string>; suppressed:Set<string>; emailContacts:Set<string>};

function buildPlan(s: Snapshot, permissions: Permission[]) {
  const count = (values: string[]) => {
    const m = new Map<string,number>();
    for (const v of values) if (v) m.set(v,(m.get(v)||0)+1);
    return m;
  };
  const phoneCounts = count(s.users.map(u=>normalizePhone(u.phoneNumber)));
  const emailCounts = count(s.users.map(u=>normalizeEmail(u.email)));
  const allowedSms = new Map(permissions.map(p=>[p.userId,p]));
  const reasons: Record<string,number> = {};
  const recipients: Recipient[] = [];
  const skip = (reason:string) => { reasons[reason]=(reasons[reason]||0)+1; };
  for(const u of s.users.filter(u=>u.role==="user"&&u.userType==="homeowner").sort((a,b)=>a.id-b.id)){
    const email=normalizeEmail(u.email), phone=normalizePhone(u.phoneNumber);
    if(s.excludedIds.has(u.id)||(email&&s.excludedEmails.has(email))||(phone&&s.excludedPhones.has(phone))){skip("completed_or_active_work");continue;}
    // Shared contact details are ambiguous; do not select either account.
    if((email&&(emailCounts.get(email)||0)>1)||(phone&&(phoneCounts.get(phone)||0)>1)){skip("ambiguous_shared_contact");continue;}
    const permission=allowedSms.get(u.id);
    if(phone&&permission&&normalizePhone(permission.phone)===phone&&yes(u.smsConsent)&&u.smsConsentAt&&!u.smsOptedOutAt&&!s.suppressed.has(phone)){
      recipients.push({id:u.id,channel:"sms",destination:phone});continue;
    }
    if(email&&yes(u.emailVerified)&&yes(u.marketingOptIn)&&u.marketingOptInAt&&s.emailContacts.has(email)){
      recipients.push({id:u.id,channel:"email",destination:email});continue;
    }
    skip("no_verified_marketing_channel");
  }
  return {recipients,reasons};
}

function parsePermissions(raw:string):Permission[]{
  const value:unknown=JSON.parse(raw||"[]");
  if(!Array.isArray(value))throw Error("SMS permission records must be a JSON array");
  const seen=new Set<number>();
  for(const p of value){
    if(!p||!Number.isSafeInteger(p.userId)||p.userId<1||typeof p.phone!=="string"||normalizePhone(p.phone)!==p.phone||typeof p.evidence!=="string"||p.evidence.trim().length<8||seen.has(p.userId)) throw Error("Invalid or duplicate SMS permission record");
    seen.add(p.userId);
  }
  return value;
}
function emailContent(address:string, sender:string){
  return '<div style="font-family:Arial,sans-serif;line-height:1.6"><p>Hi there,</p><p>We have improved SaskHandy to make it easier to request help, receive quotes and connect with local handymen in Saskatoon.</p><p>Have repairs, installations or furniture assembly on your to-do list?</p><p><a href="'+html(link("email"))+'">Post a job today</a></p><p>The SaskHandy Team</p><hr><p style="font-size:12px">SaskHandy · '+html(address)+' · '+html(sender)+'<br><a href="{{ unsubscribe }}">Unsubscribe</a></p></div>';
}
function smsContent(address:string,sender:string){
  return "SaskHandy has improved! Need help with repairs, installations or furniture assembly in Saskatoon? Post your next job: "+link("sms")+"\nSaskHandy, "+address+", "+sender+". Reply STOP to opt out.";
}
function planHash(recipients:Recipient[],address:string,sender:string,permissions:Permission[]){
  return sha(JSON.stringify({run:RUN,recipients:recipients.map(r=>[r.id,r.channel,sha(r.destination)]),subject:SUBJECT,email:emailContent(address,sender),sms:smsContent(address,sender),permissions:permissions.map(p=>[p.userId,sha(p.phone),sha(p.evidence)])}));
}
function selfTest(){
  const user=(id:number,patch:Partial<User>={}):User=>({id,role:"user",userType:"homeowner",email:"example"+id+"@example.test",emailVerified:1,phoneNumber:"+13065550"+String(id).padStart(3,"0"),marketingOptIn:1,marketingOptInAt:"recorded",smsConsent:1,smsConsentAt:"recorded",smsOptedOutAt:null,...patch});
  const users=[user(1),user(2),user(3),user(4),user(5,{smsOptedOutAt:"stopped"}),user(6,{marketingOptIn:0}),user(7,{userType:"handyman"}),user(8,{emailVerified:0}),user(9,{phoneNumber:"+13065550999"}),user(10,{phoneNumber:"3065550999"}),user(11),user(12),user(13,{marketingOptInAt:null})];
  const s:Snapshot={users,excludedIds:new Set([3]),excludedEmails:new Set([users[3].email!]),excludedPhones:new Set([users[10].phoneNumber!]),suppressed:new Set([users[11].phoneNumber!]),emailContacts:new Set(users.map(u=>u.email!))};
  const permission=(u:User)=>({userId:u.id,phone:u.phoneNumber!,evidence:"test only consent record"});
  const p=[permission(users[1]),permission(users[4]),permission(users[11])];
  const result=buildPlan(s,p);
  assert.deepEqual(result.recipients.map(r=>[r.id,r.channel]),[[1,"email"],[2,"sms"],[5,"email"],[12,"email"]]);
  assert.equal(buildPlan(s,[]).recipients.find(r=>r.id===2)?.channel,"email");
  assert.throws(()=>parsePermissions(JSON.stringify([p[0],p[0]])));
  assert.notEqual(planHash(result.recipients,"a","b",p),planHash(result.recipients,"c","b",p));
  assert.notEqual(planHash(result.recipients,"a","b",p),planHash(result.recipients.slice(1),"a","b",p));
  assert.ok(emailContent("a","b").includes('href="{{ unsubscribe }}"'));
  assert.ok(smsContent("a","b").endsWith("Reply STOP to opt out."));
  console.log("PASS: consent, fallback, exclusions, shared contacts, suppressions, plan fingerprint, unsubscribe copy");
}

const env=process.env;
async function brevo(path:string,method="GET",body?:unknown){
  const res=await fetch("https://api.brevo.com/v3"+path,{method,headers:{"api-key":env.BREVO_API_KEY!,"Content-Type":"application/json",Accept:"application/json"},...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(20000)});
  // Never echo response bodies, which can contain private contact details.
  if(!res.ok)throw Error("Brevo "+method+" request failed (HTTP "+res.status+")");
  if(res.status===204)return {};
  const content=await res.text();
  return content?JSON.parse(content):{};
}
async function main(){
  const args=process.argv.slice(2);
  if(args.length===1&&args[0]==="--self-test"){selfTest();return;}
  const send=args.includes("--send");
  const approve=args.find(a=>a.startsWith("--approve-plan="))?.split("=")[1];
  if(args.some(a=>!["--dry-run","--send"].includes(a)&&!/^--approve-plan=[a-f0-9]{64}$/.test(a))||(send&&args.includes("--dry-run"))||(!send&&approve)||args.filter(a=>a==="--send").length>1) throw Error("Use --dry-run or --send --approve-plan=<64-character hash>");
  if(send&&(env.REACTIVATION_ENABLE_SEND!=="1"||!approve))throw Error("Live sending requires explicit enable flag and dry-run approval hash");
  const address=(env.REACTIVATION_MAILING_ADDRESS||"").trim();
  const sender=normalizeEmail(env.REACTIVATION_FROM_EMAIL);
  if(send&&(!address||!sender))throw Error("Verified sending email and business mailing address are required");
  const permissions=parsePermissions(env.REACTIVATION_SMS_PERMISSIONS||"[]");
  const listId=Number(env.BREVO_HOMEOWNERS_LIST_ID);
  if(!env.DATABASE_URL||!env.BREVO_API_KEY||!Number.isSafeInteger(listId)||listId<=0)throw Error("DATABASE_URL, BREVO_API_KEY and BREVO_HOMEOWNERS_LIST_ID are required");
  // Dynamic import keeps --self-test isolated from database and provider configuration.
  const {createConnection}=await import("mysql2/promise");
  type Row = import("mysql2").RowDataPacket;
  const list=await brevo("/contacts/lists/"+listId);
  if(!Number.isSafeInteger(list.folderId)||list.folderId<=0)throw Error("Homeowners Brevo list could not be verified");
  const db=await createConnection(env.DATABASE_URL);
  const rows=async<T>(sql:string,params:any[]=[]):Promise<T[]> => (await db.execute<Row[]>(sql,params))[0] as unknown as T[];
  const event=async(key:string,status:string)=>{await db.execute("UPDATE communication_events SET status=? WHERE eventKey=?",[status,key]);};
  const userKey=(id:number)=>PREFIX+"user:"+id;
  const claim=async(key:string)=>{await db.execute("INSERT INTO communication_events (eventKey,status) VALUES (?, 'claimed')",[key]);};
  async function emailContacts(targetListId=listId, includeBlocked=false){
    const eligible=new Set<string>();
    for(let offset=0;offset<10000;offset+=100){
      const result=await brevo("/contacts/lists/"+targetListId+"/contacts?limit=100&offset="+offset);
      if(!Array.isArray(result.contacts))throw Error("Unexpected Brevo list response");
      for(const c of result.contacts as Contact[])if((includeBlocked||c.emailBlacklisted===false)&&normalizeEmail(c.email))eligible.add(normalizeEmail(c.email));
      if(result.contacts.length<100)return eligible;
    }
    throw Error("Brevo contact list exceeds safety limit");
  }
  async function snapshot(contacts:Set<string>):Promise<Snapshot>{
    const users=await rows<User>("SELECT id,role,userType,email,emailVerified,phoneNumber,marketingOptIn,marketingOptInAt,smsConsent,smsConsentAt,smsOptedOutAt FROM users");
    const blockedJobs=await rows<{homeownerId:number}>("SELECT homeownerId FROM jobs WHERE status <> 'cancelled' UNION SELECT homeownerId FROM external_job_completions");
    const related=await rows<{homeownerEmail:string|null;homeownerPhone:string|null}>("SELECT homeownerEmail,homeownerPhone FROM referral_jobs WHERE status NOT IN ('declined','cancelled') UNION SELECT homeownerEmail,homeownerPhone FROM quotes WHERE status NOT IN ('declined','expired','cancelled','payment_failed')");
    const suppressed=await rows<{phone:string}>("SELECT phone FROM sms_suppressions");
    return {users,excludedIds:new Set(blockedJobs.map(r=>r.homeownerId)),excludedEmails:new Set(related.map(r=>normalizeEmail(r.homeownerEmail)).filter(Boolean)),excludedPhones:new Set(related.map(r=>normalizePhone(r.homeownerPhone)).filter(Boolean)),suppressed:new Set(suppressed.map(r=>normalizePhone(r.phone))),emailContacts:contacts};
  }
  async function sendSms(r:Recipient){
    // Existing SMS consent is re-read; separate promotional permission is checked in buildPlan.
    const message=smsContent(address,sender);
    const id=randomUUID();
    await db.execute("INSERT INTO sms_messages (id,direction,phone,userId,label,body,status) VALUES (?, 'outbound', ?, ?, ?, ?, 'submitting')",[id,r.destination,r.id,RUN,message]);
    const base=env.SASKHANDY_SMS_WEBHOOK_BASE!.replace(/\/$/,"");
    const response=await fetch("https://api.twilio.com/2010-04-01/Accounts/"+env.TWILIO_ACCOUNT_SID+"/Messages.json",{
      method:"POST",headers:{Authorization:"Basic "+Buffer.from(env.TWILIO_ACCOUNT_SID+":"+env.TWILIO_AUTH_TOKEN).toString("base64"),"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({To:r.destination,From:env.TWILIO_FROM_NUMBER!,Body:message,StatusCallback:base+"/api/webhooks/twilio/status?id="+id}),signal:AbortSignal.timeout(12000)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok){
      await db.execute("UPDATE sms_messages SET status='failed',errorCode=? WHERE id=? AND status='submitting'",[String(result.code||response.status).slice(0,20),id]);
      if(result.code===21610){
        await db.execute("INSERT IGNORE INTO sms_suppressions (phone) VALUES (?)",[r.destination]);
        await db.execute("UPDATE users SET smsConsent=FALSE,smsOptedOutAt=NOW() WHERE id=?",[r.id]);
      }
      throw Error("SMS provider rejected message");
    }
    if(typeof result.sid!=="string"||!/^SM[a-f0-9]{32}$/i.test(result.sid))throw Error("Uncertain SMS provider response; no retry");
    // Do not overwrite delivery status if a webhook arrived before the response.
    await db.execute("UPDATE sms_messages SET providerSid=COALESCE(providerSid,?),status=IF(status='submitting',?,status) WHERE id=?",[result.sid,String(result.status||"accepted").slice(0,24),id]);
    if(["failed","undelivered","canceled"].includes(result.status))throw Error("SMS provider reported failure");
  }
  try{
    const contacts=await emailContacts();
    const {recipients,reasons}=buildPlan(await snapshot(contacts),permissions);
    const prior=await rows<{eventKey:string;status:string}>("SELECT eventKey,status FROM communication_events WHERE eventKey LIKE ?",[PREFIX+"%"]);
    const digest=planHash(recipients,address,sender,permissions);
    const sms=recipients.filter(r=>r.channel==="sms"), email=recipients.filter(r=>r.channel==="email");
    const report={campaign:RUN,mode:send?"send":"dry-run",sms:sms.length,email:email.length,excluded:reasons,existingCampaignRecords:prior.length,readyForApproval:!!address&&!!sender&&prior.length===0&&recipients.length>0&&recipients.length<=MAX,approvalHash:digest};
    console.log(JSON.stringify(report,null,2));
    if(!send)return;
    if(prior.length)throw Error("Campaign has already been claimed; inspect provider and durable records. Never rerun automatically.");
    if(!recipients.length||recipients.length>MAX||approve!==digest)throw Error("Empty, oversized, or changed plan. Re-run dry run and approve the exact new hash");
    const hour=Number(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Regina",hour:"numeric",hourCycle:"h23"}).format(new Date()));
    if(hour<9||hour>=19)throw Error("Live campaign permitted only 9am–7pm Saskatchewan time");
    if(sms.length&&(!env.TWILIO_ACCOUNT_SID||!env.TWILIO_AUTH_TOKEN||!env.TWILIO_FROM_NUMBER||env.SASKHANDY_SMS_UPGRADE!=="1"||env.SASKHANDY_SMS_WEBHOOK_BASE!=="https://saskhandy.com"))throw Error("SMS provider or verified webhook is not configured");
    // Reserve the entire campaign and each user atomically before contacting providers.
    await db.beginTransaction();
    try{await claim(PREFIX+"run");for(const r of recipients)await claim(userKey(r.id));await db.commit();}catch{await db.rollback();throw Error("Campaign already claimed or ledger unavailable; no messages sent");}
    let acceptedSms=0,submittedEmail=0,failed=0,skipped=0;
    const stillEligible=async(r:Recipient,currentContacts:Set<string>)=>buildPlan(await snapshot(currentContacts),permissions).recipients.some(c=>c.id===r.id&&c.channel===r.channel&&c.destination===r.destination);
    try{
      for(const r of sms){
        if(!await stillEligible(r,contacts)){await event(userKey(r.id),"skipped");skipped++;continue;}
        try{await sendSms(r);await event(userKey(r.id),"done");acceptedSms++;}catch{await event(userKey(r.id),"failed");failed++;}
        // Never convert an uncertain / failed SMS attempt into an email.
        await new Promise(resolve=>setTimeout(resolve,350));
      }
      if(email.length){
        const currentContacts=await emailContacts();
        const current=buildPlan(await snapshot(currentContacts),permissions).recipients;
        const eligible=email.filter(r=>current.some(c=>c.id===r.id&&c.channel==="email"&&c.destination===r.destination));
        for(const r of email.filter(r=>!eligible.includes(r))){await event(userKey(r.id),"skipped");skipped++;}
        if(eligible.length){
          try{
            const newList=await brevo("/contacts/lists","POST",{folderId:list.folderId,name:"SaskHandy "+RUN});
            if(!Number.isSafeInteger(newList.id)||newList.id<=0)throw Error("Brevo list creation uncertain");
            console.log("Brevo campaign recipient list ID:",newList.id);
            await brevo("/contacts/lists/"+newList.id+"/contacts/add","POST",{emails:eligible.map(r=>r.destination)});
            const actual=await emailContacts(newList.id,true);
            if(actual.size!==eligible.length||eligible.some(r=>!actual.has(r.destination)))throw Error("Brevo exact list population could not be verified");
            const campaign=await brevo("/emailCampaigns","POST",{name:"SaskHandy "+RUN,subject:SUBJECT,sender:{name:"SaskHandy",email:sender},htmlContent:emailContent(address,sender),recipients:{listIds:[newList.id]}});
            if(!Number.isSafeInteger(campaign.id)||campaign.id<=0)throw Error("Brevo campaign creation uncertain");
            await claim(PREFIX+"brevo:"+campaign.id);
            console.log("Brevo campaign ID:",campaign.id);
            await brevo("/emailCampaigns/"+campaign.id+"/sendNow","POST");
            await event(PREFIX+"brevo:"+campaign.id,"done");
            for(const r of eligible)await event(userKey(r.id),"done");
            submittedEmail=eligible.length;
          }catch{
            for(const r of eligible)await event(userKey(r.id),"failed");
            failed+=eligible.length;
            console.error("Email submission failed or is uncertain. Inspect Brevo before any action; no retry.");
          }
        }
      }
      await event(PREFIX+"run",failed?"failed":"done");
      console.log(JSON.stringify({acceptedSms,submittedEmail,failed,skipped},null,2));
      if(failed)process.exitCode=1;
    }catch{
      await event(PREFIX+"run","failed");
      throw Error("Campaign interrupted; inspect durable records/providers. No retry.");
    }
  }finally{await db.end();}
}
main().catch((e:unknown)=>{
  // Avoid leaking contact data, connection URLs, credentials or provider response bodies.
  const message=e instanceof Error?e.message:"unknown";
  const safe=/^(Use --dry-run|Live sending requires|Verified sending email|Invalid or duplicate SMS|SMS permission records|DATABASE_URL,|Homeowners Brevo list|Unexpected Brevo list|Brevo contact list|Brevo (GET|POST) request failed|Campaign has already|Empty, oversized|Live campaign permitted|SMS provider or verified|Campaign already claimed|Campaign interrupted)/.test(message);
  console.error(safe?message:"Script stopped safely. Check configuration/provider availability; no automatic retry.");
  process.exitCode=1;
});
