import {useState} from "react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {trpc} from "@/lib/trpc";
import {toast} from "sonner";
import {BOOKABLE_SERVICES,validSlotPrice,type BookableService} from "@shared/instantBooking";
import {BOOKING_DURATIONS,BOOKING_GAPS,BOOKING_HORIZON_DAYS,MAX_BOOKING_SLOTS,planBookingSchedule,saskatoonDate,localDateBounds,type BookingSchedule,type BookingWindow} from "@shared/bookingSchedule";

const dateLabel=(day:string)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Regina",weekday:"short",month:"short",day:"numeric",year:"numeric"}).format(localDateBounds(day).startAt);
const timeLabel=(date:Date)=>new Intl.DateTimeFormat("en-CA",{timeZone:"America/Regina",hour:"numeric",minute:"2-digit"}).format(date);
const weekdays=[{n:1,label:"Mon"},{n:2,label:"Tue"},{n:3,label:"Wed"},{n:4,label:"Thu"},{n:5,label:"Fri"},{n:6,label:"Sat"},{n:0,label:"Sun"}];
// Native Safari date/time controls can exceed their grid tracks unless both the control and parent shrink.
const nativeInput="block min-w-0 max-w-full w-full appearance-none [&::-webkit-date-and-time-value]:min-w-0 [&::-webkit-date-and-time-value]:text-left";
const selectClass="block min-w-0 max-w-full w-full rounded-lg border bg-white p-2";
const money=(amount:string|number)=>new Intl.NumberFormat("en-CA",{style:"currency",currency:"CAD"}).format(Number(amount));

export default function PublishBookingSlots(){
 const utils=trpc.useUtils(),q=trpc.instantBooking.mine.useQuery(undefined,{retry:false});
 const today=saskatoonDate(new Date()),last=saskatoonDate(new Date(Date.now()+BOOKING_HORIZON_DAYS*86400000));
 const tomorrow=saskatoonDate(new Date(Date.now()+86400000));
 const [service,setService]=useState<BookableService>("assembly"),[scope,setScope]=useState(""),[price,setPrice]=useState("");
 const [mode,setMode]=useState<"dates"|"weekly">("dates"),[date,setDate]=useState(tomorrow),[dates,setDates]=useState<string[]>([tomorrow]);
 const [from,setFrom]=useState(tomorrow),[through,setThrough]=useState(()=>saskatoonDate(new Date(Date.now()+7*86400000))),[days,setDays]=useState<number[]>([]);
 const [start,setStart]=useState("09:00"),[end,setEnd]=useState("17:00"),[duration,setDuration]=useState(60),[gap,setGap]=useState(30);
 const refresh=()=>{void utils.instantBooking.mine.invalidate();void utils.instantBooking.catalog.invalidate();};
 const publish=trpc.instantBooking.publishSchedule.useMutation({onSuccess:d=>{toast.success(`${d.count} appointment${d.count===1?"":"s"} published.`);setDates([]);setDays([]);refresh();},onError:e=>toast.error(e.message)});
 const withdraw=trpc.instantBooking.withdrawMany.useMutation({onSuccess:d=>{toast.success(d.count?`${d.count} appointment${d.count===1?"":"s"} withdrawn.`:"No available appointments changed.");refresh();},onError:e=>toast.error(e.message)});
 const schedule:BookingSchedule={start,end,duration,gap,...(mode==="dates"?{mode,dates}:{mode,from,through,weekdays:days})};
 let windows:BookingWindow[]=[],problem="";
 try{windows=planBookingSchedule(schedule);}catch(e){problem=(e as Error).message;}
 const previewDays=new Map<string,BookingWindow[]>();
 for(const w of windows){const day=saskatoonDate(w.startAt);previewDays.set(day,[...(previewDays.get(day)??[]),w]);}
 if(q.isError)return <p className="text-sm">Booking tools are temporarily unavailable.</p>;if(!q.data?.enabled)return null;
 const groups=new Map<string,typeof q.data.slots>();
 for(const slot of q.data.slots){const day=saskatoonDate(slot.startAt);groups.set(day,[...(groups.get(day)??[]),slot]);}
 const available=q.data.slots.filter(s=>s.status==="available").length;
 const addDate=()=>{if(date&&date>=today&&date<=last)setDates(old=>[...new Set([...old,date])].sort());};
 return <section className="min-w-0 rounded-2xl border bg-white p-5 space-y-5">
  <div><h2 className="text-lg font-semibold">Instant booking availability</h2><p className="mt-1 text-sm text-muted-foreground">Set your service, price and available times once. Homeowners choose and pay for one appointment at a time. SaskHandy's existing 20% marketplace fee applies.</p></div>
  <form className="min-w-0 space-y-4" onSubmit={e=>{e.preventDefault();if(problem||!windows.length||!validSlotPrice(Number(price))||scope.trim().length<5)return;publish.mutate({service,scope,price:Number(price),schedule});}}>
   <label className="block min-w-0 text-sm font-medium">Service<select className={selectClass} value={service} onChange={e=>setService(e.target.value as BookableService)}>{Object.entries(BOOKABLE_SERVICES).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select></label>
   <p className="text-sm text-muted-foreground">{BOOKABLE_SERVICES[service].description}</p>
   <label className="block min-w-0 text-sm font-medium">What's included (no customer details)<Input value={scope} onChange={e=>setScope(e.target.value)} required minLength={5} maxLength={500} placeholder="Specific work, supplies and limits"/></label>
   <label className="block min-w-0 text-sm font-medium">Price per appointment (CAD, including applicable taxes)<Input type="number" min="25" max="1000" step=".01" required value={price} onChange={e=>setPrice(e.target.value)}/></label>
   <fieldset className="min-w-0 space-y-3 border-t pt-4">
    <legend className="font-semibold text-sm">Choose available dates</legend>
    <div className="grid grid-cols-2 gap-2">
     <Button type="button" variant={mode==="dates"?"default":"outline"} aria-pressed={mode==="dates"} onClick={()=>setMode("dates")} className="h-auto min-w-0 whitespace-normal py-2">Specific dates</Button>
     <Button type="button" variant={mode==="weekly"?"default":"outline"} aria-pressed={mode==="weekly"} onClick={()=>setMode("weekly")} className="h-auto min-w-0 whitespace-normal py-2">Weekly schedule</Button>
    </div>
    {mode==="dates"?<>
     <div className="grid min-w-0 grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
      <label className="block min-w-0 text-sm font-medium">Add a date<Input className={nativeInput} type="date" min={today} max={last} value={date} onChange={e=>setDate(e.target.value)}/></label>
      <Button type="button" variant="outline" onClick={addDate} disabled={!date||date<today||date>last||dates.includes(date)}>Add date</Button>
     </div>
     <div className="flex flex-wrap gap-2">{dates.map(day=><Button key={day} type="button" variant="outline" size="sm" className="h-auto whitespace-normal" aria-label={"Remove "+dateLabel(day)} onClick={()=>setDates(old=>old.filter(d=>d!==day))}>{dateLabel(day)} ×</Button>)}</div>
     {!dates.length&&<p className="text-sm text-muted-foreground">Add one or more dates to your schedule.</p>}
    </>:<>
     <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-3">
      <label className="block min-w-0 text-sm font-medium">First date<Input className={nativeInput} type="date" min={today} max={last} value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <label className="block min-w-0 text-sm font-medium">Last date<Input className={nativeInput} type="date" min={from||today} max={last} value={through} onChange={e=>setThrough(e.target.value)}/></label>
     </div>
     <div className="flex flex-wrap gap-2" aria-label="Available weekdays">{weekdays.map(d=><Button type="button" size="sm" key={d.n} variant={days.includes(d.n)?"default":"outline"} aria-pressed={days.includes(d.n)} onClick={()=>setDays(old=>old.includes(d.n)?old.filter(n=>n!==d.n):[...old,d.n])}>{d.label}</Button>)}</div>
     <p className="text-xs text-muted-foreground">Repeats on your selected weekdays until the last date. No automatic renewal; you can publish more dates later.</p>
    </>}
   </fieldset>
   <fieldset className="min-w-0 space-y-3 border-t pt-4">
    <legend className="font-semibold text-sm">Daily hours (Saskatoon time)</legend>
    <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-3">
     <label className="block min-w-0 text-sm font-medium">Available from<Input className={nativeInput} type="time" required value={start} onChange={e=>setStart(e.target.value)}/></label>
     <label className="block min-w-0 text-sm font-medium">Available until<Input className={nativeInput} type="time" required value={end} onChange={e=>setEnd(e.target.value)}/></label>
    </div>
    <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-3">
     <label className="block min-w-0 text-sm font-medium">Appointment length<select className={selectClass} value={duration} onChange={e=>setDuration(Number(e.target.value))}>{BOOKING_DURATIONS.map(n=><option value={n} key={n}>{n<60?n+" min":n/60+" hr"}</option>)}</select></label>
     <label className="block min-w-0 text-sm font-medium">Break between appointments<select className={selectClass} value={gap} onChange={e=>setGap(Number(e.target.value))}>{BOOKING_GAPS.map(n=><option value={n} key={n}>{n?n+" min":"No break"}</option>)}</select></label>
    </div>
    <p className="text-xs text-muted-foreground">Leave time for travel and cleanup. The break applies between appointments in this schedule.</p>
   </fieldset>
   <div className="rounded-xl border bg-muted/30 p-3 space-y-2" aria-live="polite">
    {problem?<p className="text-sm text-muted-foreground">{problem}</p>:<>
     <p className="font-medium text-sm">{windows.length} appointment{windows.length===1?"":"s"} across {previewDays.size} day{previewDays.size===1?"":"s"}{validSlotPrice(Number(price))?" · "+money(price)+" each":""}</p>
     <details className="text-sm"><summary className="cursor-pointer">Preview all times</summary><ul className="mt-2 space-y-2">{[...previewDays].map(([day,items])=><li key={day}><strong>{dateLabel(day)}</strong><p className="text-muted-foreground">{items.map(w=>timeLabel(w.startAt)+" – "+timeLabel(w.endAt)).join(" · ")}</p></li>)}</ul></details>
    </>}
   </div>
   {available+windows.length>MAX_BOOKING_SLOTS&&<p className="text-sm text-destructive">You can have up to 200 available appointments. Shorten this schedule or withdraw unused times.</p>}
   <Button className="w-full h-auto whitespace-normal py-2.5" disabled={publish.isPending||!!problem||!windows.length||available+windows.length>MAX_BOOKING_SLOTS||!validSlotPrice(Number(price))||scope.trim().length<5}>{publish.isPending?"Publishing…":`Publish ${windows.length||""} appointment${windows.length===1?"":"s"}`.replace("  "," ")}</Button>
  </form>
  <div className="space-y-3 border-t pt-4">
   <h3 className="font-semibold">Upcoming availability</h3>
   <p className="text-sm text-muted-foreground">{available} available. Withdraw individual times or an entire day's unbooked appointments. Reservations are not cancelled here.</p>
   {!groups.size&&<p className="text-sm text-muted-foreground">No upcoming appointments.</p>}
   {[...groups].map(([day,slots])=>{const open=slots.filter(s=>s.status==="available");return <details key={day} className="rounded-xl border p-3">
    <summary className="cursor-pointer text-sm font-medium">{dateLabel(day)} · {open.length} available{slots.length>open.length?" · "+(slots.length-open.length)+" reserved":""}</summary>
    <div className="mt-3 space-y-2">{open.length>1&&<Button type="button" size="sm" variant="outline" disabled={withdraw.isPending} onClick={()=>{if(window.confirm("Withdraw all unbooked times for "+dateLabel(day)+"? Reserved appointments will stay booked."))withdraw.mutate({ids:open.map(s=>s.id)});}}>Withdraw unbooked times</Button>}
     {slots.map(s=><div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-t pt-2 text-sm"><div className="min-w-0"><p>{BOOKABLE_SERVICES[s.service as BookableService]?.label??s.service}</p><p className="text-muted-foreground">{timeLabel(s.startAt)} – {timeLabel(s.endAt)} · {money(s.price)} · {s.status}</p></div>{s.status==="available"&&<Button type="button" size="sm" variant="outline" disabled={withdraw.isPending} onClick={()=>withdraw.mutate({ids:[s.id]})}>Withdraw</Button>}</div>)}
    </div>
   </details>;})}
  </div>
 </section>;
}
