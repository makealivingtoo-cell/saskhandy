import {useState} from "react";
import {trpc} from "@/lib/trpc";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import {toast} from "sonner";

export function AdminUserSmsDialog({userId,onClose}:{userId:number;onClose:()=>void}){
 const utils=trpc.useUtils();
 const [body,setBody]=useState(""),[permission,setPermission]=useState(false);
 const recipient=trpc.smsAdmin.recipientById.useQuery({userId},{retry:false,refetchOnWindowFocus:true});
 const send=trpc.smsAdmin.compose.useMutation({
  onSuccess:()=>{toast.success("SMS accepted by provider. Check the inbox for delivery status.");void utils.smsAdmin.summary.invalidate();void utils.smsAdmin.conversations.invalidate();void utils.smsAdmin.thread.invalidate();onClose();},
  onError:e=>toast.error(e.message+" Check the SMS inbox before retrying.")
 });
 const data=recipient.data;
 return <Dialog open onOpenChange={open=>{if(!open&&!send.isPending)onClose();}}>
  <DialogContent className="sm:max-w-lg" onEscapeKeyDown={e=>{if(send.isPending)e.preventDefault();}} onInteractOutside={e=>{if(send.isPending)e.preventDefault();}}>
   <DialogTitle>Send SMS</DialogTitle><DialogDescription>Send a customer-service message to the selected account using SaskHandy's Twilio number.</DialogDescription>
   {recipient.isFetching?<p className="text-sm">Checking recipient…</p>:recipient.error?<p role="alert" className="text-sm text-destructive">{recipient.error.message}</p>:data?<div className="space-y-3">
    <div className="rounded-lg border p-3"><p className="font-semibold">{data.name??"Unnamed user"}</p><p className="text-sm capitalize">{data.userType} · Account #{data.id}</p><p className="text-sm text-muted-foreground">{data.phone??"No phone number"}</p></div>
    {data.blocked?<p role="alert" className="text-sm text-destructive">{data.blocked} Use another authorized contact method.</p>:data.phone?<>
     <p className="text-xs text-muted-foreground">Messages are prefixed with SaskHandy: and logged in the SMS inbox.</p>
     <Textarea aria-label="SMS message" value={body} onChange={e=>setBody(e.target.value)} maxLength={480} disabled={send.isPending} placeholder="Write your message…"/>
     <div className="flex items-start justify-between gap-2"><label className="flex gap-2 text-xs"><input type="checkbox" checked={permission} onChange={e=>setPermission(e.target.checked)} disabled={send.isPending}/>I confirm this is an authorized customer-service message to this account.</label><span className="text-xs text-muted-foreground">{body.length}/480</span></div>
     <Button disabled={!permission||!body.trim()||send.isPending} onClick={()=>{if(data.phone)send.mutate({userId,phone:data.phone,body,confirmPermission:true});}}>{send.isPending?"Sending…":"Send text message"}</Button>
    </>:null}
   </div>:null}
   <a className="text-sm underline" href="/admin/sms">Open SMS inbox</a>
  </DialogContent>
 </Dialog>;
}
