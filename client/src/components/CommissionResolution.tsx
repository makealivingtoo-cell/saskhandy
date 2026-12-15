import {useState} from "react";
import {trpc} from "@/lib/trpc";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {toast} from "sonner";
const money=(n:number)=>"$"+(n/100).toFixed(2)+" CAD";
const field="w-full rounded-md border border-border bg-background px-2 py-2 text-sm";
export function AdminCommissionSummary({enabled}:{enabled:boolean}){
 const q=trpc.commission.summary.useQuery(undefined,{enabled,retry:false,refetchInterval:30000});
 if(!enabled)return null;
 if(q.error)return <p className="text-sm text-destructive">Commission summary unavailable.</p>;
 return <section className="rounded-lg border bg-white p-4 space-y-2"><h2 className="font-semibold">Commission resolution</h2><div className="grid grid-cols-2 sm:grid-cols-3 gap-3">{["pending","disputed","paid","waived","cancelled"].map(status=>{const r=q.data?.find(x=>x.status===status);return <div key={status} className="rounded border p-2"><p className="capitalize text-xs text-muted-foreground">{status}</p><p className="font-semibold">{q.isLoading?"…":money(r?.cents??0)}</p><p className="text-xs">{r?.count??0} jobs</p></div>})}</div><p className="text-xs text-muted-foreground">Separate from regular platform job payments. Paid includes manually verified settlements.</p></section>;
}
export function AdminCommissionResolution({userId}:{userId:number}){
 const q=trpc.commission.adminList.useQuery({userId},{retry:false});
 const [job,setJob]=useState(""),[reason,setReason]=useState(""),[days,setDays]=useState<0|7|14|30>(7),[hold,setHold]=useState(false),[verified,setVerified]=useState(false);
 const [resolveId,setResolveId]=useState<number|null>(null),[action,setAction]=useState<"waive"|"cancel"|"manual_paid"|"resume"|"remind">("remind"),[resolution,setResolution]=useState("");
 const create=trpc.commission.create.useMutation({onSuccess:()=>{toast.success("Commission requested");setJob("");setReason("");setVerified(false);setHold(false);void q.refetch();},onError:e=>toast.error(e.message)});
 const resolve=trpc.commission.adminResolve.useMutation({onSuccess:r=>{toast.success("Commission "+r.status);setResolveId(null);setResolution("");void q.refetch();},onError:e=>toast.error(e.message)});
 const refresh=trpc.commission.refresh.useMutation({onSuccess:r=>{toast.success(r.paid?"Payment verified":"No confirmed payment");void q.refetch();},onError:e=>toast.error(e.message)});
 if(q.isLoading)return <p>Loading commission records…</p>;
 if(q.error)return <p className="text-sm text-destructive">{q.error.message}</p>;
 const selected=q.data?.eligible.find(j=>String(j.jobId)===job);
 return <section className="border-t pt-3 space-y-3"><h3 className="font-semibold">Outstanding commission</h3>
 <p className="text-sm text-muted-foreground">Select a verified externally completed marketplace job. The original bid and platform rate determine the charge.</p>
 <label className="block text-sm">Job<select className={field} value={job} onChange={e=>{setJob(e.target.value);setVerified(false);}}><option value="">Select completed job</option>{q.data?.eligible.map(j=><option key={j.jobId} value={String(j.jobId)} disabled={j.amountCents===null}>#{j.jobId} {j.title} · ${j.amount}</option>)}</select></label>
 {selected&&selected.amountCents!==null&&<><p className="font-semibold">Commission: {money(selected.amountCents)} (20%)</p><Textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={2000} placeholder="Evidence and reason commission is outstanding"/>
 <label className="block text-sm">Deadline<select className={field} value={days} onChange={e=>setDays(Number(e.target.value) as 0|7|14|30)}><option value={0}>None</option><option value={7}>7 days</option><option value={14}>14 days</option><option value={30}>30 days</option></select></label>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={hold} onChange={e=>setHold(e.target.checked)}/> Restrict new work until resolved (other restrictions remain independent)</label>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={verified} onChange={e=>setVerified(e.target.checked)}/> I verified the job price, applicable terms and that the full commission remains unpaid.</label>
 <Button disabled={!verified||reason.trim().length<10||create.isPending} onClick={()=>create.mutate({userId,jobId:selected.jobId,reason,deadlineDays:days,restrictUntilPaid:hold,verified:true})}>Request {money(selected.amountCents)}</Button></>}
 {q.data?.requests.map(r=><div className="rounded border p-3 space-y-2" key={r.jobId}><p className="font-medium">Job #{r.jobId} · {money(r.amountCents)} · {r.status}</p><p className="text-sm whitespace-pre-wrap">{r.reason}</p><p className="text-xs">{r.deadline?"Due "+new Date(r.deadline).toLocaleDateString():"No deadline"}{r.restrictUntilPaid?" · Restriction requested":""}</p>
 {["pending","disputed"].includes(r.status)&&<div className="flex gap-2"><Button size="sm" variant="outline" disabled={refresh.isPending} onClick={()=>refresh.mutate({jobId:r.jobId})}>Verify payment</Button><Button size="sm" variant="outline" onClick={()=>{setResolveId(r.jobId);setAction(r.status==="disputed"?"resume":"remind");setResolution("");}}>Resolve / remind</Button></div>}
 {resolveId===r.jobId&&<div className="space-y-2"><select className={field} value={action} onChange={e=>setAction(e.target.value as typeof action)}>{r.status==="pending"?<option value="remind">In-app reminder</option>:<option value="resume">Resume after review</option>}<option value="waive">Waive</option><option value="cancel">Cancel incorrect request</option><option value="manual_paid">Record verified full external payment</option></select><Textarea value={resolution} onChange={e=>setResolution(e.target.value)} placeholder="Reason / payment evidence" maxLength={2000}/><Button disabled={resolution.trim().length<10||resolve.isPending} onClick={()=>{if(window.confirm("Confirm "+action+" for job #"+r.jobId+"?"))resolve.mutate({jobId:r.jobId,action,reason:resolution});}}>Confirm</Button></div>}
 </div>)}
 <details><summary className="text-sm font-medium">Commission history</summary>{q.data?.history.map((h,i)=><p className="text-xs border-b py-2 whitespace-pre-wrap" key={i}>#{h.jobId} · {h.action} · {new Date(h.createdAt).toLocaleString()} · {h.reason}</p>)}</details>
 </section>;
}
export function MyCommissionResolution({userId}:{userId:number}){
 const utils=trpc.useUtils(),q=trpc.commission.mine.useQuery({userId},{retry:false,refetchInterval:30000});
 const [disputeId,setDisputeId]=useState<number|null>(null),[reason,setReason]=useState("");
 const reload=()=>{void q.refetch();void utils.accountManagement.mine.invalidate({userId});};
 const checkout=trpc.commission.checkout.useMutation({onSuccess:r=>{if(r.url)window.location.assign(r.url);else reload();},onError:e=>toast.error(e.message)});
 const refresh=trpc.commission.refresh.useMutation({onSuccess:r=>{toast.success(r.paid?"Payment confirmed":"Payment not confirmed yet");reload();},onError:e=>toast.error(e.message)});
 const dispute=trpc.commission.dispute.useMutation({onSuccess:()=>{setDisputeId(null);setReason("");reload();},onError:e=>toast.error(e.message)});
 if(!q.data?.length)return null;
 return <section className="rounded-lg border p-4 space-y-3"><h2 className="font-semibold">Job commission</h2>{q.data.map(r=><div key={r.jobId} className="border-t pt-3 space-y-2"><p className="font-medium">Job #{r.jobId} · {money(r.amountCents)} · {r.status}</p><p className="text-sm">Original job: ${r.jobAmount} CAD · Commission {r.rate}%</p><p className="text-sm whitespace-pre-wrap">{r.reason}</p>{r.deadline&&<p className="text-sm">Due {new Date(r.deadline).toLocaleDateString()}</p>}
 {r.status==="pending"&&<div className="flex flex-wrap gap-2"><Button disabled={checkout.isPending} onClick={()=>checkout.mutate({jobId:r.jobId})}>Pay {money(r.amountCents)} securely</Button><Button variant="outline" disabled={refresh.isPending} onClick={()=>refresh.mutate({jobId:r.jobId})}>Check payment</Button><Button variant="outline" onClick={()=>{setDisputeId(r.jobId);setReason("");}}>Dispute charge</Button></div>}
 {disputeId===r.jobId&&<div className="space-y-2"><Textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={2000} placeholder="Explain the disagreement"/><Button disabled={reason.trim().length<10||dispute.isPending} onClick={()=>dispute.mutate({jobId:r.jobId,reason})}>Submit dispute</Button></div>}
 {r.status==="disputed"&&<p className="text-sm">Under review. Payment is paused; contact support if needed.</p>}</div>)}<a className="text-sm underline" href="/support">Contact support</a></section>;
}
