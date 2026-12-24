import {useEffect,type ReactNode} from "react";
import {Link,useLocation,useSearch} from "wouter";
import {LayoutDashboard,Briefcase,Send,Users,ContactRound,ShieldCheck,Wallet,ShieldAlert,Activity,MessageSquare,LifeBuoy,ChevronDown,ChevronRight,type LucideIcon} from "lucide-react";
import {AppLayout} from "./AppLayout";
import {cn} from "@/lib/utils";

export const ADMIN_SECTIONS=[
 {id:"overview",label:"Overview",icon:LayoutDashboard,group:"Workspace"},
 {id:"jobs",label:"Jobs",icon:Briefcase,group:"Marketplace"},
 {id:"referrals",label:"Referrals",icon:Send,group:"Marketplace"},
 {id:"users",label:"Users",icon:Users,group:"Marketplace"},
 {id:"professionals",label:"Handymen",icon:ContactRound,group:"Marketplace"},
 {id:"verification",label:"Verification",icon:ShieldCheck,group:"Operations"},
 {id:"finance",label:"Payments & commission",icon:Wallet,group:"Operations"},
 {id:"safety",label:"Safety & disputes",icon:ShieldAlert,group:"Operations"},
 {id:"operations",label:"Booking & matching",icon:Activity,group:"Operations"},
 {id:"sms",label:"SMS inbox",icon:MessageSquare,group:"Communications"},
 {id:"support",label:"Support inbox",icon:LifeBuoy,group:"Communications"},
] as const satisfies readonly {id:string;label:string;icon:LucideIcon;group:string}[];
export type AdminSection=typeof ADMIN_SECTIONS[number]["id"];
export const adminTabs={
 jobs:[{id:"current",label:"Marketplace jobs"},{id:"expired",label:"Expired jobs"}],
 referrals:[{id:"queue",label:"Follow-up queue"},{id:"create",label:"Create referral"}],
 verification:[{id:"identity",label:"Identity"},{id:"criminal",label:"Criminal checks"},{id:"licence",label:"Trade licences"},{id:"insurance",label:"Insurance"}],
 finance:[{id:"payouts",label:"Payout requests"},{id:"refunds",label:"Refunds"},{id:"commission",label:"Commission"}],
 safety:[{id:"reports",label:"Reports"},{id:"disputes",label:"Disputes"},{id:"flagged",label:"Flagged users"}],
 operations:[{id:"bookings",label:"Booking attention"},{id:"matching",label:"Matching"},{id:"risk",label:"Quote risk"}],
} as const;
export function adminHref(section:AdminSection,tab?:string){
 if(section==="overview")return "/admin";
 if(section==="sms"||section==="support")return "/admin/"+section;
 return "/admin?view="+section+(tab?"&tab="+tab:"");
}
export function useAdminView(){
 const search=useSearch(),params=new URLSearchParams(search);
 const section=ADMIN_SECTIONS.find(s=>s.id===params.get("view")&&s.id!=="sms"&&s.id!=="support")?.id??"overview";
 const tabs=section in adminTabs?adminTabs[section as keyof typeof adminTabs]:[];
 const tab=tabs.find(t=>t.id===params.get("tab"))?.id??tabs[0]?.id??"";
 return {section,tab,tabs};
}
export function AdminWorkspace({section,tab="",children}:{section:AdminSection;tab?:string;children:ReactNode}){
 const [,navigate]=useLocation();
 const current=ADMIN_SECTIONS.find(s=>s.id===section)!;
 const tabs=section in adminTabs?adminTabs[section as keyof typeof adminTabs]:[];
 useEffect(()=>{window.scrollTo({top:0,behavior:"instant"});},[section,tab]);
 const groups=[...new Set(ADMIN_SECTIONS.map(s=>s.group))];
 return <AppLayout>
  <div className="grid min-w-0 lg:grid-cols-[210px_minmax(0,1fr)] gap-5 xl:gap-7">
   <aside className="hidden lg:block min-w-0">
    <nav aria-label="Admin workspaces" className="sticky top-[4.5rem] max-h-[calc(100dvh-5.5rem)] overflow-y-auto rounded-2xl border bg-white p-2.5 space-y-4">
     <div className="px-3 pt-2"><h1 className="font-semibold text-base">Admin Panel</h1></div>
     {groups.map(group=><div key={group} className="space-y-1">
      <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{group}</p>
      {ADMIN_SECTIONS.filter(s=>s.group===group).map(s=><Link key={s.id} href={adminHref(s.id)} aria-current={section===s.id?"page":undefined} className={cn("flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium leading-snug",section===s.id?"bg-primary/10 text-primary":"text-muted-foreground hover:bg-muted hover:text-foreground")}><s.icon className="size-4 shrink-0"/><span className="flex-1">{s.label}</span>{section===s.id&&<ChevronRight className="size-3.5 shrink-0"/>}</Link>)}
     </div>)}
    </nav>
   </aside>
   <div className="min-w-0 space-y-4">
    <div className="sticky top-14 z-30 -mx-1 px-1 pt-1 pb-2 bg-background lg:hidden">
     <label htmlFor="admin-workspace" className="block text-xs font-semibold text-muted-foreground mb-1">Admin Panel · Switch workspace</label>
     <div className="relative">
      <current.icon className="absolute left-3 top-3 size-5 text-primary pointer-events-none"/>
      <select id="admin-workspace" className="h-11 w-full min-w-0 appearance-none rounded-xl border bg-white pl-11 pr-9 font-medium text-base" value={section} onChange={e=>navigate(adminHref(e.target.value as AdminSection))}>
       {groups.map(group=><optgroup key={group} label={group}>{ADMIN_SECTIONS.filter(s=>s.group===group).map(s=><option key={s.id} value={s.id}>{s.label}</option>)}</optgroup>)}
      </select>
      <ChevronDown className="absolute right-3 top-3.5 size-4 text-muted-foreground pointer-events-none"/>
     </div>
    </div>
    <header className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-serif text-2xl md:text-3xl text-foreground">{current.label}</h2>{section==="referrals"&&tab!=="create"&&<Link href={adminHref("referrals","create")} className="rounded-lg bg-primary px-3 py-2.5 text-sm font-medium text-primary-foreground">Create referral</Link>}</header>
    {tabs.length>0&&<nav aria-label={current.label+" sections"} className="flex flex-wrap gap-2 border-b pb-3">{tabs.map(t=><Link key={t.id} href={adminHref(section,t.id)} aria-current={tab===t.id?"page":undefined} className={cn("rounded-lg px-3 py-2 text-sm font-medium border",tab===t.id?"bg-primary text-primary-foreground border-primary":"bg-white text-muted-foreground hover:bg-muted")}>{t.label}</Link>)}</nav>}
    {children}
   </div>
  </div>
 </AppLayout>;
}
