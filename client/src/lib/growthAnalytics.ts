type GrowthEvent="job_request_start"|"job_request_submitted"|"sign_up";
const campaignKeys=["utm_source","utm_medium","utm_campaign","utm_id","utm_content","utm_term","utm_source_platform","gclid","dclid","gbraid","wbraid","fbclid","msclkid"];
export function analyticsPageContext(url:string,referrer=""){
 const parsed=new URL(url);
 const path=parsed.pathname.replace(/^\/(quote|jobs|profile|support)\/[^/]+/,"/$1/:id").replace(/^\/handyman\/jobs\/[^/]+/,"/handyman/jobs/:id");
 const safe=new URL(parsed.origin+path);
 // Keep acquisition attribution on public landing URLs. Never send application
 // query strings (verification email, auth tokens or quote identifiers).
 if(!/^\/(quote|jobs|profile|support|admin|handyman\/|dashboard|my-home|messages|sign-in|sign-up|verify-email|reset-password|forgot-password|onboarding|role-select|post-job|book)(?:\/|$)/.test(parsed.pathname)){
  for(const key of campaignKeys){const value=parsed.searchParams.get(key);if(value&&value.length<=200&&!/[@\r\n]/.test(value))safe.searchParams.set(key,value);}
 }
 let source="";try{if(referrer)source=new URL(referrer).origin;}catch{}
 return {page_path:path,page_location:safe.href,page_referrer:source};
}
export function trackGrowth(event:GrowthEvent,role:"homeowner"|"handyman"){
 try{const gtag=(window as unknown as {gtag?:(...args:unknown[])=>void}).gtag;if(typeof gtag==="function")gtag("event",event,{...analyticsPageContext(window.location.href,document.referrer),user_role:role,...(event==="sign_up"?{method:"email"}:{})});}catch{/* Analytics must not block the user. */}
}
