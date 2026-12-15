export function marketplaceCommissionCents(amount:string){
 const match=/^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(amount);
 if(!match)throw Error("Invalid job amount");
 const gross=Number(match[1])*100+Number((match[2]??"").padEnd(2,"0"));
 const fee=Math.floor((gross+2)/5);
 if(!Number.isSafeInteger(gross)||fee<50||gross>99999999)throw Error("Commission is outside supported payment limits");
 return fee;
}
export type CommissionStatus="pending"|"disputed"|"paid"|"waived"|"cancelled";
export function commissionHoldsAccess(row:{status:CommissionStatus;restrictUntilPaid:boolean}){
 return row.status==="pending"&&row.restrictUntilPaid;
}
export function commissionPaymentMatches(session:{id:string;status:string|null;payment_status:string;amount_total:number|null;currency:string|null;metadata?:Record<string,string>|null;payment_intent?:string|{id:string;status:string;amount_received:number;currency:string}|null},expected:{jobId:number;handymanId:number;amountCents:number;checkoutId:string|null;attempt:number}){
 const pi=session.payment_intent;
 return !!expected.checkoutId&&session.id===expected.checkoutId&&session.status==="complete"&&session.payment_status==="paid"&&session.amount_total===expected.amountCents&&session.currency==="cad"&&session.metadata?.kind==="saskhandy_commission"&&session.metadata?.commissionJobId===String(expected.jobId)&&session.metadata?.handymanId===String(expected.handymanId)&&session.metadata?.attempt===String(expected.attempt)&&!!pi&&typeof pi!=="string"&&pi.status==="succeeded"&&pi.amount_received===expected.amountCents&&pi.currency==="cad";
}
