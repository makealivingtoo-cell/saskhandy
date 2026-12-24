import {trackGrowth} from "@/lib/growthAnalytics";
import {rememberBookingReturn} from "@/lib/requestDraft";
import {useState} from "react";
import {useAuth} from "@/_core/hooks/useAuth";
import {AppLayout} from "@/components/AppLayout";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {trpc} from "@/lib/trpc";
import {Link,useLocation} from "wouter";
import {toast} from "sonner";
import {BOOKABLE_SERVICES,type BookableService} from "@shared/instantBooking";
import {saskatoonDate,BOOKING_HORIZON_DAYS} from "@shared/bookingSchedule";
import {appointmentLabel} from "@/components/JobAppointment";
import type {inferRouterOutputs} from "@trpc/server";
import type {AppRouter} from "../../../server/routers";

type Slot=inferRouterOutputs<AppRouter>["instantBooking"]["catalog"]["slots"][number];
const dollars=(n:number|string)=>new Intl.NumberFormat("en-CA",{style:"currency",currency:"CAD"}).format(Number(n));
const duration=(s:Slot)=>(s.endAt.getTime()-s.startAt.getTime())/60000;
const timeLabel=(d:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Regina",hour:"numeric",minute:"2-digit"}).format(d);
const slotLabel=(s:Slot)=>appointmentLabel(s.startAt)+" – "+timeLabel(s.endAt);
function groupOffers(slots:Slot[]){
 const groups=new Map<string,Slot[]>();
 for(const s of slots){
  const key=JSON.stringify([s.handymanId,s.service,s.scope,s.price,duration(s)]);
  groups.set(key,[...(groups.get(key)??[]),s]);
 }
 return [...groups.entries()];
}
export default function InstantBooking(){
 const {user}=useAuth(),[,navigate]=useLocation();
 const [category,setCategory]=useState("all"),[date,setDate]=useState("");
 const [preferred,setPreferred]=useState(()=>{const value=new URLSearchParams(window.location.search).get("professional");const n=Number(value);return value&&/^\d+$/.test(value)&&Number.isSafeInteger(n)&&n>0?n:null;});
 const [chosen,setChosen]=useState<number|null>(null),[agree,setAgree]=useState(false);
 const home=trpc.myHome.overview.useQuery(undefined,{enabled:!!preferred&&user?.userType==="homeowner",retry:false});
 const canRequestPreferred=!!preferred&&home.data?.professionals.some(p=>p.id===preferred&&p.canRequest);
 const q=trpc.instantBooking.catalog.useQuery({service:category==="all"?undefined:category as BookableService,handymanId:preferred||undefined,date:date||undefined},{refetchInterval:30000,retry:false});
 const book=trpc.instantBooking.reserve.useMutation({onSuccess:d=>{if(user?.userType==="homeowner"&&user.role!=="admin")trackGrowth("booking_reserved","homeowner");navigate("/jobs/"+d.jobId)},onError:e=>{toast.error(e.message);void q.refetch();}});
 const slots=q.data?.slots??[];
 const reset=()=>{setChosen(null);setAgree(false);};
 return <AppLayout><div className="mx-auto max-w-4xl space-y-5">
  <header><h1 className="text-3xl font-serif">Book local help</h1><p className="mt-2 text-muted-foreground">Choose a service, total price and available appointment in Saskatoon. For other work, request a custom quote.</p></header>
  {q.isError?<p>Appointments could not be loaded. <Button variant="outline" onClick={()=>void q.refetch()}>Try again</Button></p>:q.data&&!q.data.enabled?<p>Instant booking is not available yet. You can still request a quote.</p>:<>
   {preferred&&<div className="rounded-xl border p-3 text-sm">Showing appointments from your selected professional. <Button variant="ghost" size="sm" onClick={()=>{setPreferred(null);reset();}}>Show everyone</Button></div>}
   <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-3">
    <label className="block min-w-0 text-sm font-medium">Service<select className="mt-1 block min-w-0 max-w-full w-full rounded-xl border bg-white p-3" value={category} onChange={e=>{setCategory(e.target.value);reset();}}><option value="all">All bookable services</option>{Object.entries(BOOKABLE_SERVICES).map(([key,v])=><option key={key} value={key}>{v.label}</option>)}</select></label>
    <div className="flex flex-wrap items-end gap-2"><label className="block min-w-0 flex-1 text-sm font-medium">Date (optional)<Input className="mt-1 block min-w-0 max-w-full w-full appearance-none" type="date" min={saskatoonDate(new Date())} max={saskatoonDate(new Date(Date.now()+BOOKING_HORIZON_DAYS*86400000))} value={date} onChange={e=>{setDate(e.target.value);reset();}}/></label>{date&&<Button variant="outline" onClick={()=>{setDate("");reset();}}>All dates</Button>}</div>
   </div>
   {q.data?.guidance.filter(g=>g.range).map(g=><div key={g.service} className="rounded-xl border bg-white p-3 text-sm"><strong>{BOOKABLE_SERVICES[g.service as BookableService].label}</strong><p>Published prices: {dollars(g.range!.min)}–{dollars(g.range!.max)} across {g.range!.providers} professionals. Lowest current offer per provider; duration and scope may differ. Not an estimate for custom work.</p></div>)}
   {q.isLoading?<p>Checking available appointments…</p>:slots.length===0?<div className="rounded-2xl border bg-white p-5"><h2 className="font-semibold">No appointments available for your selection</h2><p className="mt-1 text-sm text-muted-foreground">Choose another date or service, or request a custom quote.</p></div>:groupOffers(slots).map(([key,times])=>{
    const s=times[0],spec=BOOKABLE_SERVICES[s.service as BookableService],selected=times.find(t=>t.id===chosen);
    return <article key={key} className="min-w-0 space-y-3 rounded-2xl border bg-white p-5">
     <div className="flex justify-between gap-3"><div className="min-w-0"><h2 className="font-semibold">{spec.label}</h2><Link href={"/profile/"+s.handymanId} className="text-sm text-primary underline">{s.name??"Professional"}</Link></div><div className="shrink-0 text-right"><p className="text-lg font-semibold">{dollars(s.price)}</p><p className="text-xs text-muted-foreground">Per appointment · CAD</p></div></div>
     <p className="text-sm font-medium">{duration(s)} minutes · Next: {slotLabel(s)}</p>
     <p className="text-sm text-muted-foreground">{spec.description}</p><p className="whitespace-pre-wrap break-words text-sm">{s.scope}</p>
     {user?.userType==="homeowner"?<>
      {times.length===1?<Button variant={selected?"outline":"default"} onClick={()=>{setChosen(s.id);setAgree(false);}}>Choose appointment</Button>:<label className="block min-w-0 text-sm font-medium">Choose a time ({times.length} available)<select className="mt-1 block min-w-0 max-w-full w-full rounded-lg border bg-white p-2" value={selected?.id??""} onChange={e=>{setChosen(e.target.value?Number(e.target.value):null);setAgree(false);}}><option value="">Select date and time</option>{times.map(t=><option key={t.id} value={t.id}>{slotLabel(t)}</option>)}</select></label>}
      {selected&&<div className="space-y-3 rounded-xl border p-3"><p className="text-sm font-medium">{slotLabel(selected)} · {dollars(selected.price)}</p><p className="text-sm">Reserve the appointment, then complete secure payment. The unpaid hold expires after 20 minutes if checkout has not started. Additional work is not included.</p><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={agree} onChange={e=>setAgree(e.target.checked)}/>This scope matches my request and I agree to the published total.</label><Button className="h-auto whitespace-normal" disabled={!agree||book.isPending} onClick={()=>book.mutate({id:selected.id,expectedPrice:Number(selected.price),acceptedScope:true})}>Reserve and continue to payment</Button><Button variant="ghost" onClick={reset}>Back</Button></div>}
     </>:<>
      {times.length>1&&<details className="text-sm"><summary className="cursor-pointer">{times.length} available times</summary><ul className="mt-2 space-y-1">{times.map(t=><li key={t.id}>{slotLabel(t)}</li>)}</ul></details>}
      {!user&&<Button asChild><Link href="/sign-in" onClick={rememberBookingReturn}>Sign in to reserve</Link></Button>}
     </>}
    </article>;
   })}
   {slots.length===100&&<p className="text-sm text-muted-foreground">Showing the first 100 appointments. Choose a service or date to narrow your search.</p>}
  </>}
  <Button asChild variant="outline"><Link href={user?.userType==="homeowner"?(canRequestPreferred?`/post-job?professional=${preferred}`:"/post-job"):"/sign-up"}>{canRequestPreferred&&user?.userType==="homeowner"?"Request this professional":"Request a custom quote"}</Link></Button>
  {canRequestPreferred&&user?.userType==="homeowner"&&<Button asChild variant="ghost"><Link href="/post-job">Request other quotes</Link></Button>}
 </div></AppLayout>;
}
