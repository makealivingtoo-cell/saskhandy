type GrowthEvent="job_request_start"|"job_request_submitted"|"sign_up";
export function trackGrowth(event:GrowthEvent,role:"homeowner"|"handyman"){
 try{const gtag=(window as unknown as {gtag?:(...args:unknown[])=>void}).gtag;if(typeof gtag==="function")gtag("event",event,{user_role:role,...(event==="sign_up"?{method:"email"}:{})});}catch{/* Analytics must not block the user. */}
}
