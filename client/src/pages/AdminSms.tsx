import {useAuth} from "@/_core/hooks/useAuth";
import {AppLayout} from "@/components/AppLayout";
import {AdminWorkspace} from "@/components/AdminWorkspace";
import {AdminSmsInbox} from "@/components/AdminSmsInbox";
export default function AdminSmsPage(){
 const {user,loading}=useAuth();
 return loading?<AppLayout><p>Loading…</p></AppLayout>:user?.role==="admin"?<AdminWorkspace section="sms"><AdminSmsInbox/></AdminWorkspace>:<AppLayout><p className="text-sm text-muted-foreground">Access denied. You do not have admin privileges.</p></AppLayout>;
}
