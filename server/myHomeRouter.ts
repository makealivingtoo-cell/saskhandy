import {and,eq,desc,asc,lte,isNull,inArray} from "drizzle-orm";
import {z} from "zod";
import {TRPCError} from "@trpc/server";
import {router,protectedProcedure} from "./_core/trpc";
import {getDb} from "./db";
import {homeProperties,homeMaintenance,savedProfessionals,users,handymanProfiles,notifications,jobs,professionalAvailability} from "../drizzle/schema";
import { homeRelationships, canReceiveHomeRequest } from "../shared/homeRetention";
import { restrictedAccountIds } from "./accountAccess";
import { bookingEnabled } from "../shared/instantBooking";
export const myHomeEnabled=()=>process.env.SASKHANDY_V2_HOME==="1";
function requireHome(userType:string){if(userType!=="homeowner")throw new TRPCError({code:"FORBIDDEN"});if(!myHomeEnabled())throw new TRPCError({code:"PRECONDITION_FAILED",message:"My Home is not available yet."});}
const id=z.number().int().positive();
const validDate=z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(s=>{const d=new Date(s+"T00:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;});
export const myHomeRouter=router({
 status:protectedProcedure.query(({ctx})=>({enabled:ctx.user.userType==="homeowner"&&myHomeEnabled()})),
 overview:protectedProcedure.query(async({ctx})=>{
  if(ctx.user.userType!=="homeowner")throw new TRPCError({code:"FORBIDDEN"});
  if(!myHomeEnabled())return {enabled:false,properties:[],maintenance:[],saved:[],history:[],professionals:[]};
  const db=await getDb(),owner=ctx.user.id;
  const properties=await db.select().from(homeProperties).where(eq(homeProperties.homeownerId,owner)).orderBy(asc(homeProperties.label)).limit(50);
  const maintenance=await db.select().from(homeMaintenance).where(eq(homeMaintenance.homeownerId,owner)).orderBy(asc(homeMaintenance.completed),asc(homeMaintenance.dueDate)).limit(200);
  const saved=await db.select({id:savedProfessionals.handymanId,name:users.name,serviceArea:handymanProfiles.serviceArea,identityStatus:handymanProfiles.identityVerificationStatus}).from(savedProfessionals).innerJoin(users,eq(users.id,savedProfessionals.handymanId)).innerJoin(handymanProfiles,eq(handymanProfiles.userId,users.id)).where(and(eq(savedProfessionals.homeownerId,owner),eq(users.userType,"handyman"))).orderBy(desc(savedProfessionals.createdAt)).limit(100);
  const history=await db.select({id:jobs.id,title:jobs.title,location:jobs.location,handymanId:jobs.selectedHandymanId,updatedAt:jobs.updatedAt}).from(jobs).where(and(eq(jobs.homeownerId,owner),eq(jobs.status,"completed"))).orderBy(desc(jobs.updatedAt)).limit(100);
  const relationships=homeRelationships(saved.map(p=>p.id),history);
  const ids=[...relationships.keys()];
  const profiles=ids.length?await db.select({
   id:users.id,name:users.name,serviceArea:handymanProfiles.serviceArea,
   identityStatus:handymanProfiles.identityVerificationStatus,emailVerified:users.emailVerified,
   bio:handymanProfiles.bio,profileImageUrl:handymanProfiles.profileImageUrl,
  }).from(users).innerJoin(handymanProfiles,eq(handymanProfiles.userId,users.id))
   .where(and(inArray(users.id,ids),eq(users.userType,"handyman"))):[];
  const availability=ids.length&&process.env.SASKHANDY_V2_APPOINTMENTS==="1"
   ?await db.select().from(professionalAvailability).where(inArray(professionalAvailability.handymanId,ids)):[];
  const restricted=ids.length?await restrictedAccountIds(db):new Set<number>();
  const professionals=ids.flatMap(id=>{
   const p=profiles.find(p=>p.id===id);if(!p)return [];
   const relationship=relationships.get(id)!;
   const ready=canReceiveHomeRequest({...p,acceptingJobs:availability.find(a=>a.handymanId===id)?.acceptingJobs,restricted:restricted.has(id)});
   return [{id,name:p.name,serviceArea:p.serviceArea,identityStatus:p.identityStatus,...relationship,
    canRequest:ready&&process.env.SASKHANDY_V2_MATCHING==="1",canBook:ready&&bookingEnabled()}];
  });
  return {enabled:true,properties,maintenance,saved,history,professionals};
 }),
 isSaved:protectedProcedure.input(z.object({handymanId:id})).query(async({ctx,input})=>{
  if(!myHomeEnabled()||ctx.user.userType!=="homeowner")return {enabled:false,saved:false};
  const db=await getDb();const [row]=await db.select({id:savedProfessionals.id}).from(savedProfessionals).where(and(eq(savedProfessionals.homeownerId,ctx.user.id),eq(savedProfessionals.handymanId,input.handymanId))).limit(1);
  return {enabled:true,saved:!!row};
 }),
 save:protectedProcedure.input(z.object({handymanId:id,saved:z.boolean()})).mutation(async({ctx,input})=>{
  requireHome(ctx.user.userType);const db=await getDb();
  if(!input.saved){await db.delete(savedProfessionals).where(and(eq(savedProfessionals.homeownerId,ctx.user.id),eq(savedProfessionals.handymanId,input.handymanId)));return {success:true};}
  const [person]=await db.select({id:users.id}).from(users).innerJoin(handymanProfiles,eq(handymanProfiles.userId,users.id)).where(and(eq(users.id,input.handymanId),eq(users.userType,"handyman"),eq(handymanProfiles.identityVerificationStatus,"approved"))).limit(1);
  if(!person)throw new TRPCError({code:"NOT_FOUND",message:"This professional is not available to save."});
  await db.insert(savedProfessionals).values({homeownerId:ctx.user.id,handymanId:input.handymanId}).onDuplicateKeyUpdate({set:{handymanId:input.handymanId}});
  return {success:true};
 }),
 addProperty:protectedProcedure.input(z.object({label:z.string().trim().min(1).max(100),city:z.string().trim().min(2).max(100)})).mutation(async({ctx,input})=>{
  requireHome(ctx.user.userType);const db=await getDb();
  await db.transaction(async tx=>{await tx.select({id:users.id}).from(users).where(eq(users.id,ctx.user.id)).for("update");const existing=await tx.select({id:homeProperties.id}).from(homeProperties).where(eq(homeProperties.homeownerId,ctx.user.id)).limit(50);if(existing.length>=50)throw new TRPCError({code:"BAD_REQUEST",message:"You have reached the property limit."});await tx.insert(homeProperties).values({...input,homeownerId:ctx.user.id});});return {success:true};
 }),
 addTask:protectedProcedure.input(z.object({propertyId:id,title:z.string().trim().min(2).max(160),dueDate:validDate})).mutation(async({ctx,input})=>{
  requireHome(ctx.user.userType);const db=await getDb();
  await db.transaction(async tx=>{await tx.select({id:users.id}).from(users).where(eq(users.id,ctx.user.id)).for("update");const [p]=await tx.select({id:homeProperties.id}).from(homeProperties).where(and(eq(homeProperties.id,input.propertyId),eq(homeProperties.homeownerId,ctx.user.id))).limit(1);if(!p)throw new TRPCError({code:"NOT_FOUND"});const existing=await tx.select({id:homeMaintenance.id}).from(homeMaintenance).where(eq(homeMaintenance.homeownerId,ctx.user.id)).limit(200);if(existing.length>=200)throw new TRPCError({code:"BAD_REQUEST",message:"You have reached the maintenance task limit."});await tx.insert(homeMaintenance).values({...input,homeownerId:ctx.user.id});});return {success:true};
 }),
 completeTask:protectedProcedure.input(z.object({id,completed:z.boolean()})).mutation(async({ctx,input})=>{
  requireHome(ctx.user.userType);const db=await getDb();await db.update(homeMaintenance).set({completed:input.completed}).where(and(eq(homeMaintenance.id,input.id),eq(homeMaintenance.homeownerId,ctx.user.id)));return {success:true};
 }),
 removeTask:protectedProcedure.input(z.object({id})).mutation(async({ctx,input})=>{
  requireHome(ctx.user.userType);const db=await getDb();await db.delete(homeMaintenance).where(and(eq(homeMaintenance.id,input.id),eq(homeMaintenance.homeownerId,ctx.user.id)));return {success:true};
 }),
});
export async function checkHomeMaintenance(now:Date){
 if(!myHomeEnabled())return;
 const day=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Regina",year:"numeric",month:"2-digit",day:"2-digit"}).format(now);
 const db=await getDb();const due=await db.select({id:homeMaintenance.id}).from(homeMaintenance).where(and(eq(homeMaintenance.completed,false),isNull(homeMaintenance.reminderSentAt),lte(homeMaintenance.dueDate,day))).limit(50);
 for(const {id} of due)try{await db.transaction(async tx=>{const [task]=await tx.select().from(homeMaintenance).where(eq(homeMaintenance.id,id)).for("update");if(!task||task.completed||task.reminderSentAt||task.dueDate>day)return;const [owner]=await tx.select({id:users.id}).from(users).where(and(eq(users.id,task.homeownerId),eq(users.userType,"homeowner"))).limit(1);if(!owner)return;await tx.insert(notifications).values({userId:task.homeownerId,type:"system",title:"Home maintenance reminder",message:task.title+" is due. Review your maintenance list in My Home.",link:"/my-home"});await tx.update(homeMaintenance).set({reminderSentAt:now}).where(eq(homeMaintenance.id,id));});}catch(e){console.error("[My Home] reminder failed",id,e);}
}
