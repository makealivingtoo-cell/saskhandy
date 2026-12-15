import {useState} from "react";
import {trpc} from "@/lib/trpc";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {Dialog,DialogContent,DialogTitle,DialogDescription,DialogTrigger} from "@/components/ui/dialog";
import {toast} from "sonner";
import {AdminCommissionResolution} from "./CommissionResolution";
type Action="status"|"message"|"warning"|"note";
type Status="active"|"restricted"|"locked"|"suspended";
type Duration="indefinite"|"24h"|"7d"|"30d";
const field="w-full rounded-md border border-border bg-background px-3 py-2 text-sm";
export function HandymanAccountManager({userId}:{userId:number}){
 const enabled=trpc.accountManagement.enabled.useQuery(undefined,{staleTime:60000,retry:false});
 const [open,setOpen]=useState(false),[action,setAction]=useState<Action>("status"),[status,setStatus]=useState<Status>("restricted"),[duration,setDuration]=useState<Duration>("indefinite"),[reason,setReason]=useState(""),[message,setMessage]=useState(""),[email,setEmail]=useState(false),[sms,setSms]=useState(false);
 const detail=trpc.accountManagement.detail.useQuery({userId},{enabled:open&&enabled.data===true,retry:false});
 const apply=trpc.accountManagement.saveAction.useMutation({
   onSuccess:async result=>{toast.success("Action saved. Email: "+result.emailResult+"; SMS: "+result.smsResult);setReason("");setMessage("");setEmail(false);setSms(false);await detail.refetch();},
   onError:error=>toast.error(error.message)
 });
 if(!enabled.data)return null;
 const canSubmit=reason.trim().length>=2&&message.trim().length>=3&&!apply.isPending&&!!detail.data;
 return <Dialog open={open} onOpenChange={setOpen}><DialogTrigger asChild><Button size="sm" variant="outline" className="mr-2">Manage</Button></DialogTrigger>
 <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
  <DialogTitle>Manage handyman account</DialogTitle><DialogDescription>Manage access, send notices or add private notes. Existing earnings and support access are retained.</DialogDescription>
  {detail.isLoading?<p>Loading account…</p>:detail.error?<p role="alert">{detail.error.message}</p>:detail.data?<div className="space-y-4">
   <div className="rounded-lg border p-3"><p className="font-semibold">{detail.data.person.name??"Unnamed handyman"}</p><p className="text-sm text-muted-foreground">{detail.data.person.email??"No email"}</p><p className="text-sm">Status: <strong className="capitalize">{detail.data.status}</strong></p>
   {detail.data.status!=="active"&&detail.data.state&&<p className="text-sm whitespace-pre-wrap">{detail.data.state.reason}: {detail.data.state.message}<br/>{detail.data.state.expiresAt?"Until "+new Date(detail.data.state.expiresAt).toLocaleString():"Until manually restored"}</p>}</div>
   <label className="block space-y-1 text-sm">Action<select className={field} value={action} onChange={e=>{setAction(e.target.value as Action);setEmail(false);setSms(false);}}><option value="status">Change account status</option><option value="message">Send direct notice</option><option value="warning">Issue formal warning</option><option value="note">Private admin note</option></select></label>
   {action==="status"&&<><label className="block space-y-1 text-sm">New status<select className={field} value={status} onChange={e=>setStatus(e.target.value as Status)}><option value="active">Active / unlock</option><option value="restricted">Restricted — no new work</option><option value="locked">Locked — limited account access</option><option value="suspended">Suspended — limited account access</option></select></label>
   {status!=="active"&&<label className="block space-y-1 text-sm">Duration<select className={field} value={duration} onChange={e=>setDuration(e.target.value as Duration)}><option value="indefinite">Until manually restored</option><option value="24h">24 hours</option><option value="7d">7 days</option><option value="30d">30 days</option></select></label>}</>}
   <label className="block space-y-1 text-sm">Reason<input className={field} maxLength={160} value={reason} onChange={e=>setReason(e.target.value)} placeholder="e.g. Outstanding commission"/></label>
   <label className="block space-y-1 text-sm">{action==="note"?"Private note (admin only)":"Message shown to handyman"}<Textarea rows={4} maxLength={2000} value={message} onChange={e=>setMessage(e.target.value)}/></label>
   {action!=="note"&&<div className="space-y-2 text-sm"><p>In-app notice is always saved.</p><label className="flex gap-2"><input type="checkbox" checked={email} onChange={e=>setEmail(e.target.checked)}/> Also notify by verified email</label><label className="flex gap-2"><input type="checkbox" checked={sms} onChange={e=>setSms(e.target.checked)} disabled={!detail.data.person.smsConsent||!!detail.data.person.smsOptedOutAt||!detail.data.person.phoneNumber}/> Also notify by SMS (consent required)</label></div>}
   <Button disabled={!canSubmit} onClick={()=>{if(action==="status"&&!window.confirm("Change account access to "+status+"?"))return;apply.mutate({userId,action,reason,message,status:action==="status"?status:undefined,duration,email:action!=="note"&&email,sms:action!=="note"&&sms});}}>{apply.isPending?"Saving…":"Save action"}</Button>
   {detail.data.commissionRestricted&&<p className="text-sm font-medium">New work is also restricted by outstanding commission.</p>}
   <AdminCommissionResolution userId={userId}/>
   <section className="border-t pt-3"><h3 className="font-semibold">Account action history</h3>{detail.data.history.length===0?<p className="text-sm text-muted-foreground">No actions recorded.</p>:detail.data.history.map(h=><div key={h.id} className="border-b py-3 text-sm"><p className="font-medium capitalize">{h.action} {h.action==="status"&&"· "+h.previousStatus+" → "+h.status}</p><p className="text-xs text-muted-foreground">{new Date(h.createdAt).toLocaleString()} · Admin #{h.adminId}</p><p className="font-medium">{h.reason}</p><p className="whitespace-pre-wrap break-words">{h.message}</p></div>)}</section>
  </div>:null}
 </DialogContent></Dialog>;
}
