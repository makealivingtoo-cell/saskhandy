import {trpc} from "@/lib/trpc";
import {MyCommissionResolution} from "./CommissionResolution";
import {useAuth} from "@/_core/hooks/useAuth";
export function AccountNotice(){
 const {user}=useAuth();
 const q=trpc.accountManagement.mine.useQuery({userId:user?.id??0},{enabled:!!user&&user.role!=="admin",refetchInterval:30000,refetchOnWindowFocus:true,retry:false});
 if(!user||user.role==="admin"||!q.data?.enabled)return null;
 const {status,notice,history}=q.data;

 return <section className="mb-5 space-y-3" aria-label="Account notices">
 {notice&&<div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950"><h2 className="font-semibold">Your account is {status}</h2><p className="mt-1 font-medium">{notice.reason}</p><p className="whitespace-pre-wrap break-words">{notice.message}</p><p className="mt-2 text-sm">{notice.expiresAt?"Restriction ends "+new Date(notice.expiresAt).toLocaleString():"Until SaskHandy restores access."} New work is unavailable. You can still access existing records and support.</p><a className="mt-2 inline-block font-semibold underline" href="/support">Contact SaskHandy support</a></div>}
 <MyCommissionResolution userId={user.id}/>
 {history.length>0&&<details className="rounded-lg border bg-background p-3"><summary className="cursor-pointer font-medium">Account notices ({history.length})</summary><div className="mt-2 space-y-3">{history.map(h=><div key={h.id} className="border-t pt-2 text-sm"><p className="font-medium capitalize">{h.action==="status"?"Account update":h.action} · {h.reason}</p><p className="text-xs text-muted-foreground">{new Date(h.createdAt).toLocaleString()}</p><p className="whitespace-pre-wrap break-words">{h.message}</p></div>)}</div></details>}
 </section>;
}
