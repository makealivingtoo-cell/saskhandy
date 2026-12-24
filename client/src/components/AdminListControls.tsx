import {Search,ChevronLeft,ChevronRight} from "lucide-react";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
import {ADMIN_PAGE_SIZE} from "@shared/adminDirectory";
export {adminMatches,adminPage} from "@shared/adminDirectory";
export function AdminListControls({search,onSearch,placeholder,filter,onFilter,options}:{search:string;onSearch:(value:string)=>void;placeholder:string;filter?:string;onFilter?:(value:string)=>void;options?:{value:string;label:string}[]}){
 return <div className="flex flex-wrap items-center gap-2 mb-3">
  <div className="relative min-w-0 flex-1 basis-48"><Search className="absolute left-3 top-2.5 size-4 text-muted-foreground"/><Input aria-label={placeholder} className="pl-9 h-10 bg-white" placeholder={placeholder} value={search} onChange={e=>onSearch(e.target.value)}/></div>
  {options&&<select aria-label="Filter results" className="max-w-full rounded-lg border bg-white h-10 px-3 text-sm" value={filter} onChange={e=>onFilter?.(e.target.value)}>{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select>}
 </div>;
}
export function AdminPagination({page,pages,total,onPage}:{page:number;pages:number;total:number;onPage:(page:number)=>void}){
 return <div className="flex flex-wrap gap-2 items-center justify-between py-3 text-sm">
  <p className="text-muted-foreground">{total?((page*ADMIN_PAGE_SIZE+1)+"–"+Math.min((page+1)*ADMIN_PAGE_SIZE,total)+" of "+total):"0 results"}</p>
  {pages>1&&<div className="flex items-center gap-2"><Button type="button" size="sm" variant="outline" disabled={page===0} onClick={()=>onPage(page-1)} aria-label="Previous page"><ChevronLeft className="size-4"/></Button><span className="text-xs">Page {page+1} of {pages}</span><Button type="button" size="sm" variant="outline" disabled={page===pages-1} onClick={()=>onPage(page+1)} aria-label="Next page"><ChevronRight className="size-4"/></Button></div>}
 </div>;
}
