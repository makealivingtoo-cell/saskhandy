import {normalizePhoneNumber,smsQuietHours} from "../shared/smsPolicy";
import {smsUpgradeEnabled,smsWebhookBase,isSmsSuppressed,beginSms,updateSmsStatus,suppressSms,claimChatSms} from "./smsLedger";
export {normalizePhoneNumber} from "../shared/smsPolicy";
const APP_URL =
  process.env.APP_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  "https://saskhandy.com";

const TWILIO_ACCOUNT_SID = process.env.TWILIO_ACCOUNT_SID ?? "";
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN ?? "";
const TWILIO_FROM_NUMBER = process.env.TWILIO_FROM_NUMBER ?? "";

type SmsUser = {
  id?: number | null;
  phoneNumber?: string | null;
  smsConsent?: boolean | null;
  smsOptedOutAt?: Date | string | null;
};

function getAppUrl(path: string) {
  const baseUrl = APP_URL.replace(/\/$/, "");
  return `${baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
}

function canSendSms(user?: SmsUser | null) {
  return Boolean(
    user?.phoneNumber &&
      user.smsConsent === true &&
      !user.smsOptedOutAt &&
      normalizePhoneNumber(user.phoneNumber)
  );
}

async function sendSms(params: {
  to: string;
  body: string;
  label: string;
  userId?: number | null;
  adminId?: number | null;
}) {
  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || !TWILIO_FROM_NUMBER) {
    console.warn(`[SMS] ${params.label} skipped: Twilio environment variables are not configured.`);
    return false;
  }

  const normalizedTo = normalizePhoneNumber(params.to);
  if (!normalizedTo) {
    console.warn(`[SMS] ${params.label} skipped: invalid phone number.`);
    return false;
  }
  const tracked=smsUpgradeEnabled();
  if(tracked&&await isSmsSuppressed(normalizedTo))return false;
  const base=smsWebhookBase();
  if(tracked&&!base.startsWith("https://"))throw Error("SMS webhook base not configured");
  const id=tracked?await beginSms(normalizedTo,params.label,params.body,params.userId,params.adminId):null;
  let response:Response;
  try{response = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
    {
      method: "POST",
      signal: AbortSignal.timeout(12000),
      headers: {
        Authorization: `Basic ${Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString(
          "base64"
        )}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: normalizedTo,
        From: TWILIO_FROM_NUMBER,
        Body: params.body,
        ...(id?{StatusCallback:base+"/api/webhooks/twilio/status?id="+id}:{}),
      }),
    }
  );}catch(e){if(id)await updateSmsStatus(id,null,"submitting","unknown");throw Error("SMS submission uncertain; check provider logs before retrying");}
  const result=await response.json().catch(()=>null) as {sid?:string;status?:string;code?:number}|null;
  if(!response.ok){
    if(id)await updateSmsStatus(id,null,"failed",String(result?.code||response.status));
    if(tracked&&result?.code===21610)await suppressSms(normalizedTo);
    throw Error("Twilio rejected SMS ("+String(result?.code||response.status)+")");
  }
  if(!result?.sid){if(id)await updateSmsStatus(id,null,"submitting","unknown");throw Error("SMS provider response uncertain");}
  if(id)await updateSmsStatus(id,result.sid,result.status||"accepted");
  console.log("[SMS] Accepted "+params.label);
  return !["failed","undelivered","canceled"].includes(result.status||"");
}

export async function sendTransactionalSms(params: {
  label: string;
  user?: SmsUser | null;
  body: string;
  adminId?: number | null;
  interactive?: boolean;
}) {
  if (!canSendSms(params.user)) return false;
  if(smsUpgradeEnabled()&&!params.interactive&&smsQuietHours())return false;
  if(smsUpgradeEnabled()&&params.label==="new message SMS"&&!(await claimChatSms(normalizePhoneNumber(params.user!.phoneNumber)!)))return false;
  return sendSms({
    to: params.user!.phoneNumber!,
    body: params.body,
    label: params.label,
    userId:params.user?.id,
    adminId:params.adminId,
  });
}

export async function sendNewBidSms(params: {
  user?: SmsUser | null;
  jobTitle: string;
  jobId: number;
}) {
  await sendTransactionalSms({
    label: "new bid SMS",
    user: params.user,
    body: `SaskHandy: You have a new quote for "${params.jobTitle}". Review it here: ${getAppUrl(
      `/jobs/${params.jobId}`
    )}`,
  });
}

export async function sendPaymentNeededSms(params: {
  user?: SmsUser | null;
  jobTitle: string;
  jobId: number;
}) {
  await sendTransactionalSms({
    label: "payment needed SMS",
    user: params.user,
    body: `SaskHandy: Your accepted bid for "${params.jobTitle}" is waiting for secure payment. Pay here: ${getAppUrl(
      `/jobs/${params.jobId}`
    )}`,
  });
}

export async function sendPaymentReceivedSms(params: {
  user?: SmsUser | null;
  jobTitle: string;
  jobId: number;
}) {
  await sendTransactionalSms({
    label: "payment received SMS",
    user: params.user,
    body: `SaskHandy: Payment was received for "${params.jobTitle}". Please message the homeowner now to confirm arrival time: ${getAppUrl(
      `/handyman/dashboard`
    )}`,
  });
}

export async function sendNewMessageSms(params: {
  user?: SmsUser | null;
  jobTitle: string;
}) {
  await sendTransactionalSms({
    label: "new message SMS",
    user: params.user,
    body: `SaskHandy: You have a new message about "${params.jobTitle}". Reply in SaskHandy: ${getAppUrl(
      "/messages"
    )}`,
  });
}