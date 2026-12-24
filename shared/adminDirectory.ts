export const ADMIN_PAGE_SIZE=15;
export function adminPage<T>(items:T[],requestedPage:number){
 const pages=Math.max(1,Math.ceil(items.length/ADMIN_PAGE_SIZE));
 const page=Math.max(0,Math.min(Math.trunc(requestedPage)||0,pages-1));
 return {rows:items.slice(page*ADMIN_PAGE_SIZE,(page+1)*ADMIN_PAGE_SIZE),page,pages,total:items.length};
}
export function adminMatches(query:string,fields:unknown[]){
 const strings=fields.map(v=>v===null||v===undefined?"":String(v).toLowerCase());
 const text=strings.join(" ");
 const phoneFields=strings.filter(v=>/^\+?[\d\s()-]+$/.test(v)).map(v=>v.replace(/\D/g,""));
 const q=query.trim().toLowerCase();
 if(/^\+?[\d\s()-]{5,}$/.test(q)&&q.replace(/\D/g,"").length>=5){
  return phoneFields.some(v=>v.includes(q.replace(/\D/g,"")));
 }
 return q.split(/\s+/).every(token=>text.includes(token));
}
