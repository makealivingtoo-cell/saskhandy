import {useState} from "react";
import {Link} from "wouter";
import {MessageSquare,ArrowRight,RefreshCw,Search,ArrowLeft} from "lucide-react";
import {trpc} from "@/lib/trpc";
import {Button} from "@/components/ui/button";
import {Textarea} from "@/components/ui/textarea";
import {toast} from "sonner";
type Filter="all"|"unread"|"failed"|"exceptions";
function when(value:Date|string){return new Date(value).toLocaleString("en-CA",{month:"short",day:"numeric",hour:"numeric",minute:"2-digit",timeZone:"America/Regina"});}
function count(n:number,label:string){return n+" "+label;}
export function AdminSmsSummary(){
 const enabled=trpc.smsAdmin.enabled.useQuery(undefined,{retry:false});
 const summary=trpc.smsAdmin.summary.useQuery(undefined,{enabled:enabled.data===true,refetchInterval:30000,retry:false});
 if(!enabled.data)return null;
 return <section className="bg-white rounded-xl border border-border/60 px-4 py-3 flex flex-wrap items-center gap-3">
  <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0"><MessageSquare className="w-5 h-5"/></div>
  <div className="flex-1 min-w-0"><h2 className="text-sm font-semibold">SMS communications</h2>
  <p className="text-xs text-muted-foreground">{summary.isError?"SMS summary unavailable":summary.data?[count(summary.data.unread,"unread"),count(summary.data.failed,"failed deliveries"),count(summary.data.exceptions,"workflow exceptions")].join(" · "):"Loading message counts…"}</p></div>
  <Button asChild variant="outline" size="sm"><Link href="/admin/sms">Open SMS inbox <ArrowRight className="w-4 h-4 ml-1"/></Link></Button>
 </section>;
}
function Pager({page,more,onChange}:{page:number;more:boolean;onChange:(n:number)=>void}){
 return <div className="flex items-center justify-between gap-2 py-2"><Button size="sm" variant="outline" disabled={page===0} onClick={()=>onChange(page-1)}>Previous</Button><span className="text-xs text-muted-foreground">Page {page+1}</span><Button size="sm" variant="outline" disabled={!more} onClick={()=>onChange(page+1)}>Next</Button></div>;
}
function NewCustomerSms({onSent,onClose}:{onSent:(phone:string)=>void;onClose:()=>void}){
 const [search,setSearch]=useState(""),[submitted,setSubmitted]=useState(""),[recipient,setRecipient]=useState<{id:number;name:string|null;phone:string}|null>(null);
 const [body,setBody]=useState(""),[permission,setPermission]=useState(false);
 const recipients=trpc.smsAdmin.recipients.useQuery({search:submitted},{enabled:submitted.length>=2,retry:false});
 const compose=trpc.smsAdmin.compose.useMutation({onSuccess:r=>{toast.success("SMS accepted by provider.");onSent(r.phone);},onError:()=>toast.error("SMS not confirmed. Check the delivery log before attempting again.")});
 return <section className="bg-white border rounded-xl p-4 space-y-3">
  <div className="flex items-center justify-between gap-2"><h2 className="font-semibold">New customer SMS</h2><Button size="sm" variant="outline" disabled={compose.isPending} onClick={onClose}>Close</Button></div>
  <p className="text-sm text-muted-foreground">Customer service only. Search registered accounts by name. SMS consent is required.</p>
  <form className="flex gap-2" onSubmit={e=>{e.preventDefault();setRecipient(null);setPermission(false);setSubmitted(search.trim());}}>
   <input aria-label="Customer name" placeholder="Search customer name" className="min-w-0 flex-1 rounded-md border px-2 py-1 text-sm" maxLength={100} value={search} disabled={compose.isPending} onChange={e=>{setSearch(e.target.value);setRecipient(null);setPermission(false);setSubmitted("");}}/>
   <Button type="submit" disabled={search.trim().length<2||compose.isPending}>Search</Button>
  </form>
  {submitted.length>=2&&<div className="space-y-1 max-h-56 overflow-y-auto">{recipients.isError?<p className="text-sm text-destructive">Customer search unavailable.</p>:recipients.isFetching?<p className="text-sm">Searching…</p>:!recipients.data?.length?<p className="text-sm text-muted-foreground">No matching accounts.</p>:recipients.data.map(r=><button type="button" key={r.id} disabled={!!r.blocked||!r.phone||compose.isPending} aria-pressed={recipient?.id===r.id} onClick={()=>{if(r.phone){setRecipient({id:r.id,name:r.name,phone:r.phone});setPermission(false);}}} className={"w-full text-left border rounded-lg p-2 text-sm disabled:opacity-60 "+(recipient?.id===r.id?"border-primary bg-primary/5":"")}><span className="font-medium">{r.name||"Unnamed account"}</span><span className="block text-xs text-muted-foreground">{r.userType} · Account #{r.id} · {r.phone||"No phone"}</span>{r.blocked&&<span className="block text-xs text-destructive">{r.blocked}</span>}</button>)}</div>}
  {recipient&&<div className="space-y-2 border-t pt-3">
   <p className="text-sm font-medium">To: {recipient.name||"Account #"+recipient.id} ({recipient.phone})</p>
   <p className="text-xs text-muted-foreground">Messages automatically start with SaskHandy:</p>
   <Textarea aria-label="New customer service SMS" placeholder="Write a customer service message…" value={body} maxLength={480} disabled={compose.isPending} onChange={e=>setBody(e.target.value)}/>
   <div className="flex items-start justify-between gap-2"><label className="flex items-start gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={permission} disabled={compose.isPending} onChange={e=>setPermission(e.target.checked)}/>I confirm this is an authorized customer-service message to the selected recipient.</label><span className="text-xs text-muted-foreground">{body.length}/480</span></div>
   <div className="flex justify-end"><Button disabled={!permission||!body.trim()||compose.isPending} onClick={()=>compose.mutate({userId:recipient.id,phone:recipient.phone,body,confirmPermission:true})}>{compose.isPending?"Sending…":"Send SMS"}</Button></div>
  </div>}
 </section>;
}
export function AdminSmsInbox(){
 const utils=trpc.useUtils();
 const enabled=trpc.smsAdmin.enabled.useQuery(undefined,{retry:false});
 const active=enabled.data===true;
 const summary=trpc.smsAdmin.summary.useQuery(undefined,{enabled:active,refetchInterval:30000,retry:false});
 const [filter,setFilter]=useState<Filter>("all"),[search,setSearch]=useState(""),[appliedSearch,setAppliedSearch]=useState(""),[page,setPage]=useState(0);
 const [selected,setSelected]=useState<string|null>(null),[threadPage,setThreadPage]=useState(0),[body,setBody]=useState(""),[permission,setPermission]=useState(false);
 const [showThread,setShowThread]=useState(false),[showComposer,setShowComposer]=useState(false);
 const conversations=trpc.smsAdmin.conversations.useQuery({filter:filter==="exceptions"?"all":filter,search:appliedSearch,page},{enabled:active&&filter!=="exceptions",refetchInterval:30000,retry:false});
 const thread=trpc.smsAdmin.thread.useQuery({phone:selected??"+10000000000",page:threadPage},{enabled:active&&!!selected&&filter!=="exceptions",refetchInterval:15000,retry:false});
 const exceptions=trpc.smsAdmin.exceptions.useQuery({page},{enabled:active&&filter==="exceptions",refetchInterval:30000,retry:false});
 const refresh=()=>{void utils.smsAdmin.summary.invalidate();void utils.smsAdmin.conversations.invalidate();void utils.smsAdmin.thread.invalidate();void utils.smsAdmin.exceptions.invalidate();};
 const read=trpc.smsAdmin.readShown.useMutation({onSuccess:refresh,onError:()=>toast.error("Could not mark messages as read.")});
 const reply=trpc.smsAdmin.reply.useMutation({onSuccess:()=>{setBody("");setPermission(false);setThreadPage(0);toast.success("SMS accepted by provider.");refresh();},onError:()=>toast.error("SMS was not confirmed. Check the delivery log before retrying.")});
 function select(phone:string){if(reply.isPending)return;setSelected(phone);setThreadPage(0);setBody("");setPermission(false);setShowThread(true);}
 function changeFilter(next:Filter){setFilter(next);setPage(0);setShowThread(false);setAppliedSearch("");setSearch("");}
 if(enabled.isLoading)return <p className="text-sm text-muted-foreground">Loading SMS workspace…</p>;
 if(!active)return <p className="text-sm text-muted-foreground">{enabled.isError?"SMS workspace unavailable.":"SMS inbox is disabled."}</p>;
 const unreadIds=thread.data?.rows.filter(r=>r.direction==="inbound"&&!r.readAt).map(r=>r.id)??[];
 const replyId=thread.data?.replyId;
 return <div className="space-y-4">
  <div className="flex flex-wrap items-center justify-between gap-2"><Button asChild variant="outline" size="sm"><Link href="/admin"><ArrowLeft className="w-4 h-4 mr-1"/>Admin overview</Link></Button><Button variant="outline" size="sm" onClick={refresh}><RefreshCw className="w-4 h-4 mr-1"/>Refresh</Button></div>
  <div className="flex justify-end"><Button disabled={reply.isPending||showComposer} onClick={()=>setShowComposer(true)}>New SMS</Button></div>
  {showComposer&&<NewCustomerSms onClose={()=>setShowComposer(false)} onSent={phone=>{setShowComposer(false);changeFilter("all");select(phone);refresh();}}/>}
  <div className="flex flex-wrap gap-2" aria-label="SMS filters">{([{key:"all",label:"All conversations"},{key:"unread",label:"Unread",n:summary.data?.unread},{key:"failed",label:"Failed deliveries",n:summary.data?.failed},{key:"exceptions",label:"Workflow exceptions",n:summary.data?.exceptions}] as {key:Filter;label:string;n?:number}[]).map(t=><Button key={t.key} size="sm" variant={filter===t.key?"default":"outline"} aria-pressed={filter===t.key} onClick={()=>changeFilter(t.key)}>{t.label}{t.n!==undefined?" ("+t.n+")":""}</Button>)}</div>
  {filter==="exceptions"?<section className="bg-white border rounded-xl p-4 space-y-3"><h2 className="font-semibold">Workflow exceptions</h2><p className="text-sm text-muted-foreground">Failed and unresolved attempts. Check provider logs before retrying.</p>{exceptions.isError?<p className="text-destructive text-sm">Exceptions could not be loaded.</p>:exceptions.isLoading?<p className="text-sm">Loading…</p>:exceptions.data?.rows.length?exceptions.data.rows.map(e=><div className="border-b py-2 text-sm break-words" key={e.eventKey}>{e.eventKey} · {e.status} · {when(e.createdAt)}</div>):<p className="text-sm text-muted-foreground">No exceptions.</p>}<Pager page={page} more={!!exceptions.data?.hasMore} onChange={setPage}/></section>:
  <div className="grid lg:grid-cols-[minmax(260px,340px)_minmax(0,1fr)] gap-4 items-start">
   <section className={(showThread?"hidden lg:block ":"")+"bg-white border rounded-xl p-3 space-y-3 min-w-0"}>
    <form className="flex gap-2" onSubmit={e=>{e.preventDefault();setAppliedSearch(search);setPage(0);}}><input aria-label="Search phone number" placeholder="Search phone number" value={search} onChange={e=>setSearch(e.target.value)} maxLength={30} className="min-w-0 flex-1 rounded-md border px-2 py-1 text-sm"/><Button size="sm" variant="outline" type="submit" aria-label="Search"><Search className="w-4 h-4"/></Button></form>
    {conversations.isError?<p className="text-sm text-destructive">Conversations could not be loaded.</p>:conversations.isLoading?<p className="text-sm">Loading conversations…</p>:!conversations.data?.rows.length?<p className="text-sm text-muted-foreground py-5">No matching conversations.</p>:null}
    <div className="space-y-1 max-h-[65vh] overflow-y-auto">{conversations.data?.rows.map(c=><button type="button" key={c.phone} disabled={reply.isPending} onClick={()=>select(c.phone)} aria-pressed={selected===c.phone} className={"w-full text-left rounded-lg border p-3 space-y-1 text-sm "+(selected===c.phone?"bg-primary/5 border-primary/40":"border-transparent hover:bg-muted/50")}>
     <div className="flex items-start justify-between gap-2"><span className="font-semibold break-words min-w-0">{c.name||c.phone}</span>{c.unread>0&&<span className="shrink-0 rounded-full bg-primary text-primary-foreground text-xs px-2 py-0.5">{c.unread} new</span>}</div>
     {c.name&&<div className="text-xs text-muted-foreground">{c.phone}</div>}
     <p className="truncate text-muted-foreground">{c.direction==="outbound"?"You: ":""}{c.preview||"Message"}</p>
     <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground"><span>{when(c.lastAt)}</span>{c.failed>0&&<span className="text-destructive">{c.failed} failed</span>}</div></button>)}</div>
    <Pager page={page} more={!!conversations.data?.hasMore} onChange={setPage}/>
   </section>
   <section className={(!showThread?"hidden lg:block ":"")+"bg-white border rounded-xl min-w-0"}>
    {!selected?<div className="text-center py-20 text-sm text-muted-foreground"><MessageSquare className="w-8 h-8 mx-auto mb-3"/>Select a conversation to view messages.</div>:<>
     <div className="border-b p-4 flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><Button variant="ghost" size="sm" className="lg:hidden mb-1" onClick={()=>setShowThread(false)}><ArrowLeft className="w-4 h-4 mr-1"/>Conversations</Button><h2 className="font-semibold break-words">{thread.data?.account?.name||selected}</h2><p className="text-xs text-muted-foreground break-words">{selected} · {thread.data?.account?"Account #"+thread.data.account.id:thread.data?.ambiguous?"Multiple matching accounts":"Unmatched account"}</p></div><Button size="sm" variant="outline" disabled={!unreadIds.length||read.isPending} onClick={()=>read.mutate({phone:selected,ids:unreadIds})}>Mark shown as read</Button></div>
     <div className="p-4 bg-muted/20 space-y-3 min-h-40 max-h-[55vh] overflow-y-auto">
      {thread.isError?<p className="text-sm text-destructive">Message history unavailable.</p>:thread.isLoading?<p className="text-sm text-muted-foreground">Loading messages…</p>:null}
      {[...(thread.data?.rows??[])].reverse().map(r=><div key={r.id} className={"flex "+(r.direction==="outbound"?"justify-end":"justify-start")}><div className={"max-w-[90%] sm:max-w-[78%] rounded-xl px-3 py-2 text-sm border "+(r.direction==="outbound"?"bg-primary/10 border-primary/15":"bg-white border-border/70")}><p className="whitespace-pre-wrap break-words">{r.body}</p><div className="mt-1 flex flex-wrap gap-x-2 text-xs text-muted-foreground"><span>{when(r.createdAt)}</span><span className={["failed","undelivered","canceled"].includes(r.status)?"text-destructive":""}>{r.status}{r.errorCode?" ("+r.errorCode+")":""}</span>{r.direction==="inbound"&&!r.readAt&&<span className="font-medium text-primary">Unread</span>}<span>{r.label}</span></div></div></div>)}
     </div>
     <div className="px-4 border-t"><Pager page={threadPage} more={!!thread.data?.hasMore} onChange={setThreadPage}/></div>
     <div className="border-t p-4 space-y-2">{thread.data?.blocked?<p className="text-sm text-muted-foreground">{thread.data.blocked}</p>:replyId?<><Textarea aria-label="Customer service reply" value={body} maxLength={480} onChange={e=>setBody(e.target.value)} placeholder="Write a customer service reply…" disabled={reply.isPending}/><div className="flex items-start justify-between gap-2"><label className="flex items-start gap-2 text-xs text-muted-foreground"><input className="mt-0.5" type="checkbox" checked={permission} onChange={e=>setPermission(e.target.checked)} disabled={reply.isPending}/>I have permission to reply to this customer request.</label><span className="text-xs text-muted-foreground">{body.length}/480</span></div><div className="flex justify-end"><Button disabled={!body.trim()||!permission||reply.isPending||showComposer} onClick={()=>reply.mutate({id:replyId,body,confirmPermission:true})}>{reply.isPending?"Sending…":"Send SMS"}</Button></div></>:null}</div>
    </>}
   </section>
  </div>}
  <p className="text-xs text-muted-foreground">Saskatchewan time. Delivery status is not a read receipt. SMS history begins with the communications upgrade; older Twilio records were not imported.</p>
 </div>;
}
