import express,{type Express,type Request} from "express";
import {normalizePhoneNumber} from "../shared/smsPolicy";
import {smsUpgradeEnabled,smsWebhookBase,validateTwilioSignature,receiveSms,receiveSmsStatus} from "./smsLedger";
function valid(req:Request){
 const base=smsWebhookBase();
 return smsUpgradeEnabled()&&base.startsWith("https://")&&req.is("application/x-www-form-urlencoded")&&req.body&&req.body.AccountSid===process.env.TWILIO_ACCOUNT_SID&&validateTwilioSignature(base+req.originalUrl,req.body,req.get("X-Twilio-Signature")||"",process.env.TWILIO_AUTH_TOKEN||"");
}
export function installSmsWebhooks(app:Express){
 const parse=express.urlencoded({extended:false,limit:"32kb",parameterLimit:100});
 app.post("/api/webhooks/twilio/inbound",parse,async(req,res)=>{
  if(!valid(req)||!process.env.TWILIO_FROM_NUMBER||normalizePhoneNumber(req.body.To)!==normalizePhoneNumber(process.env.TWILIO_FROM_NUMBER))return res.sendStatus(403);
  try{await receiveSms(req.body);return res.type("text/xml").send("<?xml version=\"1.0\" encoding=\"UTF-8\"?><Response></Response>");}
  catch{console.error("[SMS] Inbound processing failed");return res.sendStatus(500);}
 });
 app.post("/api/webhooks/twilio/status",parse,async(req,res)=>{
  if(!valid(req)||typeof req.query.id!=="string")return res.sendStatus(403);
  try{await receiveSmsStatus(req.query.id,req.body);return res.sendStatus(204);}
  catch{console.error("[SMS] Status processing failed");return res.sendStatus(500);}
 });
}
