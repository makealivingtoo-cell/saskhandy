import {useState} from "react";
import {trpc} from "@/lib/trpc";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {Dialog,DialogContent,DialogTitle,DialogDescription,DialogTrigger} from "@/components/ui/dialog";
import {toast} from "sonner";
export function AdminJobCorrection({jobId,onSaved}:{jobId:number;onSaved:()=>void}){
 const [open,setOpen]=useState(false),[bidId,setBidId]=useState(""),[reason,setReason]=useState(""),[confirmed,setConfirmed]=useState(false);
 const detail=trpc.externalJobAdmin.detail.useQuery({jobId},{enabled:open,retry:false});
 const save=trpc.externalJobAdmin.complete.useMutation({onSuccess:()=>{toast.success("External job completion recorded. No platform payment or payout was created.");onSaved();setOpen(false);},onError:e=>toast.error(e.message)});
 const selected=detail.data?.bids.find(b=>String(b.id)===bidId);
 return <Dialog open={open} onOpenChange={next=>{if(!save.isPending)setOpen(next);}}><DialogTrigger asChild><Button size="sm" variant="outline">Mark completed</Button></DialogTrigger>
 <DialogContent className="sm:max-w-lg"><DialogTitle>Record externally completed job</DialogTitle><DialogDescription>Correct a cancelled job only after confirming who completed it and that the original bid reflects the agreed job price. This will not record a Stripe payment or create a payout.</DialogDescription>
 {detail.isFetching?<p className="text-sm">Loading job…</p>:detail.error?<p className="text-sm text-destructive">{detail.error.message}</p>:detail.data?.eligible?<div className="space-y-3">
 <p className="font-semibold">{detail.data.title}</p>
 <label className="block text-sm">Handyman and original bid<select className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={bidId} onChange={e=>{setBidId(e.target.value);setConfirmed(false);}} disabled={save.isPending}><option value="">Select verified bid</option>{detail.data.bids.map(b=><option key={b.id} value={String(b.id)}>{b.name??"Handyman #"+b.handymanId} · ${b.amount} CAD · {b.status}</option>)}</select></label>
 {!detail.data.bids.length&&<p className="text-sm text-muted-foreground">No eligible original bid. Do not invent an amount or assign an unrelated handyman.</p>}
 {selected&&<p className="text-sm">Job amount from bid: <strong>${selected.amount} CAD</strong></p>}
 <label className="block text-sm">Verification / reason<Textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={2000} rows={4} placeholder="How was completion and agreed price confirmed?" disabled={save.isPending}/></label>
 <label className="flex gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)} disabled={save.isPending}/>I have verified the job was completed by this handyman at the selected bid price outside SaskHandy's payment flow.</label>
 <Button disabled={!selected||reason.trim().length<10||!confirmed||save.isPending} onClick={()=>{if(selected)save.mutate({jobId,bidId:selected.id,reason,confirmed:true});}}>{save.isPending?"Saving…":"Confirm completed"}</Button>
 </div>:<p className="text-sm text-muted-foreground">This job is not eligible for external completion. Jobs with payment records or an existing assignment require separate reconciliation.</p>}
 </DialogContent></Dialog>;
}
