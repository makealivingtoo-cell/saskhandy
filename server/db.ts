import "dotenv/config";
import {accountCanAcquireWork} from "./accountAccess";
import { randomBytes } from "crypto";
import { drizzle } from "drizzle-orm/mysql2";
import mysql, { type Pool, type RowDataPacket } from "mysql2/promise";
import { TRPCError } from "@trpc/server";
import { normalizePhoneNumber } from "../shared/smsPolicy";
import { and, desc, eq, gt, inArray, isNull, sql, or } from "drizzle-orm";
import {
  bids,
  disputes,
  emailVerificationTokens,
  handymanProfiles,
  jobs,
  jobMatchRuns,
  messages,
  notifications,
  passwordResetTokens,
  payments,
  payoutRequests,
  reviews,
  reports,
  referralJobs,
  referralWorkflowEvents,
  quotes,
  supportTicketMessages,
  supportTickets,
  twoFactorCodes,
  users,
  type InsertBid,
  type InsertDispute,
  type InsertEmailVerificationToken,
  type InsertHandymanProfile,
  type InsertJob,
  type InsertNotification,
  type InsertPasswordResetToken,
  type InsertPayment,
  type InsertPayoutRequest,
  type InsertReport,
  type InsertReferralJob,
  type InsertQuote,
  type InsertReview,
  type InsertTwoFactorCode,
  type InsertUser,
} from "../drizzle/schema";

let poolInstance: Pool | null = null;
let dbInstance: Awaited<ReturnType<typeof createDb>> | null = null;

function getDatabaseUrl() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured");
  }

  return databaseUrl;
}

function createPool() {
  const databaseUrl = getDatabaseUrl();

  return mysql.createPool({
    uri: databaseUrl,

    // Use a pool instead of one long-lived connection.
    // This helps prevent auth/database failures after the app has been idle.
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,

    // Helps prevent idle connection drops.
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,

    // Prevent requests from hanging forever if the DB has issues.
    connectTimeout: 10000,

    // Keep a few idle connections without holding too many open.
    maxIdle: 5,
    idleTimeout: 60000,
  });
}

async function createDb() {
  if (!poolInstance) {
    poolInstance = createPool();
  }

  return drizzle(poolInstance);
}

export async function getDb() {
  if (dbInstance) return dbInstance;
  const instance = await createDb();
  dbInstance = instance;
  return instance;
}

export async function closeDb() {
  if (poolInstance) {
    await poolInstance.end();
  }

  poolInstance = null;
  dbInstance = null;
}

function stringifyPhotos(photos?: string[] | null) {
  if (!photos || photos.length === 0) return null;
  return JSON.stringify(photos);
}

function parsePhotos(value: string | null | undefined): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function normalizeJob<T extends { photos?: string | null }>(job: T) {
  return {
    ...job,
    photos: parsePhotos(job.photos),
  };
}

function normalizeReferralJob<T extends { photos?: string | null }>(job: T) {
  return {
    ...job,
    photos: parsePhotos(job.photos),
  };
}

/**
 * Keep auth lookups minimal.
 * Do NOT include optional legal/marketing fields here.
 * This reduces the chance of auth breaking if production schema drifts.
 */
const authUserSelect = {
  id: users.id,
  openId: users.openId,
  name: users.name,
  email: users.email,
  passwordHash: users.passwordHash,
  loginMethod: users.loginMethod,
  role: users.role,
  userType: users.userType,
  emailVerified: users.emailVerified,
  emailVerifiedAt: users.emailVerifiedAt,
  phoneNumber: users.phoneNumber,
  smsConsent: users.smsConsent,
  smsConsentAt: users.smsConsentAt,
  smsOptedOutAt: users.smsOptedOutAt,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
  lastSignedIn: users.lastSignedIn,
};

// ─── Users ────────────────────────────────────────────────────────────────────
export async function getUserById(id: number) {
  const db = await getDb();
  const rows = await db
    .select(authUserSelect)
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function getUserByEmail(email: string) {
  const db = await getDb();
  const rows = await db
    .select(authUserSelect)
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return rows[0] ?? null;
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  const rows = await db
    .select(authUserSelect)
    .from(users)
    .where(eq(users.openId, openId))
    .limit(1);
  return rows[0] ?? null;
}

export async function getAllUsers() {
  const db = await getDb();
  return db.select().from(users).orderBy(desc(users.createdAt));
}

export async function deleteUserById(userId: number) {
  const db = await getDb();
  await db.delete(users).where(eq(users.id, userId));
}

export async function upsertUser(data: Partial<InsertUser> & Pick<InsertUser, "openId">) {
  const db = await getDb();
  const existing = await getUserByOpenId(data.openId);

  if (existing) {
    await db
      .update(users)
      .set({
        ...data,
        updatedAt: new Date(),
        lastSignedIn: new Date(),
      })
      .where(eq(users.openId, data.openId));

    return (await getUserByOpenId(data.openId))!;
  }

  await db.insert(users).values({
    ...data,
    lastSignedIn: new Date(),
  });

  return (await getUserByOpenId(data.openId))!;
}

export async function createLocalUser(data: {
  name: string;
  email: string;
  passwordHash: string;
  userType: "homeowner" | "handyman";
  termsVersionAccepted: string;
  privacyVersionAccepted: string;
  termsAcceptedAt: Date;
  privacyAcceptedAt: Date;
  ageConfirmedAt: Date;
  marketingOptIn: boolean;
  marketingOptInAt?: Date | null;
  phoneNumber: string;
  smsConsent?: boolean;
  smsConsentAt?: Date | null;
  smsOptedOutAt?: Date | null;
}) {
  const email = data.email.trim().toLowerCase();
  const phoneNumber = normalizePhoneNumber(data.phoneNumber);
  if (!phoneNumber) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Please enter a valid phone number." });
  }

  await getDb();
  // Existing duplicate rows must remain intact until an administrator reviews
  // them. Serialize the check and insert across application instances without
  // requiring a unique-index migration that would fail on those legacy rows.
  // MySQL advisory locks belong to a connection, so use that same connection
  // for every operation and never return it to the pool with a held lock.
  const connection = await poolInstance!.getConnection();
  const lockName = "saskhandy:local-signup:v1";
  let acquired = false;
  try {
    const [lock] = await connection.query<RowDataPacket[]>(
      "SELECT GET_LOCK(?, 5) AS acquired", [lockName]
    );
    acquired = Number(lock[0]?.acquired) === 1;
    if (!acquired) {
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "Sign-up is temporarily busy. Please try again shortly.",
      });
    }

    const db = drizzle(connection);
    // Match legacy formatted numbers as well as the normalized E.164 value.
    // Keep the same normalization rules used by shared/smsPolicy.
    const digits = sql`REGEXP_REPLACE(${users.phoneNumber}, '[^0-9]', '')`;
    const normalizedDigits = sql`CASE
      WHEN LEFT(TRIM(${users.phoneNumber}), 1) = '+' THEN ${digits}
      WHEN CHAR_LENGTH(${digits}) = 10 THEN CONCAT('1', ${digits})
      WHEN CHAR_LENGTH(${digits}) = 11 AND LEFT(${digits}, 1) = '1' THEN ${digits}
      ELSE NULL END`;
    const [existing] = await db.select({ id: users.id }).from(users)
      .where(and(
        sql`LEFT(${users.openId}, 8) <> 'deleted_'`,
        or(
          sql`LOWER(TRIM(${users.email})) = ${email}`,
          sql`${normalizedDigits} = ${phoneNumber.slice(1)}`
        )
      )).limit(1);

    if (existing) {
      console.info("[Auth] Duplicate sign-up blocked");
      throw new TRPCError({
        code: "CONFLICT",
        message: "An account already exists with these details. Please sign in or recover your account.",
      });
    }

    const openId = `local_${crypto.randomUUID()}`;
    await db.insert(users).values({
      openId,
      name: data.name,
      email,
      passwordHash: data.passwordHash,
      loginMethod: "local",
      role: "user",
      userType: data.userType,
      emailVerified: false,
      emailVerifiedAt: null,
      termsVersionAccepted: data.termsVersionAccepted,
      privacyVersionAccepted: data.privacyVersionAccepted,
      termsAcceptedAt: data.termsAcceptedAt,
      privacyAcceptedAt: data.privacyAcceptedAt,
      ageConfirmedAt: data.ageConfirmedAt,
      marketingOptIn: data.marketingOptIn,
      marketingOptInAt: data.marketingOptInAt ?? null,
      phoneNumber,
      smsConsent: data.smsConsent ?? false,
      smsConsentAt: data.smsConsentAt ?? null,
      smsOptedOutAt: data.smsOptedOutAt ?? null,
      lastSignedIn: new Date(),
    });
    const [created] = await db.select(authUserSelect).from(users)
      .where(eq(users.openId, openId)).limit(1);
    if (!created) {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Unable to load your account. Please try signing in or contact support." });
    }
    return created;
  } finally {
    if (acquired) {
      try {
        const [unlock] = await connection.query<RowDataPacket[]>(
          "SELECT RELEASE_LOCK(?) AS released", [lockName]
        );
        if (Number(unlock[0]?.released) === 1) connection.release();
        else connection.destroy();
      } catch {
        connection.destroy();
      }
    } else {
      // Do not recycle a connection if acquiring its lock failed or timed out.
      connection.destroy();
    }
  }
}

export async function markUserEmailVerified(userId: number) {
  const db = await getDb();
  await db
    .update(users)
    .set({
      emailVerified: true,
      emailVerifiedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}

export async function updateUserType(userId: number, userType: "homeowner" | "handyman") {
  const db = await getDb();
  await db.update(users).set({ userType }).where(eq(users.id, userId));
}

export async function updateUserPassword(userId: number, passwordHash: string) {
  const db = await getDb();
  await db
    .update(users)
    .set({
      passwordHash,
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}

export async function getAccountDeletionBlockers(userId: number) {
  const db = await getDb();
  const blockers: string[] = [];

  const homeownerJobs = await db
    .select({
      id: jobs.id,
      status: jobs.status,
      selectedBidId: jobs.selectedBidId,
      selectedHandymanId: jobs.selectedHandymanId,
    })
    .from(jobs)
    .where(eq(jobs.homeownerId, userId));

  const openHomeownerJobs = homeownerJobs.filter((job) => job.status === "open");
  const awaitingPaymentJobs = homeownerJobs.filter((job) => job.status === "awaiting_payment");
  const inProgressJobs = homeownerJobs.filter((job) => job.status === "in_progress");
  const disputedHomeownerJobs = homeownerJobs.filter((job) => job.status === "disputed");

  if (openHomeownerJobs.length > 0) {
    blockers.push(`${openHomeownerJobs.length} open job${openHomeownerJobs.length === 1 ? "" : "s"}`);
  }

  if (awaitingPaymentJobs.length > 0) {
    blockers.push(
      `${awaitingPaymentJobs.length} job${awaitingPaymentJobs.length === 1 ? "" : "s"} awaiting payment`
    );
  }

  if (inProgressJobs.length > 0) {
    blockers.push(
      `${inProgressJobs.length} job${inProgressJobs.length === 1 ? "" : "s"} in progress`
    );
  }

  if (disputedHomeownerJobs.length > 0) {
    blockers.push(
      `${disputedHomeownerJobs.length} disputed job${disputedHomeownerJobs.length === 1 ? "" : "s"}`
    );
  }

  const handymanBids = await db
    .select({
      id: bids.id,
      status: bids.status,
    })
    .from(bids)
    .where(eq(bids.handymanId, userId));

  const pendingBids = handymanBids.filter((bid) => bid.status === "pending");
  const acceptedBids = handymanBids.filter((bid) => bid.status === "accepted");

  if (pendingBids.length > 0) {
    blockers.push(`${pendingBids.length} pending bid${pendingBids.length === 1 ? "" : "s"}`);
  }

  if (acceptedBids.length > 0) {
    blockers.push(`${acceptedBids.length} accepted bid${acceptedBids.length === 1 ? "" : "s"}`);
  }

  const handymanJobs = await db
    .select({
      id: jobs.id,
      status: jobs.status,
    })
    .from(jobs)
    .where(eq(jobs.selectedHandymanId, userId));

  const activeHandymanJobs = handymanJobs.filter((job) =>
    ["awaiting_payment", "in_progress", "disputed"].includes(job.status)
  );

  if (activeHandymanJobs.length > 0) {
    blockers.push(
      `${activeHandymanJobs.length} active handyman job${activeHandymanJobs.length === 1 ? "" : "s"}`
    );
  }

  const userPayoutRequests = await db
    .select({
      id: payoutRequests.id,
      status: payoutRequests.status,
    })
    .from(payoutRequests)
    .where(eq(payoutRequests.handymanId, userId));

  const pendingPayoutRequests = userPayoutRequests.filter((request) => request.status === "pending");

  if (pendingPayoutRequests.length > 0) {
    blockers.push(
      `${pendingPayoutRequests.length} pending payout request${
        pendingPayoutRequests.length === 1 ? "" : "s"
      }`
    );
  }

  const userPayments = await db
    .select({
      id: payments.id,
      status: payments.status,
      handymanPayout: payments.handymanPayout,
    })
    .from(payments)
    .where(eq(payments.handymanId, userId));

  const summary = await getHandymanPayoutSummary(userId).catch(() => null);
  const availableBalance = summary ? parseFloat(summary.availableBalance) : 0;

  if (availableBalance > 0) {
    blockers.push(`$${availableBalance.toFixed(2)} available payout balance`);
  }

  const pendingPayments = userPayments.filter((payment) => payment.status === "pending");

  if (pendingPayments.length > 0) {
    blockers.push(
      `${pendingPayments.length} pending payment${pendingPayments.length === 1 ? "" : "s"}`
    );
  }

  const allDisputes = await db.select().from(disputes);
  const involvedJobIds = new Set([
    ...homeownerJobs.map((job) => job.id),
    ...handymanJobs.map((job) => job.id),
  ]);

  const openDisputes = allDisputes.filter(
    (dispute) => involvedJobIds.has(dispute.jobId) && dispute.status === "open"
  );

  if (openDisputes.length > 0) {
    blockers.push(`${openDisputes.length} open dispute${openDisputes.length === 1 ? "" : "s"}`);
  }

  return {
    canDelete: blockers.length === 0,
    blockers,
  };
}

export async function anonymizeUserAccount(userId: number) {
  const db = await getDb();
  const now = Date.now();
  const deletedEmail = `deleted-user-${userId}-${now}@saskhandy.local`;

  await db
    .update(handymanProfiles)
    .set({
      bio: null,
      categories: "[]",
      hourlyRate: null,
      insuranceCertUrl: null,
      profileImageUrl: null,
      serviceArea: null,
      externalGoogleReviewsUrl: null,
      externalFacebookReviewsUrl: null,
      externalWebsiteUrl: null,
      identityDocumentUrl: null,
      identityVerificationStatus: "not_submitted",
      identityReviewedAt: null,
      identityReviewedBy: null,
      identityRejectionReason: null,
      criminalRecordCheckUrl: null,
      criminalRecordCheckStatus: "not_submitted",
      criminalRecordCheckReviewedAt: null,
      criminalRecordCheckReviewedBy: null,
      criminalRecordCheckExpiresAt: null,
      criminalRecordCheckNotes: null,
      tradeLicenseDocumentUrl: null,
      tradeLicenseVerificationStatus: "not_submitted",
      tradeLicenseType: null,
      tradeLicenseNumber: null,
      tradeLicenseReviewedAt: null,
      tradeLicenseReviewedBy: null,
      tradeLicenseRejectionReason: null,
      tradeLicenseNotes: null,
      updatedAt: new Date(),
    } as any)
    .where(eq(handymanProfiles.userId, userId));

  await db.delete(emailVerificationTokens).where(eq(emailVerificationTokens.userId, userId));
  await db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId));
  await db.delete(twoFactorCodes).where(eq(twoFactorCodes.userId, userId));

  await db
    .update(users)
    .set({
      openId: `deleted_${userId}_${now}`,
      name: "Deleted User",
      email: deletedEmail,
      passwordHash: null,
      userType: "unset",
      emailVerified: false,
      emailVerifiedAt: null,
      marketingOptIn: false,
      marketingOptInAt: null,
      lastSignedIn: null,
      updatedAt: new Date(),
    } as any)
    .where(eq(users.id, userId));

  return { success: true };
}

// ─── Email Verification Tokens ────────────────────────────────────────────────
export async function createEmailVerificationToken(data: InsertEmailVerificationToken) {
  const db = await getDb();
  const result = await db.insert(emailVerificationTokens).values(data);
  return Number((result as any).insertId);
}

export async function getValidEmailVerificationToken(token: string) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(emailVerificationTokens)
    .where(
      and(
        eq(emailVerificationTokens.token, token),
        gt(emailVerificationTokens.expiresAt, new Date())
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function deleteEmailVerificationTokensForUser(userId: number) {
  const db = await getDb();
  await db.delete(emailVerificationTokens).where(eq(emailVerificationTokens.userId, userId));
}

export async function deleteEmailVerificationTokenById(id: number) {
  const db = await getDb();
  await db.delete(emailVerificationTokens).where(eq(emailVerificationTokens.id, id));
}

// ─── Password Reset Tokens ────────────────────────────────────────────────────
export async function createPasswordResetToken(data: InsertPasswordResetToken) {
  const db = await getDb();
  const result = await db.insert(passwordResetTokens).values(data);
  return Number((result as any).insertId);
}

export async function deletePasswordResetTokensForUser(userId: number) {
  const db = await getDb();
  await db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId));
}

export async function getValidPasswordResetToken(token: string) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(passwordResetTokens)
    .where(
      and(
        eq(passwordResetTokens.token, token),
        gt(passwordResetTokens.expiresAt, new Date()),
        isNull(passwordResetTokens.usedAt)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function markPasswordResetTokenUsed(id: number) {
  const db = await getDb();
  await db
    .update(passwordResetTokens)
    .set({
      usedAt: new Date(),
    })
    .where(eq(passwordResetTokens.id, id));
}

// ─── Two-Factor Codes ─────────────────────────────────────────────────────────
export async function createTwoFactorCode(data: InsertTwoFactorCode) {
  const db = await getDb();
  const result = await db.insert(twoFactorCodes).values(data);
  return Number((result as any).insertId);
}

export async function deleteTwoFactorCodesForUser(userId: number) {
  const db = await getDb();
  await db.delete(twoFactorCodes).where(eq(twoFactorCodes.userId, userId));
}

export async function getValidTwoFactorCode(params: {
  email: string;
  challengeId: string;
}) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(twoFactorCodes)
    .where(
      and(
        eq(twoFactorCodes.email, params.email),
        eq(twoFactorCodes.challengeId, params.challengeId),
        gt(twoFactorCodes.expiresAt, new Date()),
        isNull(twoFactorCodes.usedAt)
      )
    )
    .limit(1);

  return rows[0] ?? null;
}

export async function markTwoFactorCodeUsed(id: number) {
  const db = await getDb();
  await db
    .update(twoFactorCodes)
    .set({
      usedAt: new Date(),
    })
    .where(eq(twoFactorCodes.id, id));
}

// ─── Handyman Profiles ────────────────────────────────────────────────────────
export async function getHandymanProfile(userId: number) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(handymanProfiles)
    .where(eq(handymanProfiles.userId, userId))
    .limit(1);

  return rows[0] ?? null;
}

export async function getAllHandymanProfiles() {
  const db = await getDb();
  return db.select().from(handymanProfiles).orderBy(desc(handymanProfiles.createdAt));
}

export async function createHandymanProfile(data: InsertHandymanProfile) {
  const db = await getDb();
  await db.insert(handymanProfiles).values(data);
  return getHandymanProfile(data.userId);
}

export async function updateHandymanProfile(userId: number, data: Partial<InsertHandymanProfile>) {
  const db = await getDb();
  await db
    .update(handymanProfiles)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(eq(handymanProfiles.userId, userId));

  return getHandymanProfile(userId);
}

export async function setHandymanTradeLicenseVerification(
  userId: number,
  data: {
    status: "not_submitted" | "pending" | "approved" | "rejected";
    reviewedBy?: number | null;
    rejectionReason?: string | null;
    notes?: string | null;
  }
) {
  const db = await getDb();

  const dataToUpdate: Record<string, any> = {
    tradeLicenseVerificationStatus: data.status,
    tradeLicenseReviewedAt:
      data.status === "approved" || data.status === "rejected" ? new Date() : null,
    tradeLicenseReviewedBy:
      data.status === "approved" || data.status === "rejected" ? data.reviewedBy ?? null : null,
    tradeLicenseRejectionReason: data.status === "rejected" ? data.rejectionReason ?? null : null,
    tradeLicenseNotes: data.notes ?? null,
    updatedAt: new Date(),
  };

  if (data.status === "rejected") {
    dataToUpdate.tradeLicenseDocumentUrl = null;
  }

  await db
    .update(handymanProfiles)
    .set(dataToUpdate as any)
    .where(eq(handymanProfiles.userId, userId));
}

export async function updateHandymanStripeAccount(
  userId: number,
  data: {
    stripeAccountId?: string | null;
    stripeChargesEnabled?: boolean;
    stripePayoutsEnabled?: boolean;
    stripeDetailsSubmitted?: boolean;
  }
) {
  const db = await getDb();

  await db
    .update(handymanProfiles)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(eq(handymanProfiles.userId, userId));

  return getHandymanProfile(userId);
}

export async function getHandymanProfilesForAdmin() {
  const db = await getDb();

  const rows = await db
    .select({
      id: handymanProfiles.id,
      userId: handymanProfiles.userId,
      bio: handymanProfiles.bio,
      categories: handymanProfiles.categories,
      hourlyRate: handymanProfiles.hourlyRate,
      rating: handymanProfiles.rating,
      totalJobs: handymanProfiles.totalJobs,
      totalEarnings: handymanProfiles.totalEarnings,
      verified: handymanProfiles.verified,
      backgroundCheckPassed: handymanProfiles.backgroundCheckPassed,
      insuranceVerified: handymanProfiles.insuranceVerified,
      insuranceCertUrl: handymanProfiles.insuranceCertUrl,
      profileImageUrl: handymanProfiles.profileImageUrl,
      serviceArea: handymanProfiles.serviceArea,
      externalGoogleReviewsUrl: handymanProfiles.externalGoogleReviewsUrl,
      externalFacebookReviewsUrl: handymanProfiles.externalFacebookReviewsUrl,
      externalWebsiteUrl: handymanProfiles.externalWebsiteUrl,
      identityVerificationStatus: handymanProfiles.identityVerificationStatus,
      identityDocumentUrl: handymanProfiles.identityDocumentUrl,
      identityReviewedAt: handymanProfiles.identityReviewedAt,
      identityReviewedBy: handymanProfiles.identityReviewedBy,
      identityRejectionReason: handymanProfiles.identityRejectionReason,
      criminalRecordCheckStatus: handymanProfiles.criminalRecordCheckStatus,
      criminalRecordCheckUrl: handymanProfiles.criminalRecordCheckUrl,
      criminalRecordCheckReviewedAt: handymanProfiles.criminalRecordCheckReviewedAt,
      criminalRecordCheckReviewedBy: handymanProfiles.criminalRecordCheckReviewedBy,
      criminalRecordCheckExpiresAt: handymanProfiles.criminalRecordCheckExpiresAt,
      criminalRecordCheckNotes: handymanProfiles.criminalRecordCheckNotes,
      tradeLicenseVerificationStatus: handymanProfiles.tradeLicenseVerificationStatus,
      tradeLicenseType: handymanProfiles.tradeLicenseType,
      tradeLicenseNumber: handymanProfiles.tradeLicenseNumber,
      tradeLicenseDocumentUrl: handymanProfiles.tradeLicenseDocumentUrl,
      tradeLicenseReviewedAt: handymanProfiles.tradeLicenseReviewedAt,
      tradeLicenseReviewedBy: handymanProfiles.tradeLicenseReviewedBy,
      tradeLicenseRejectionReason: handymanProfiles.tradeLicenseRejectionReason,
      tradeLicenseNotes: handymanProfiles.tradeLicenseNotes,
      stripeAccountId: handymanProfiles.stripeAccountId,
      stripeChargesEnabled: handymanProfiles.stripeChargesEnabled,
      stripePayoutsEnabled: handymanProfiles.stripePayoutsEnabled,
      stripeDetailsSubmitted: handymanProfiles.stripeDetailsSubmitted,
      createdAt: handymanProfiles.createdAt,
      updatedAt: handymanProfiles.updatedAt,
      userName: users.name,
      userEmail: users.email,
    })
    .from(handymanProfiles)
    .leftJoin(users, eq(handymanProfiles.userId, users.id))
    .orderBy(desc(handymanProfiles.updatedAt));

  return rows;
}

export async function setHandymanInsuranceVerification(
  userId: number,
  insuranceVerified: boolean,
  rejectionReason?: string | null
) {
  const db = await getDb();

  const dataToUpdate: Record<string, any> = {
    insuranceVerified,
    insuranceReviewedAt: new Date(),
    insuranceRejectionReason: insuranceVerified ? null : rejectionReason ?? null,
    updatedAt: new Date(),
  };

  if (!insuranceVerified) {
    dataToUpdate.insuranceCertUrl = null;
  }

  await db
    .update(handymanProfiles)
    .set(dataToUpdate as any)
    .where(eq(handymanProfiles.userId, userId));
}

export async function setHandymanIdentityVerification(
  userId: number,
  data: {
    status: "not_submitted" | "pending" | "approved" | "rejected";
    reviewedBy?: number | null;
    rejectionReason?: string | null;
  }
) {
  const db = await getDb();

  const dataToUpdate: Record<string, any> = {
    identityVerificationStatus: data.status,
    identityReviewedAt:
      data.status === "approved" || data.status === "rejected" ? new Date() : null,
    identityReviewedBy:
      data.status === "approved" || data.status === "rejected" ? data.reviewedBy ?? null : null,
    identityRejectionReason: data.status === "rejected" ? data.rejectionReason ?? null : null,
    updatedAt: new Date(),
  };

  if (data.status === "rejected") {
    dataToUpdate.identityDocumentUrl = null;
  }

  await db
    .update(handymanProfiles)
    .set(dataToUpdate as any)
    .where(eq(handymanProfiles.userId, userId));
}

export async function setHandymanCriminalRecordCheckStatus(
  userId: number,
  data: {
    status: "not_submitted" | "pending" | "reviewed" | "rejected" | "expired";
    reviewedBy?: number | null;
    expiresAt?: Date | null;
    notes?: string | null;
  }
) {
  const db = await getDb();

  const dataToUpdate: Record<string, any> = {
    criminalRecordCheckStatus: data.status,
    criminalRecordCheckReviewedAt:
      data.status === "reviewed" || data.status === "rejected" || data.status === "expired"
        ? new Date()
        : null,
    criminalRecordCheckReviewedBy:
      data.status === "reviewed" || data.status === "rejected" || data.status === "expired"
        ? data.reviewedBy ?? null
        : null,
    criminalRecordCheckExpiresAt: data.expiresAt ?? null,
    criminalRecordCheckNotes: data.notes ?? null,
    updatedAt: new Date(),
  };

  if (data.status === "rejected") {
    dataToUpdate.criminalRecordCheckUrl = null;
  }

  await db
    .update(handymanProfiles)
    .set(dataToUpdate as any)
    .where(eq(handymanProfiles.userId, userId));
}

export async function recalculateHandymanRating(userId: number) {
  const db = await getDb();

  const rows = await db
    .select({
      avgRating: sql<string>`ROUND(AVG(${reviews.rating}), 2)`,
    })
    .from(reviews)
    .where(eq(reviews.revieweeId, userId));

  const avgRating = rows[0]?.avgRating ?? "0.00";

  await db
    .update(handymanProfiles)
    .set({
      rating: avgRating,
      updatedAt: new Date(),
    })
    .where(eq(handymanProfiles.userId, userId));
}

export class ReferralEligibilityError extends Error {
  constructor() {
    super("Only handymen with an approved ID Name Matched review can receive new referrals.");
    this.name = "ReferralEligibilityError";
  }
}

// ─── SaskHandy-referred jobs ──────────────────────────────────────────────────
export async function createReferralJob(
  data: Omit<
    InsertReferralJob,
    | "photos"
    | "sourceType"
    | "commissionRate"
    | "status"
    | "acceptedAt"
    | "declinedAt"
    | "quoteSentAt"
    | "completedAt"
    | "createdAt"
    | "updatedAt"
  > & { photos?: string[] | null }
) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  return db.transaction(async (tx) => {
    // Lock both rows until insertion: a stale dropdown selection cannot bypass
    // revocation of ID Name Matched status. Existing referrals are never changed.
    const eligible = await tx
      .select({
        id: users.id,
        userType: users.userType,
        identityVerificationStatus: handymanProfiles.identityVerificationStatus,
      })
      .from(users)
      .innerJoin(handymanProfiles, eq(handymanProfiles.userId, users.id))
      .where(eq(users.id, data.handymanId))
      .for("update");
    if (
      eligible.length !== 1 ||
      eligible[0].userType !== "handyman" ||
      eligible[0].identityVerificationStatus !== "approved"
    ) {
      throw new ReferralEligibilityError();
    }
    if (!await accountCanAcquireWork(data.handymanId,tx)) throw new ReferralEligibilityError();
    const [result] = await tx.insert(referralJobs).values({
      ...data,
      photos: stringifyPhotos(data.photos),
      sourceType: "saskhandy_referral",
      commissionRate: "20.00",
      status: "sent",
    });
    const id = Number(result.insertId);
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Referral was not saved.");
    return id;
  });
}

export async function getReferralJobById(id: number) {
  const db = await getDb();
  const rows = await db.select().from(referralJobs).where(eq(referralJobs.id, id)).limit(1);
  return rows[0] ? normalizeReferralJob(rows[0]) : null;
}

export async function getReferralJobsForHandyman(handymanId: number) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(referralJobs)
    .where(eq(referralJobs.handymanId, handymanId))
    .orderBy(desc(referralJobs.updatedAt));

  return rows.map(normalizeReferralJob);
}

export async function getAllReferralJobsForAdmin() {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  let rows = await db.select().from(referralJobs).orderBy(desc(referralJobs.updatedAt));
  if (!rows.length) return [];

  const linkedQuoteRows = await db
    .select()
    .from(quotes)
    .where(inArray(quotes.referralJobId, rows.map((row) => row.id)));
  for (const quote of linkedQuoteRows) {
    await expireQuoteIfNeeded(quote);
  }
  rows = await db.select().from(referralJobs).orderBy(desc(referralJobs.updatedAt));

  // Attach quote summaries only; never expose public quote tokens in the admin list.
  const linked = await db
    .select({
      id: quotes.id,
      referralJobId: quotes.referralJobId,
      status: quotes.status,
      totalAmount: quotes.totalAmount,
      updatedAt: quotes.updatedAt,
      createdAt: quotes.createdAt,
    })
    .from(quotes)
    .where(inArray(quotes.referralJobId, rows.map((r) => r.id)))
    .orderBy(desc(quotes.createdAt), desc(quotes.id));
  const latest = new Map<number, (typeof linked)[number]>();
  for (const quote of linked) {
    if (quote.referralJobId && !latest.has(quote.referralJobId)) {
      latest.set(quote.referralJobId, quote);
    }
  }

  // Admin-only digest of already saved notes. No automatic messages or status
  // changes; a newer outreach without a scheduled time clears the prior reminder.
  const history = await db
    .select({
      id: referralWorkflowEvents.id,
      referralJobId: referralWorkflowEvents.referralJobId,
      type: referralWorkflowEvents.type,
      note: referralWorkflowEvents.note,
      scheduledFor: referralWorkflowEvents.scheduledFor,
      createdAt: referralWorkflowEvents.createdAt,
    })
    .from(referralWorkflowEvents)
    .where(inArray(referralWorkflowEvents.referralJobId, rows.map((row) => row.id)))
    .orderBy(desc(referralWorkflowEvents.createdAt), desc(referralWorkflowEvents.id));

  const lastActivity = new Map<number, Date>();
  const lastOutreach = new Map<number, {
    note: string;
    createdAt: Date;
    scheduledFor: Date | null;
  }>();
  for (const event of history) {
    if (!lastActivity.has(event.referralJobId)) {
      lastActivity.set(event.referralJobId, event.createdAt);
    }
    if (event.type === "outreach" && !lastOutreach.has(event.referralJobId)) {
      lastOutreach.set(event.referralJobId, {
        note: event.note,
        createdAt: event.createdAt,
        scheduledFor: event.scheduledFor,
      });
    }
  }
  return rows.map((row) => ({
    ...normalizeReferralJob(row),
    latestQuote: latest.get(row.id) ?? null,
    lastActivityAt: lastActivity.get(row.id) ?? null,
    latestOutreach: lastOutreach.get(row.id) ?? null,
  }));
}

export async function updateReferralJobStatus(
  id: number,
  status:
    | "accepted"
    | "declined"
    | "quote_sent"
    | "awaiting_payment"
    | "in_progress"
    | "completed"
    | "cancelled"
) {
  const db = await getDb();
  const now = new Date();
  await db
    .update(referralJobs)
    .set({
      status,
      ...(status === "accepted" ? { acceptedAt: now } : {}),
      ...(status === "declined" ? { declinedAt: now } : {}),
      ...(status === "quote_sent" ? { quoteSentAt: now } : {}),
      ...(status === "completed" ? { completedAt: now } : {}),
      updatedAt: now,
    })
    .where(eq(referralJobs.id, id));
}

export async function markReferralInProgressAfterQuotePayment(referralJobId: number) {
  const referralJob = await getReferralJobById(referralJobId);
  if (!referralJob || ["declined", "cancelled", "completed"].includes(referralJob.status)) return false;
  if (referralJob.status !== "in_progress") {
    await updateReferralJobStatus(referralJobId, "in_progress");
  }
  return true;
}

export async function getReferralWorkflowEvents(referralJobId: number, isAdmin: boolean) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  return db.select().from(referralWorkflowEvents).where(
    isAdmin
      ? eq(referralWorkflowEvents.referralJobId, referralJobId)
      : and(eq(referralWorkflowEvents.referralJobId, referralJobId), eq(referralWorkflowEvents.privateToAdmin, false))
  ).orderBy(desc(referralWorkflowEvents.createdAt), desc(referralWorkflowEvents.id));
}

export async function addReferralWorkflowEvent(entry: {
  referralJobId: number;
  actorUserId: number;
  type: "outreach" | "contacted" | "inspection" | "note";
  note: string;
  scheduledFor?: Date | null;
  privateToAdmin: boolean;
}) {
  const db = await getDb();
  if (!db) throw new Error("Database unavailable");
  const [result] = await db.insert(referralWorkflowEvents).values({
    ...entry,
    scheduledFor: entry.scheduledFor ?? null,
  });
  return Number(result.insertId);
}

// ─── Quotes ──────────────────────────────────────────────────────────────────
export async function createQuote(
  data: Omit<InsertQuote, "id" | "publicToken" | "createdAt" | "updatedAt">
) {
  const db = await getDb();
  const publicToken = randomBytes(32).toString("hex");

  const [result] = await db
    .insert(quotes)
    .values({ ...data, publicToken });

  const id = Number(result.insertId);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error("Could not retrieve the saved quote ID.");
  }

  return { id, publicToken };
}

export async function getQuoteById(id: number) {
  const db = await getDb();
  const rows = await db.select().from(quotes).where(eq(quotes.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function deleteQuote(id: number) {
  const db = await getDb();
  await db.delete(quotes).where(eq(quotes.id, id));
}

export async function getQuoteByPublicToken(publicToken: string) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(quotes)
    .where(eq(quotes.publicToken, publicToken))
    .limit(1);
  return rows[0] ?? null;
}

export async function getQuotesForHandyman(handymanId: number) {
  const db = await getDb();
  return db
    .select()
    .from(quotes)
    .where(eq(quotes.handymanId, handymanId))
    .orderBy(desc(quotes.updatedAt));
}

type EditableQuoteFields = Pick<
  InsertQuote,
  | "homeownerName"
  | "homeownerEmail"
  | "homeownerPhone"
  | "address"
  | "title"
  | "scope"
  | "lineItems"
  | "customerNote"
  | "terms"
  | "subtotal"
  | "taxRate"
  | "taxAmount"
  | "totalAmount"
  | "stripePaymentIntentId"
  | "expiresAt"
>;

export async function updateQuote(id: number, data: Partial<EditableQuoteFields>) {
  const db = await getDb();
  await db
    .update(quotes)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(quotes.id, id));
}

export type QuoteStatus =
  | "draft"
  | "sent"
  | "viewed"
  | "approved"
  | "declined"
  | "expired"
  | "payment_pending"
  | "paid"
  | "completed"
  | "cancelled"
  | "payment_failed";

export async function updateQuoteStatus(id: number, status: QuoteStatus) {
  const db = await getDb();
  const now = new Date();
  await db
    .update(quotes)
    .set({
      status,
      ...(status === "sent" ? { sentAt: now } : {}),
      ...(status === "viewed" ? { viewedAt: now } : {}),
      ...(status === "approved" ? { approvedAt: now } : {}),
      ...(status === "declined" ? { declinedAt: now } : {}),
      ...(status === "paid" ? { paidAt: now } : {}),
      ...(status === "completed" ? { completedAt: now } : {}),
      updatedAt: now,
    })
    .where(eq(quotes.id, id));
}

export async function expireQuoteIfNeeded(
  quote: Pick<typeof quotes.$inferSelect, "id" | "handymanId" | "referralJobId" | "status" | "expiresAt">
) {
  // Quote acceptance preserves the agreed price while payment is being reconciled.
  const terminalStatuses = new Set(["draft", "declined", "cancelled", "paid", "completed", "approved", "payment_pending", "payment_failed"]);
  const isExpired = quote.status === "expired";
  const isPastDue =
    !!quote.expiresAt &&
    quote.expiresAt.getTime() < Date.now() &&
    !terminalStatuses.has(quote.status);

  if (!isExpired && !isPastDue) return false;

  let latestLinkedQuoteId: number | null = null;
  if (quote.referralJobId) {
    const linkedQuotes = await getQuotesForHandyman(quote.handymanId);
    const latestLinkedQuote = linkedQuotes
      .filter((candidate) => candidate.referralJobId === quote.referralJobId)
      .sort((a, b) => {
        const createdDifference = b.createdAt.getTime() - a.createdAt.getTime();
        return createdDifference || b.id - a.id;
      })[0];
    latestLinkedQuoteId = latestLinkedQuote?.id ?? null;
  }

  if (!isExpired) await updateQuoteStatus(quote.id, "expired");

  if (quote.referralJobId && latestLinkedQuoteId === quote.id) {
    const referralJob = await getReferralJobById(quote.referralJobId);
    if (
      referralJob &&
      referralJob.status !== "accepted" &&
      !["declined", "cancelled", "completed", "in_progress"].includes(referralJob.status)
    ) {
      await updateReferralJobStatus(referralJob.id, "accepted");
    }
  }

  return true;
}

export async function expireExpiredQuotesForHandyman(handymanId: number) {
  const quotesForHandyman = await getQuotesForHandyman(handymanId);
  for (const quote of quotesForHandyman) {
    await expireQuoteIfNeeded(quote);
  }
  return getQuotesForHandyman(handymanId);
}

// ─── Jobs ─────────────────────────────────────────────────────────────────────
export async function createJob(data: Omit<InsertJob, "photos"> & { photos?: string[] | null }, queueMatching = false) {
  const db = await getDb();
  return db.transaction(async tx=>{
    const [result] = await tx.insert(jobs).values({...data,photos:stringifyPhotos(data.photos)});
    const id=Number(result.insertId);
    if(!Number.isSafeInteger(id)||id<=0)throw new Error("Job was not saved.");
    if(queueMatching) await tx.insert(jobMatchRuns).values({jobId:id});
    return id;
  });
}

export async function getJobById(id: number) {
  const db = await getDb();
  const rows = await db.select().from(jobs).where(eq(jobs.id, id)).limit(1);
  return rows[0] ? normalizeJob(rows[0]) : null;
}

export async function getJobsByHomeowner(homeownerId: number) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(jobs)
    .where(eq(jobs.homeownerId, homeownerId))
    .orderBy(desc(jobs.updatedAt));

  return rows.map(normalizeJob);
}

export async function getOpenJobs(limit = 20, offset = 0, category?: string, professionalId?: number) {
  const db = await getDb();

  const visible = professionalId ? or(isNull(jobs.requestedHandymanId),eq(jobs.requestedHandymanId,professionalId)) : isNull(jobs.requestedHandymanId);
  if (category) {
    const rows = await db
      .select()
      .from(jobs)
      .where(and(eq(jobs.status, "open"), eq(jobs.category, category),visible))
      .orderBy(desc(jobs.createdAt))
      .limit(limit)
      .offset(offset);

    return rows.map(normalizeJob);
  }

  const rows = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.status, "open"),visible))
    .orderBy(desc(jobs.createdAt))
    .limit(limit)
    .offset(offset);

  return rows.map(normalizeJob);
}

export async function getJobsForHandyman(handymanId: number) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(jobs)
    .where(eq(jobs.selectedHandymanId, handymanId))
    .orderBy(desc(jobs.updatedAt));

  return rows.map(normalizeJob);
}

export async function getAllJobsForAdmin() {
  const db = await getDb();

  const rows = await db
    .select({
      id: jobs.id,
      homeownerId: jobs.homeownerId,
      title: jobs.title,
      description: jobs.description,
      category: jobs.category,
      location: jobs.location,
      photos: jobs.photos,
      budgetMin: jobs.budgetMin,
      budgetMax: jobs.budgetMax,
      timingPreference: jobs.timingPreference,
      preferredStartDate: jobs.preferredStartDate,
      preferredEndDate: jobs.preferredEndDate,
      status: jobs.status,
      selectedHandymanId: jobs.selectedHandymanId,
      selectedBidId: jobs.selectedBidId,
      cancelReason: jobs.cancelReason,
      cancelDetails: jobs.cancelDetails,
      cancelledAt: jobs.cancelledAt,
      createdAt: jobs.createdAt,
      updatedAt: jobs.updatedAt,
      expiresAt: jobs.expiresAt,
      homeownerName: users.name,
      homeownerEmail: users.email,
      homeownerPhone: users.phoneNumber,
    })
    .from(jobs)
    .leftJoin(users, eq(jobs.homeownerId, users.id))
    .orderBy(desc(jobs.updatedAt));

  const jobIds = rows.map((row) => row.id);

  const bidRows =
    jobIds.length > 0
      ? await db
          .select({
            id: bids.id,
            jobId: bids.jobId,
            status: bids.status,
          })
          .from(bids)
          .where(inArray(bids.jobId, jobIds))
      : [];

  const bidCountByJobId = bidRows.reduce<Record<number, number>>((acc, bid) => {
    acc[bid.jobId] = (acc[bid.jobId] ?? 0) + 1;
    return acc;
  }, {});

  const pendingBidCountByJobId = bidRows.reduce<Record<number, number>>((acc, bid) => {
    if (bid.status === "pending") {
      acc[bid.jobId] = (acc[bid.jobId] ?? 0) + 1;
    }

    return acc;
  }, {});

  return rows.map((row) => ({
    ...row,
    photos: parsePhotos(row.photos),
    bidCount: bidCountByJobId[row.id] ?? 0,
    pendingBidCount: pendingBidCountByJobId[row.id] ?? 0,
  }));
}

export async function updateJob(
  id: number,
  data: Partial<Omit<InsertJob, "photos">> & { photos?: string[] | null }
) {
  const db = await getDb();
  const updateData: any = {
    ...data,
    updatedAt: new Date(),
  };

  if ("photos" in data) {
    updateData.photos = stringifyPhotos(data.photos);
  }

  await db.update(jobs).set(updateData).where(eq(jobs.id, id));
}

export async function updateJobStatus(
  jobId: number,
  status: "open" | "awaiting_payment" | "in_progress" | "completed" | "disputed" | "cancelled",
  extra?: Partial<Omit<InsertJob, "photos">> & { photos?: string[] | null }
) {
  const db = await getDb();
  const updateData: any = {
    status,
    ...(extra ?? {}),
    updatedAt: new Date(),
  };

  if (extra && "photos" in extra) {
    updateData.photos = stringifyPhotos(extra.photos);
  }

  await db.update(jobs).set(updateData).where(eq(jobs.id, jobId));
}

export async function cancelJobWithReason(
  jobId: number,
  data: {
    reason: string;
    details?: string | null;
  }
) {
  const db = await getDb();

  await db
    .update(jobs)
    .set({
      status: "cancelled",
      cancelReason: data.reason,
      cancelDetails: data.details ?? null,
      cancelledAt: new Date(),
      updatedAt: new Date(),
    } as any)
    .where(eq(jobs.id, jobId));
}

// ─── Stale Job Maintenance ─────────────────────────────────────────────────────
// Stale jobs are soft-archived as cancelled/system_expired so all bid/message
// history remains available to Admin. No job rows are deleted by this workflow.
export async function getOpenJobsForStaleMaintenance() {
  const db = await getDb();

  const rows = await db
    .select()
    .from(jobs)
    .where(
      and(
        eq(jobs.status, "open"),
        isNull(jobs.selectedBidId),
        isNull(jobs.selectedHandymanId)
      )
    )
    .orderBy(desc(jobs.createdAt));

  return rows.map(normalizeJob);
}

export async function archiveJobAsSystemExpired(jobId: number) {
  const db = await getDb();
  const now = new Date();

  const currentRows = await db
    .select({
      id: jobs.id,
      status: jobs.status,
      selectedBidId: jobs.selectedBidId,
      selectedHandymanId: jobs.selectedHandymanId,
    })
    .from(jobs)
    .where(eq(jobs.id, jobId))
    .limit(1);

  const current = currentRows[0] ?? null;

  if (
    !current ||
    current.status !== "open" ||
    current.selectedBidId ||
    current.selectedHandymanId
  ) {
    return { archived: false };
  }

  await db.transaction(async (tx) => {
    // A stale-job archive is not a handyman rejection. Cancel pending bids so
    // they remain in history without being treated as lost bids.
    await tx
      .update(bids)
      .set({
        status: "cancelled",
        updatedAt: now,
      })
      .where(and(eq(bids.jobId, jobId), eq(bids.status, "pending")));

    await tx
      .update(jobs)
      .set({
        status: "cancelled",
        cancelReason: "system_expired",
        cancelDetails: "Automatically archived after the homeowner did not keep the job active.",
        cancelledAt: now,
        updatedAt: now,
      } as any)
      .where(and(eq(jobs.id, jobId), eq(jobs.status, "open")));
  });

  return { archived: true, archivedAt: now };
}

export async function hasJobSystemNotification(params: {
  userId: number;
  jobId: number;
  title: string;
  since?: Date | null;
}) {
  const db = await getDb();

  const conditions = [
    eq(notifications.userId, params.userId),
    eq(notifications.type, "system"),
    eq(notifications.link, `/jobs/${params.jobId}`),
    eq(notifications.title, params.title),
  ];

  if (params.since) {
    conditions.push(gt(notifications.createdAt, params.since));
  }

  const rows = await db
    .select({ id: notifications.id })
    .from(notifications)
    .where(and(...conditions))
    .limit(1);

  return rows.length > 0;
}

type BidReminderNumber = 1 | 2 | 3;

function getBidReminderSentField(reminderNumber: BidReminderNumber) {
  switch (reminderNumber) {
    case 1:
      return "bidReminder1SentAt";
    case 2:
      return "bidReminder2SentAt";
    case 3:
      return "bidReminder3SentAt";
  }
}

export async function markBidReminderSent(jobId: number, reminderNumber: BidReminderNumber = 1) {
  const db = await getDb();
  const now = new Date();
  const sentField = getBidReminderSentField(reminderNumber);

  const updateData: any = {
    [sentField]: now,
    lastBidReminderCheckedAt: now,
    updatedAt: now,
  };

  // Keep the old single-reminder column populated for compatibility with older admin/data views.
  if (reminderNumber === 1) {
    updateData.bidReminderSentAt = now;
  }

  await db.update(jobs).set(updateData).where(eq(jobs.id, jobId));
}

export async function markBidReminderChecked(jobId: number) {
  const db = await getDb();

  await db
    .update(jobs)
    .set({
      lastBidReminderCheckedAt: new Date(),
      updatedAt: new Date(),
    } as any)
    .where(eq(jobs.id, jobId));
}

export async function getOpenJobsWithPendingBidsForReminder() {
  const db = await getDb();

  const openJobs = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.status, "open"), isNull(jobs.selectedBidId), isNull(jobs.selectedHandymanId)))
    .orderBy(desc(jobs.updatedAt));

  const jobsWithBids = [];

  for (const job of openJobs) {
    const pendingBids = await db
      .select()
      .from(bids)
      .where(and(eq(bids.jobId, job.id), eq(bids.status, "pending")))
      .orderBy(desc(bids.createdAt));

    if (pendingBids.length > 0) {
      const latestBid = pendingBids[0] ?? null;
      const firstBid = pendingBids[pendingBids.length - 1] ?? null;

      jobsWithBids.push({
        ...normalizeJob(job),
        pendingBids,
        pendingBidCount: pendingBids.length,
        firstBidAt: firstBid?.createdAt ?? null,
        latestBidAt: latestBid?.createdAt ?? null,
      });
    }
  }

  return jobsWithBids;
}

export async function markPaymentReminderSent(jobId: number) {
  const db = await getDb();
  const now = new Date();

  await db
    .update(jobs)
    .set({
      paymentReminderSentAt: now,
      lastPaymentReminderCheckedAt: now,
      updatedAt: now,
    } as any)
    .where(eq(jobs.id, jobId));
}

export async function markPaymentReminderChecked(jobId: number) {
  const db = await getDb();

  await db
    .update(jobs)
    .set({
      lastPaymentReminderCheckedAt: new Date(),
      updatedAt: new Date(),
    } as any)
    .where(eq(jobs.id, jobId));
}

export async function getAwaitingPaymentJobsForReminder() {
  const db = await getDb();

  const awaitingPaymentJobs = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.status, "awaiting_payment"), isNull(jobs.paymentReminderSentAt)))
    .orderBy(desc(jobs.updatedAt));

  const jobsToRemind = [];

  for (const job of awaitingPaymentJobs) {
    const paymentRows = await db
      .select()
      .from(payments)
      .where(eq(payments.jobId, job.id))
      .limit(1);

    const payment = paymentRows[0] ?? null;

    if (!payment || payment.status === "completed" || payment.status === "refunded") {
      continue;
    }

    const acceptedBid = job.selectedBidId ? await getBidById(job.selectedBidId) : null;

    jobsToRemind.push({
      ...normalizeJob(job),
      payment,
      acceptedBid,
      acceptedAt: payment.createdAt ?? acceptedBid?.updatedAt ?? job.updatedAt,
    });
  }

  return jobsToRemind;
}

export async function deleteJobById(jobId: number) {
  const db = await getDb();
  await db.delete(jobs).where(eq(jobs.id, jobId));
}

export async function adminDeleteJobById(jobId: number) {
  const db = await getDb();

  const relatedSupportTickets = await db
    .select({ id: supportTickets.id })
    .from(supportTickets)
    .where(eq(supportTickets.jobId, jobId));

  const supportTicketIds = relatedSupportTickets.map((ticket) => ticket.id);

  if (supportTicketIds.length > 0) {
    await db
      .delete(supportTicketMessages)
      .where(inArray(supportTicketMessages.ticketId, supportTicketIds));
  }

  await db.delete(supportTickets).where(eq(supportTickets.jobId, jobId));
  await db.delete(messages).where(eq(messages.jobId, jobId));
  await db.delete(bids).where(eq(bids.jobId, jobId));
  await db.delete(reviews).where(eq(reviews.jobId, jobId));
  await db.delete(disputes).where(eq(disputes.jobId, jobId));
  await db.delete(reports).where(eq(reports.jobId, jobId));
  await db.delete(payments).where(eq(payments.jobId, jobId));
  await db.delete(notifications).where(eq(notifications.link, `/jobs/${jobId}`));
  await db.delete(jobs).where(eq(jobs.id, jobId));
}

// ─── Bids ─────────────────────────────────────────────────────────────────────
export async function createBid(data: InsertBid) {
  const db = await getDb();
  const result = await db.insert(bids).values(data);
  return Number((result as any).insertId);
}

export async function getBidById(id: number) {
  const db = await getDb();
  const rows = await db.select().from(bids).where(eq(bids.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getBidsForJob(jobId: number) {
  const db = await getDb();
  return db.select().from(bids).where(eq(bids.jobId, jobId)).orderBy(desc(bids.createdAt));
}

export async function getBidsForHandyman(handymanId: number) {
  const db = await getDb();
  return db
    .select()
    .from(bids)
    .where(eq(bids.handymanId, handymanId))
    .orderBy(desc(bids.createdAt));
}

export async function updateBidStatus(
  bidId: number,
  status: "pending" | "accepted" | "rejected" | "cancelled"
) {
  const db = await getDb();
  await db
    .update(bids)
    .set({
      status,
      updatedAt: new Date(),
    })
    .where(eq(bids.id, bidId));
}

export async function rejectOtherBids(jobId: number, acceptedBidId: number) {
  const db = await getDb();
  const otherBids = await db.select().from(bids).where(eq(bids.jobId, jobId));
  const rejectIds = otherBids.filter((b) => b.id !== acceptedBidId).map((b) => b.id);

  if (rejectIds.length > 0) {
    await db
      .update(bids)
      .set({
        status: "rejected",
        updatedAt: new Date(),
      })
      .where(inArray(bids.id, rejectIds));
  }
}

// ─── Payments ─────────────────────────────────────────────────────────────────
export async function createPayment(data: InsertPayment) {
  const db = await getDb();
  const result = await db.insert(payments).values(data);
  return Number((result as any).insertId);
}

export async function getPaymentByJob(jobId: number) {
  const db = await getDb();
  const rows = await db.select().from(payments).where(eq(payments.jobId, jobId)).limit(1);
  return rows[0] ?? null;
}

export async function getPaymentsByHandyman(handymanId: number) {
  const db = await getDb();
  return db
    .select()
    .from(payments)
    .where(eq(payments.handymanId, handymanId))
    .orderBy(desc(payments.createdAt));
}

export async function updatePayment(paymentId: number, data: Partial<InsertPayment>) {
  const db = await getDb();
  await db
    .update(payments)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(eq(payments.id, paymentId));
}

export async function updatePaymentByJob(jobId: number, data: Partial<InsertPayment>) {
  const db = await getDb();

  await db
    .update(payments)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(eq(payments.jobId, jobId));
}

// ─── Payout Requests ──────────────────────────────────────────────────────────
export async function createPayoutRequest(data: InsertPayoutRequest) {
  const db = await getDb();
  const result = await db.insert(payoutRequests).values(data);
  return Number((result as any).insertId);
}

export async function getPayoutRequestById(id: number) {
  const db = await getDb();
  const rows = await db.select().from(payoutRequests).where(eq(payoutRequests.id, id)).limit(1);
  return rows[0] ?? null;
}

export async function getPayoutRequestsByHandyman(handymanId: number) {
  const db = await getDb();
  return db
    .select()
    .from(payoutRequests)
    .where(eq(payoutRequests.handymanId, handymanId))
    .orderBy(desc(payoutRequests.createdAt));
}

export async function getAllPayoutRequests() {
  const db = await getDb();
  return db.select().from(payoutRequests).orderBy(desc(payoutRequests.createdAt));
}

export async function updatePayoutRequest(
  payoutRequestId: number,
  data: Partial<InsertPayoutRequest>
) {
  const db = await getDb();
  await db
    .update(payoutRequests)
    .set({
      ...data,
      updatedAt: new Date(),
    })
    .where(eq(payoutRequests.id, payoutRequestId));
}

export async function getHandymanPayoutSummary(handymanId: number) {
  const completedPayments = await getPaymentsByHandyman(handymanId);
  const handymanQuotes = await getQuotesForHandyman(handymanId);
  const completedQuotes = handymanQuotes.filter((quote) => quote.status === "completed");
  const requests = await getPayoutRequestsByHandyman(handymanId);

  const paymentEarnings = completedPayments.reduce((sum, payment) => {
    if (payment.status !== "completed") return sum;
    return sum + parseFloat(payment.handymanPayout);
  }, 0);

  // Quote payments become withdrawable only after the work is marked complete.
  // The handyman receives the customer total less SaskHandy's saved platform fee.
  const quoteEarnings = completedQuotes.reduce((sum, quote) => {
    const totalAmount = Number.parseFloat(quote.totalAmount);
    const platformFeeAmount = Number.parseFloat(quote.platformFeeAmount);
    return sum + Math.max(totalAmount - platformFeeAmount, 0);
  }, 0);

  const completedEarnings = paymentEarnings + quoteEarnings;

  const pendingPayouts = requests.reduce((sum, request) => {
    if (request.status !== "pending") return sum;
    return sum + parseFloat(request.amount);
  }, 0);

  const paidPayouts = requests.reduce((sum, request) => {
    if (request.status !== "paid") return sum;
    return sum + parseFloat(request.amount);
  }, 0);

  const availableBalance = Math.max(completedEarnings - pendingPayouts - paidPayouts, 0);

  return {
    completedEarnings: completedEarnings.toFixed(2),
    pendingPayouts: pendingPayouts.toFixed(2),
    paidPayouts: paidPayouts.toFixed(2),
    availableBalance: availableBalance.toFixed(2),
    payoutRequests: requests,
    completedPayments,
    completedQuotes,
    quoteEarnings: quoteEarnings.toFixed(2),
  };
}

// ─── Notifications ────────────────────────────────────────────────────────────
export async function createNotification(data: InsertNotification) {
  const db = await getDb();
  const result = await db.insert(notifications).values(data);
  return Number((result as any).insertId);
}

export async function getNotificationsForUser(userId: number, limit = 20) {
  const db = await getDb();

  return db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, userId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function getUnreadNotificationCount(userId: number) {
  const db = await getDb();

  const rows = await db
    .select({
      count: sql<number>`COUNT(*)`,
    })
    .from(notifications)
    .where(and(eq(notifications.userId, userId), eq(notifications.read, false)));

  return Number(rows[0]?.count ?? 0);
}

export async function markNotificationRead(notificationId: number, userId: number) {
  const db = await getDb();

  await db
    .update(notifications)
    .set({
      read: true,
      updatedAt: new Date(),
    })
    .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)));
}

export async function markAllNotificationsRead(userId: number) {
  const db = await getDb();

  await db
    .update(notifications)
    .set({
      read: true,
      updatedAt: new Date(),
    })
    .where(eq(notifications.userId, userId));
}

// ─── Reviews ──────────────────────────────────────────────────────────────────
export async function createReview(data: InsertReview) {
  const db = await getDb();
  const result = await db.insert(reviews).values(data);
  return Number((result as any).insertId);
}

export async function getReviewsForUser(userId: number) {
  const db = await getDb();
  return db
    .select()
    .from(reviews)
    .where(eq(reviews.revieweeId, userId))
    .orderBy(desc(reviews.createdAt));
}

export async function getReviewForJob(jobId: number, reviewerId: number) {
  const db = await getDb();
  const rows = await db
    .select()
    .from(reviews)
    .where(and(eq(reviews.jobId, jobId), eq(reviews.reviewerId, reviewerId)))
    .limit(1);

  return rows[0] ?? null;
}

// ─── Disputes ─────────────────────────────────────────────────────────────────
export async function createDispute(data: InsertDispute) {
  const db = await getDb();
  const result = await db.insert(disputes).values(data);
  return Number((result as any).insertId);
}

export async function getDisputeByJob(jobId: number) {
  const db = await getDb();
  const rows = await db.select().from(disputes).where(eq(disputes.jobId, jobId)).limit(1);
  return rows[0] ?? null;
}

export async function getAllDisputes() {
  const db = await getDb();
  return db.select().from(disputes).orderBy(desc(disputes.updatedAt));
}

export async function resolveDispute(
  disputeId: number,
  status: "resolved_release" | "resolved_refund",
  adminNotes: string
) {
  const db = await getDb();
  await db
    .update(disputes)
    .set({
      status,
      adminNotes,
      resolvedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(disputes.id, disputeId));
}

// ─── Reports / Safety Flags ───────────────────────────────────────────────────
export async function createReport(data: InsertReport) {
  const db = await getDb();
  const result = await db.insert(reports).values(data);
  return Number((result as any).insertId);
}

export async function getAllReports() {
  const db = await getDb();
  return db.select().from(reports).orderBy(desc(reports.createdAt));
}

export async function getReportsForUser(userId: number) {
  const db = await getDb();

  return db
    .select()
    .from(reports)
    .where(eq(reports.reportedUserId, userId))
    .orderBy(desc(reports.createdAt));
}

export async function updateReportStatus(
  reportId: number,
  data: {
    status: "open" | "reviewing" | "resolved" | "dismissed";
    adminNotes?: string | null;
  }
) {
  const db = await getDb();

  await db
    .update(reports)
    .set({
      status: data.status,
      adminNotes: data.adminNotes ?? null,
      resolvedAt:
        data.status === "resolved" || data.status === "dismissed" ? new Date() : null,
      updatedAt: new Date(),
    })
    .where(eq(reports.id, reportId));
}

export { supportTickets, supportTicketMessages };
