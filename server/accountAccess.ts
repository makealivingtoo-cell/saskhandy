import {and,eq,ne,gt,isNull,or} from "drizzle-orm";
import {handymanAccountStates} from "../drizzle/schema";
import {effectiveAccountStatus} from "../shared/accountModeration";
import {getDb} from "./db";
type Reader = Pick<Awaited<ReturnType<typeof getDb>>, "select">;
export const accountManagementEnabled = () => process.env.SASKHANDY_ACCOUNT_MANAGEMENT === "1";
export async function accountState(userId: number, reader?: Reader) {
  if (!accountManagementEnabled()) return null;
  const db = reader ?? await getDb();
  const [row] = await db.select().from(handymanAccountStates).where(eq(handymanAccountStates.userId,userId)).limit(1);
  return row ?? null;
}
export async function accountCanAcquireWork(userId: number, reader?: Reader) {
  return effectiveAccountStatus(await accountState(userId,reader)) === "active";
}
export async function restrictedAccountIds(reader?: Reader) {
  if (!accountManagementEnabled()) return new Set<number>();
  const db=reader ?? await getDb();
  const rows=await db.select({userId:handymanAccountStates.userId}).from(handymanAccountStates)
    .where(and(ne(handymanAccountStates.status,"active"),or(isNull(handymanAccountStates.expiresAt),gt(handymanAccountStates.expiresAt,new Date()))));
  return new Set(rows.map(r=>r.userId));
}
