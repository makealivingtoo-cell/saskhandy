import {useState} from "react";
import {trpc} from "@/lib/trpc";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {toast} from "sonner";
export function AdminSmsInbox(){
 const enabled=trpc.smsAdmin.enabled.useQuery();
 const list=trpc.smsAdmin.list.useQuery(undefined,{enabled:enabled.data===true,refetchInterval:30000});
 const [selected,setSelected]=useState<string|null>(null),[body,setBody]=useState(""),[permission,setPermission]=useState(false);
 const read=trpc.smsAdmin.read.useMutation({onSuccess:()=>{void list.refetch();}});
 const reply=trpc.smsAdmin.reply.useMutation({onSuccess:()=>{setBody("");setPermission(false);toast.success("SMS accepted by provider.");void list.refetch();},onError:()=>toast.error("SMS was not confirmed. Check the delivery log before retrying.")});
 if(!enabled.data)return null;
 const row=list.data?.rows.find(r=>r.id===selected);
 return <section className="bg-white rounded-xl border border-border/60 p-5 space-y-3">
 <div className="flex items-center justify-between"><h2 className="font-semibold">SMS inbox · {list.data?.unread??0} unread</h2><Button variant="outline" onClick={()=>void list.refetch()}>Refresh</Button></div>
 <p className="text-sm text-muted-foreground">Latest 100 messages. Delivery status is not a read receipt. Reply only to customer service requests with permission.</p>
 {list.isError?<p className="text-destructive">SMS ledger unavailable.</p>:null}
 {list.data?.exceptions.length?<details><summary className="text-sm font-medium text-amber-800">Communication exceptions ({list.data.exceptions.length})</summary>{list.data.exceptions.map(e=><p key={e.eventKey} className="text-sm">{e.eventKey} · {e.status} · {new Date(e.createdAt).toLocaleString()}</p>)}<p className="text-xs text-muted-foreground">Check provider logs before retrying uncertain submissions.</p></details>:null}
 <div className="max-h-96 overflow-y-auto space-y-2">{list.data?.rows.map(r=><button type="button" key={r.id} className="block w-full text-left border rounded-lg p-3 text-sm" onClick={()=>{setSelected(r.id);setBody("");setPermission(false);if(r.direction==="inbound"&&!r.readAt)read.mutate({id:r.id});}}>
 <span className="font-semibold">{r.direction==="inbound"&&!r.readAt?"● ":""}{r.phone} · {r.direction} · {r.status}{r.errorCode?" ("+r.errorCode+")":""}</span>
 <span className="block text-muted-foreground">{r.label} · {new Date(r.createdAt).toLocaleString()} · {r.userId?"Account #"+r.userId:"Unmatched account"}</span>
 <span className="block whitespace-pre-wrap break-words">{r.body}</span></button>)}</div>
 {row?.direction==="inbound"&&row.label!=="opt-out"?<div className="space-y-2"><h3 className="font-medium">Reply to {row.phone}</h3><Textarea value={body} maxLength={480} onChange={e=>setBody(e.target.value)} placeholder="Customer service reply"/><label className="flex gap-2 text-sm"><input type="checkbox" checked={permission} onChange={e=>setPermission(e.target.checked)}/>I have permission to reply to this customer request.</label><Button disabled={!body.trim()||!permission||reply.isPending} onClick={()=>reply.mutate({id:row.id,body,confirmPermission:true})}>Send SMS</Button></div>:null}
 </section>;
}
