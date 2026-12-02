import {createHmac,randomUUID,timingSafeEqual} from "node:crypto";
import {and,desc,eq,gte,isNull,or,sql} from "drizzle-orm";
import {getDb} from "./db";
import {smsMessages,smsSuppressions,users,communicationEvents,smsCooldowns} from "../drizzle/schema";
import {normalizePhoneNumber,isStopMessage,shouldUpdateSmsStatus} from "../shared/smsPolicy";
export const smsUpgradeEnabled=()=>process.env.SASKHANDY_SMS_UPGRADE==="1";
export const smsWebhookBase=()=> (process.env.SASKHANDY_SMS_WEBHOOK_BASE||"").replace(/\/$/,"");
export function validateTwilioSignature(url:string,fields:Record<string,unknown>,signature:string,token:string){
 if(!signature||!token||Object.values(fields).some(v=>typeof v!=="string"))return false;
 const signed=url+Object.keys(fields).sort().map(k=>k+String(fields[k])).join("");
 const expected=createHmac("sha1",token).update(signed).digest();
 const supplied=Buffer.from(signature,"base64");
 return expected.length===supplied.length&&timingSafeEqual(expected,supplied);
}
function phoneMatches(phone:string){
 const digits=phone.replace(/\D/g,"");
 const local=digits.length===11&&digits.startsWith("1")?digits.slice(1):digits;
 return sql`REGEXP_REPLACE(${users.phoneNumber}, '[^0-9]', '') IN (${digits}, ${local})`;
}
export async function matchingSmsAccounts(phone:string){
 const db=await getDb();
 return db.select({id:users.id,name:users.name,smsConsent:users.smsConsent,smsOptedOutAt:users.smsOptedOutAt}).from(users).where(phoneMatches(phone)).limit(3);
}
export async function isSmsSuppressed(phone:string){
 const db=await getDb();const [row]=await db.select().from(smsSuppressions).where(eq(smsSuppressions.phone,phone)).limit(1);return !!row;
}
export async function suppressSms(phone:string){
 const db=await getDb();
 await db.transaction(async tx=>{
  await tx.insert(smsSuppressions).values({phone}).onDuplicateKeyUpdate({set:{phone}});
  await tx.update(users).set({smsConsent:false,smsOptedOutAt:new Date()}).where(phoneMatches(phone));
 });
}
export async function receiveSms(fields:Record<string,string>){
 const phone=normalizePhoneNumber(fields.From),sid=fields.MessageSid||fields.SmsSid;
 if(!phone||!/^SM[a-f0-9]{32}$/i.test(sid||""))throw Error("Invalid inbound SMS");
 const db=await getDb(),accounts=await matchingSmsAccounts(phone);
 const stopped=isStopMessage(fields.Body||"",fields.OptOutType);
 await db.transaction(async tx=>{
  // Do not clear a suppression automatically on START. Require fresh recorded consent.
  if(stopped){
   await tx.insert(smsSuppressions).values({phone}).onDuplicateKeyUpdate({set:{phone}});
   await tx.update(users).set({smsConsent:false,smsOptedOutAt:new Date()}).where(phoneMatches(phone));
  }
  await tx.insert(smsMessages).values({id:randomUUID(),providerSid:sid,direction:"inbound",phone,userId:accounts.length===1?accounts[0].id:null,label:stopped?"opt-out":"customer reply",body:(fields.Body||"").slice(0,4000),status:"received"}).onDuplicateKeyUpdate({set:{providerSid:sid}});
 });
}
export async function beginSms(phone:string,label:string,body:string,userId?:number|null,adminId?:number|null){
 const db=await getDb(),id=randomUUID();
 // Never persist reusable private Quick Quote tokens in the communication ledger.
 const safeBody=body.replace(/\/quote\/[^\s]+/g,"/quote/[private link]");
 await db.insert(smsMessages).values({id,direction:"outbound",phone,label,body:safeBody,userId,adminId,status:"submitting"});
 return id;
}
export async function updateSmsStatus(id:string,sid:string|null,status:string,errorCode?:string|null){
 const db=await getDb();
 await db.transaction(async tx=>{
  const [row]=await tx.select().from(smsMessages).where(eq(smsMessages.id,id)).for("update");
  if(!row||row.direction!=="outbound"||(row.providerSid&&sid&&row.providerSid!==sid)||!shouldUpdateSmsStatus(row.status,status))return;
  await tx.update(smsMessages).set({providerSid:sid||row.providerSid,status,errorCode:errorCode?.slice(0,20)||null}).where(eq(smsMessages.id,id));
 });
}
export async function receiveSmsStatus(id:string,fields:Record<string,string>){
 if(!/^[a-f0-9-]{36}$/i.test(id)||!/^SM[a-f0-9]{32}$/i.test(fields.MessageSid||""))throw Error("Invalid status callback");
 await updateSmsStatus(id,fields.MessageSid,fields.MessageStatus||fields.SmsStatus,fields.ErrorCode);
 if(fields.ErrorCode==="21610"){const phone=normalizePhoneNumber(fields.To);if(phone)await suppressSms(phone);}
}
export async function claimCommunication(key:string){
 const db=await getDb();
 try{await db.insert(communicationEvents).values({eventKey:key});return true;}catch(e:any){if(e?.code==="ER_DUP_ENTRY"||e?.cause?.code==="ER_DUP_ENTRY")return false;throw e;}
}
export async function claimChatSms(phone:string,now=new Date()){
 const db=await getDb();
 return db.transaction(async tx=>{
  await tx.insert(smsCooldowns).values({phone}).onDuplicateKeyUpdate({set:{phone}});
  const [row]=await tx.select().from(smsCooldowns).where(eq(smsCooldowns.phone,phone)).for("update");
  if(row?.lastAt&&row.lastAt.getTime()>now.getTime()-30*60000)return false;
  await tx.update(smsCooldowns).set({lastAt:now}).where(eq(smsCooldowns.phone,phone));
  return true;
 });
}
export async function finishCommunication(key:string,status:"done"|"skipped"|"failed"){
 const db=await getDb();await db.update(communicationEvents).set({status}).where(eq(communicationEvents.eventKey,key));
}

export async function releaseCommunication(key:string){
 const db=await getDb();await db.delete(communicationEvents).where(and(eq(communicationEvents.eventKey,key),eq(communicationEvents.status,"claimed")));
}
