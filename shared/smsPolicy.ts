export function normalizePhoneNumber(value?:string|null){
 if(!value)return null;
 const trimmed=value.trim(), digits=trimmed.replace(/\D/g,"");
 if(trimmed.startsWith("+")&&digits.length>=10&&digits.length<=15)return "+"+digits;
 if(digits.length===10)return "+1"+digits;
 if(digits.length===11&&digits.startsWith("1"))return "+"+digits;
 return null;
}
export function isStopMessage(body:string,optOutType?:string){
 return optOutType?.toUpperCase()==="STOP"||/^(STOP|STOPALL|UNSUBSCRIBE|CANCEL|END|QUIT|REVOKE|OPTOUT)$/i.test(body.trim());
}
export function smsQuietHours(now=new Date()){
 const hour=Number(new Intl.DateTimeFormat("en-CA",{timeZone:"America/Regina",hour:"numeric",hourCycle:"h23"}).format(now));
 return hour>=23||hour<6;
}
export const terminalSmsStatuses=["delivered","undelivered","failed","canceled"] as const;
export function shouldUpdateSmsStatus(current:string,next:string){
 if(current===next)return true;
 if((terminalSmsStatuses as readonly string[]).includes(current))return false;
 const stages:Record<string,number>={submitting:0,accepted:1,scheduled:1,queued:2,sending:3,sent:4,delivered:5,undelivered:5,failed:5,canceled:5};
 return next in stages && (stages[next]??-1)>=(stages[current]??0);
}
