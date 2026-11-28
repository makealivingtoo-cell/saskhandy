// Only positive, safe integer IDs can be used in job URLs.
export function parseJobRouteId(value:unknown):number {
 if(typeof value!=="string"&&typeof value!=="number")return 0;
 const text=String(value);if(!/^[1-9]\d*$/.test(text))return 0;
 const id=Number(text);return Number.isSafeInteger(id)?id:0;
}
export function professionalJobHref(value:unknown):string {
 const id=parseJobRouteId(value);return id?"/handyman/jobs/"+id:"/handyman/browse";
}
