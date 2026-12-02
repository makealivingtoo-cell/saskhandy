import {useAuth} from "@/_core/hooks/useAuth";
import {AppLayout} from "@/components/AppLayout";
import {AdminSmsInbox} from "@/components/AdminSmsInbox";
export default function AdminSmsPage(){
 const {user,loading}=useAuth();
 return <AppLayout title="SMS Inbox">{loading?<p className="text-sm text-muted-foreground">Loading…</p>:user?.role==="admin"?<AdminSmsInbox/>:<p className="text-sm text-muted-foreground">Access denied. You do not have admin privileges.</p>}</AppLayout>;
}
