export type GrowthRole = "homeowner" | "handyman" | "unknown";
export type GrowthEvent = "job_request_start" | "job_request_submitted" | "sign_up" |
  "registration_view" | "registration_start" | "registration_submit" | "registration_error" |
  "verification_page_view" | "verification_attempt" | "email_verified" | "verification_error" |
  "verification_email_sent" | "verification_email_failed" | "verification_resend" |
  "login_success" | "login_error" | "job_form_start" | "job_form_step" |
  "job_form_error" | "job_submit_attempt" | "quote_sent" | "quote_received_view" |
  "quote_accepted" | "payment_started" | "payment_submitted" | "payment_confirmed_view" |
  "job_completed" | "booking_reserved" | "repeat_request_submitted" | "private_request_submitted" | "maintenance_request_submitted";
export type FunnelReason = "name" | "email" | "phone" | "password" | "password_mismatch" |
  "skills" | "agreements" | "required_field" | "title" | "description" | "category" |
  "location" | "budget" | "dates" | "idea" | "ai_failed" | "upload_or_submit_failed" |
  "request_failed" | "invalid_or_expired" | "email_not_sent";
type FunnelDetails = { step?: "idea" | "details" | "review"; reason?: FunnelReason };

const campaignKeys=["utm_source","utm_medium","utm_campaign","utm_id","utm_content","utm_term","utm_source_platform","gclid","dclid","gbraid","wbraid","fbclid","msclkid"];
export function isProductionAnalyticsHost(host: string) {
  return host === "saskhandy.com" || host === "www.saskhandy.com";
}
export function analyticsPageContext(url:string,referrer=""){
 const parsed=new URL(url);
 const path=parsed.pathname.replace(/^\/(quote|jobs|profile|support)\/[^/]+/, "/$1/:id").replace(/^\/handyman\/jobs\/[^/]+/, "/handyman/jobs/:id");
 const safe=new URL(parsed.origin+path);
 if(!/^\/(quote|jobs|profile|support|admin|handyman|dashboard|my-home|messages|sign-in|sign-up|verify-email|reset-password|forgot-password|onboarding|role-select|post-job|book)(?:\/|$)/.test(parsed.pathname)){
  for(const key of campaignKeys){const value=parsed.searchParams.get(key);if(value&&value.length<=200&&!/[@\r\n]/.test(value))safe.searchParams.set(key,value);}
 }
 let source="";try{if(referrer)source=new URL(referrer).origin;}catch{}
 return {page_path:path,page_location:safe.href,page_referrer:source,page_title:"SaskHandy "+path};
}
const steps = new Set(["idea","details","review"]);
const reasons = new Set(["name","email","phone","password","password_mismatch","skills","agreements","required_field","title","description","category","location","budget","dates","idea","ai_failed","upload_or_submit_failed","request_failed","invalid_or_expired","email_not_sent"]);
export function trackGrowth(event:GrowthEvent,role:GrowthRole,details:FunnelDetails={}){
 try{
  if (/^\/admin(?:\/|$)/.test(window.location.pathname)) return;
  const gtag=(window as unknown as {gtag?:(...args:unknown[])=>void}).gtag;
  if(typeof gtag!=="function")return;
  const safeDetails = {
    ...(details.step && steps.has(details.step) ? {funnel_step:details.step}:{}),
    ...(details.reason && reasons.has(details.reason) ? {error_category:details.reason}:{}),
  };
  gtag("event",event,{...analyticsPageContext(window.location.href,document.referrer),user_role:role,...safeDetails,...(event==="sign_up"?{method:"email"}:{})});
 }catch{/* Analytics must not block the user. */}
}
// Deduplicate a milestone in this browser only; the local key is never sent to GA.
export function trackObservedMilestone(event:"quote_received_view"|"payment_confirmed_view",jobId:number){
 try{
  const key="saskhandy:analytics:observed:"+event+":"+jobId;
  if(localStorage.getItem(key))return;
  localStorage.setItem(key,"1");
  trackGrowth(event,"homeowner");
 }catch{/* No persistent storage: skip rather than inflate conversion counts. */}
}
