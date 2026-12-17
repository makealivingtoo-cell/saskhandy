import {smsUpgradeEnabled,claimCommunication,finishCommunication,releaseCommunication} from "./smsLedger";
import {confirmJobPosted} from "./communicationFollowups";
import {smsAdminRouter} from "./smsAdminRouter";
import {accountAdminRouter} from "./accountAdminRouter";
import {externalJobAdminRouter} from "./externalJobAdminRouter";
import {commissionRouter} from "./commissionRouter";
import {externalJobCompletions} from "../drizzle/schema";
import {accountManagementEnabled} from "./accountAccess";
import {accountCanAcquireWork,restrictedAccountIds} from "./accountAccess";
import {getDb} from "./db";
import {payments as bookingPayments, notifications as bookingNotifications, jobs as bookingJobs, bids as bookingBids, jobAppointments as bookingAppointments} from "../drizzle/schema";
import {and,eq,lte,gt,isNull,or,sql,asc} from "drizzle-orm";
import {serviceWorkflowsRouter,acceptMarketplaceQuote} from "./serviceWorkflows";
import { refundRouter,finalizeSecuredJob,openJobDispute } from "./refundRouter";
import { ensureDirectRequest,localPriceGuidance } from "./directRequests";
import { canSeeDirectedJob } from "../shared/requestPolicy";
import { matchesIntent } from "../shared/paymentIntegrity";
import { reconcilePayment } from "./paymentReconciliation";
import { retrievePaymentIntent } from "./stripe";
import { publicProfessional } from "../shared/publicProfessional";
import { appointmentRouter } from "./appointmentRouter";
import { myHomeRouter } from "./myHomeRouter";
import { proToolsRouter } from "./proToolsRouter";
import { instantBookingRouter } from "./instantBookingRouter";
import { matchingEnabled, getMatchingStatus, getMatchingHealth } from "./jobMatchingWorker";
import { validJobBudget } from "../shared/jobBudget";
import { eligibleForJobInvitation } from "../shared/jobMatching";
import { TRPCError } from "@trpc/server";
import { stripeRouter } from "./stripeRouter";
import { stripe } from "./stripe";
import {
  createMessage,
  getMessagesForBid,
  getMessagesForJob,
  markMessageAsRead,
  getUnreadCount,
  getUnreadCountForBid,
} from "./db-messages";
import {
  getJobWorkReview,
  markJobChangesRequested,
  markJobWorkReady,
} from "./db-work-reviews";
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendNewBidEmail,
  sendBidAcceptedEmail,
  sendPaymentReceivedEmail,
  sendNewMessageEmail,
  sendJobCompletedEmail,
  sendPayoutPaidEmail,
  sendPayoutRejectedEmail,
  sendDisputeOpenedEmail,
  sendDisputeResolvedEmail,
  sendNewJobPostedEmail,
  sendTwoFactorCodeEmail,
} from "./email";
import { syncUserToBrevo } from "./brevo";
import {
  normalizePhoneNumber,
  sendNewBidSms,
  sendNewMessageSms,
  sendPaymentNeededSms,
  sendPaymentReceivedSms,
  sendTransactionalSms,
} from "./sms";
import { z } from "zod";
import { randomBytes, randomInt, scryptSync, timingSafeEqual } from "crypto";
import {
  adminDeleteJobById,
  cancelJobWithReason,
  createReferralJob,
  ReferralEligibilityError,
  getReferralWorkflowEvents,
  addReferralWorkflowEvent,
  createBid,
  createDispute,
  createEmailVerificationToken,
  createHandymanProfile,
  createJob,
  createLocalUser,
  createNotification,
  createReport,
  createPasswordResetToken,
  createPayment,
  createQuote,
  deleteQuote,
  createPayoutRequest,
  createReview,
  createTwoFactorCode,
  deleteEmailVerificationTokenById,
  deleteEmailVerificationTokensForUser,
  deleteJobById,
  deletePasswordResetTokensForUser,
  deleteTwoFactorCodesForUser,
  deleteUserById,
  getAccountDeletionBlockers,
  anonymizeUserAccount,
  getAllDisputes,
  getAllHandymanProfiles,
  getAllJobsForAdmin,
  getAllPayoutRequests,
  getAllReports,
  getAllReferralJobsForAdmin,
  getAllUsers,
  getBidById,
  getBidsForHandyman,
  getBidsForJob,
  getDisputeByJob,
  getHandymanPayoutSummary,
  getHandymanProfile,
  getHandymanProfilesForAdmin,
  getJobById,
  getReferralJobById,
  getReferralJobsForHandyman,
  getJobsByHomeowner,
  getJobsForHandyman,
  getNotificationsForUser,
  getOpenJobs,
  getPaymentByJob,
  getQuoteById,
  getQuoteByPublicToken,
  getQuotesForHandyman,
  expireQuoteIfNeeded,
  expireExpiredQuotesForHandyman,
  getPayoutRequestById,
  getPayoutRequestsByHandyman,
  getReviewForJob,
  getReviewsForUser,
  getUnreadNotificationCount,
  getUserByEmail,
  getUserById,
  getValidEmailVerificationToken,
  getValidPasswordResetToken,
  getValidTwoFactorCode,
  markAllNotificationsRead,
  markNotificationRead,
  markPasswordResetTokenUsed,
  markTwoFactorCodeUsed,
  markUserEmailVerified,
  recalculateHandymanRating,
  rejectOtherBids,
  resolveDispute,
  setHandymanCriminalRecordCheckStatus,
  setHandymanIdentityVerification,
  setHandymanInsuranceVerification,
  setHandymanTradeLicenseVerification,
  updateReportStatus,
  updateBidStatus,
  updateHandymanProfile,
  updateJob,
  updateJobStatus,
  updateReferralJobStatus,
  updateQuoteStatus,
  updatePayment,
  updatePayoutRequest,
  updateUserPassword,
  updateUserType,
  upsertUser,
} from "./db";
import {
  addSupportTicketMessage,
  createSupportTicket,
  getAllSupportTickets,
  getSupportTicketById,
  getSupportTicketMessages,
  getSupportTicketsForUser,
  updateSupportTicketStatus,
} from "./db-support";
import { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";
import {
  formatJobTiming,
  JOB_TIMING_PREFERENCE_VALUES,
  type JobTimingPreference,
} from "@shared/constants";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { sdk } from "./_core/sdk";

const JOB_CATEGORIES = [
  "General Helper",
  "Plumbing",
  "Electrical",
  "Carpentry",
  "Painting",
  "HVAC",
  "Landscaping",
  "Cleaning",
  "Drywall",
  "Roofing",
] as const;

const TERMS_VERSION = "2026-04-11";
const PRIVACY_VERSION = "2026-04-11";

const OPEN_JOB_STALE_DAYS = 28;
const SYSTEM_EXPIRED_REASON = "system_expired";

type JobTimingInput = {
  timingPreference?: JobTimingPreference | null;
  preferredStartDate?: string | null;
  preferredEndDate?: string | null;
};

function isValidIsoDate(value: string) {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function getCurrentReginaDate() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Regina",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function validateJobTiming(input: JobTimingInput, ctx: z.RefinementCtx) {
  const hasStartDate = Boolean(input.preferredStartDate);
  const hasEndDate = Boolean(input.preferredEndDate);

  if (input.timingPreference === "date_range") {
    if (!hasStartDate || !hasEndDate) {
      ctx.addIssue({
        code: "custom",
        message: "Choose both the first and last date for the job window.",
        path: [hasStartDate ? "preferredEndDate" : "preferredStartDate"],
      });
      return;
    }

    if (!isValidIsoDate(input.preferredStartDate!) || !isValidIsoDate(input.preferredEndDate!)) {
      ctx.addIssue({
        code: "custom",
        message: "Enter valid dates for the job window.",
        path: ["preferredStartDate"],
      });
      return;
    }

    if (input.preferredStartDate! < getCurrentReginaDate()) {
      ctx.addIssue({
        code: "custom",
        message: "The start date must be today or later.",
        path: ["preferredStartDate"],
      });
      return;
    }

    if (input.preferredStartDate! > input.preferredEndDate!) {
      ctx.addIssue({
        code: "custom",
        message: "The end date must be the same as or later than the start date.",
        path: ["preferredEndDate"],
      });
    }
    return;
  }

  if (hasStartDate || hasEndDate) {
    ctx.addIssue({
      code: "custom",
      message: "Choose a date range before entering specific dates.",
      path: ["timingPreference"],
    });
  }
}

function getFreshJobExpiryDate(days = OPEN_JOB_STALE_DAYS) {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + days);
  return expiresAt;
}

function isSystemExpiredJob(job: { status?: string | null; cancelReason?: string | null } | null | undefined) {
  return job?.status === "cancelled" && job?.cancelReason === SYSTEM_EXPIRED_REASON;
}

const restrictedContactPattern =
  /(\+?\d[\d\s().-]{7,}\d)|([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})|(whatsapp|text me|call me|phone number|phone #|email me|e-transfer|etransfer|cash only|pay cash|outside saskhandy)/i;

function containsRestrictedContactInfo(value?: string | null) {
  if (!value) return false;
  return restrictedContactPattern.test(value);
}

function throwRestrictedContactError() {
  throw new TRPCError({
    code: "BAD_REQUEST",
    message:
      "Please keep contact details and payment communication inside SaskHandy for safety and payment protection.",
  });
}

function parseProfileCategories(value?: string | null): string[] {
  if (!value) return [];

  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter(Boolean).map(String) : [];
  } catch {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
}

function isHandymanProfileComplete(params: {
  userName?: string | null;
  profile?: any | null;
}) {
  const profile = params.profile;
  const categories = parseProfileCategories(profile?.categories);

  const missingFields: string[] = [];

  if (!params.userName || params.userName.trim().length < 2) {
    missingFields.push("full name");
  }

  if (!profile?.profileImageUrl) {
    missingFields.push("profile photo");
  }

  if (!profile?.bio || profile.bio.trim().length < 25) {
    missingFields.push("short bio");
  }

  if (categories.length < 1) {
    missingFields.push("skills");
  }

  if (!getProfileIdentityChecked(profile)) {
    missingFields.push("ID name match approval");
  }

  return {
    isComplete: missingFields.length === 0,
    missingFields,
    categories,
  };
}

function getProfileIdentityChecked(profile: any | null | undefined) {
  return (
    profile?.identityChecked === true ||
    profile?.idNameMatched === true ||
    profile?.identityVerificationStatus === "approved" ||
    profile?.idVerificationStatus === "approved"
  );
}

function buildHandymanBidTrustFields(params: {
  bid: any;
  user: any | null;
  profile: any | null;
}) {
  const categories = parseProfileCategories(params.profile?.categories);

  return {
    ...params.bid,
    handymanName: params.user?.name,
    handymanRating: params.profile?.rating,
    handymanTotalJobs: params.profile?.totalJobs ?? 0,
    handymanReviewCount: params.profile?.reviewCount ?? params.profile?.totalReviews ?? 0,
    handymanInsuranceVerified: params.profile?.insuranceVerified ?? false,
    handymanProfileImageUrl: params.profile?.profileImageUrl ?? null,
    handymanBio: params.profile?.bio ?? null,
    handymanServiceArea: params.profile?.serviceArea ?? null,
    handymanExternalGoogleReviewsUrl: params.profile?.externalGoogleReviewsUrl ?? null,
    handymanExternalFacebookReviewsUrl: params.profile?.externalFacebookReviewsUrl ?? null,
    handymanExternalWebsiteUrl: params.profile?.externalWebsiteUrl ?? null,
    handymanSkills: categories,
    handymanIdentityChecked: getProfileIdentityChecked(params.profile),
    handymanGoldShieldVerified:
      getProfileIdentityChecked(params.profile) &&
      params.profile?.criminalRecordCheckStatus === "reviewed",
    handymanCriminalRecordCheckReviewed:
      params.profile?.criminalRecordCheckStatus === "reviewed",
    handymanTradeLicenseVerified:
      params.profile?.tradeLicenseVerificationStatus === "approved",
    handymanTradeLicenseType: params.profile?.tradeLicenseType ?? null,
  };
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

const REFERRAL_MATCH_IGNORED_WORDS = new Set([
  "and", "are", "for", "from", "home", "house", "install", "installation",
  "job", "new", "of", "on", "project", "quote", "remove", "replace",
  "replacement", "repair", "service", "the", "to", "work",
]);

function normalizeReferralMatchText(value?: string | null) {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function referralWorkWords(...values: Array<string | null | undefined>) {
  return new Set(
    values
      .map(normalizeReferralMatchText)
      .join(" ")
      .split(/\s+/)
      .filter((word) => word.length >= 3 && !REFERRAL_MATCH_IGNORED_WORDS.has(word))
  );
}

function isLikelySameReferralWork(
  quote: { title: string; scope: string; address?: string | null },
  referral: { title: string; description: string; address?: string | null }
) {
  const quoteTitle = normalizeReferralMatchText(quote.title);
  const referralTitle = normalizeReferralMatchText(referral.title);
  const quoteWords = referralWorkWords(quote.title, quote.scope);
  const referralWords = referralWorkWords(referral.title, referral.description);
  const sharedWords = [...quoteWords].filter((word) => referralWords.has(word)).length;
  const overlap = sharedWords / Math.max(1, Math.min(quoteWords.size, referralWords.size));
  const quoteAddress = normalizeReferralMatchText(quote.address);
  const referralAddress = normalizeReferralMatchText(referral.address);
  const sameAddress = !!quoteAddress && quoteAddress === referralAddress;
  const titleMatch =
    quoteTitle.length >= 10 &&
    referralTitle.length >= 10 &&
    (quoteTitle === referralTitle || quoteTitle.includes(referralTitle) || referralTitle.includes(quoteTitle));

  return titleMatch || (sharedWords >= 2 && overlap >= 0.6) || (sameAddress && sharedWords >= 2 && overlap >= 0.5);
}

function normalizeRequiredPhoneNumber(phoneNumber: string) {
  const normalized = normalizePhoneNumber(phoneNumber);

  if (!normalized) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Please enter a valid phone number so SaskHandy can send important job updates.",
    });
  }

  return normalized;
}

function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;

  const derived = scryptSync(password, salt, 64);
  const hashBuffer = Buffer.from(hash, "hex");

  if (derived.length !== hashBuffer.length) return false;

  return timingSafeEqual(derived, hashBuffer);
}

async function safeSendEmail(label: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (error: any) {
    console.error(`[Email] ${label} failed:`, error?.message ?? error);
  }
}

async function safeSendSms(label: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (error: any) {
    console.error(`[SMS] ${label} failed:`, error?.message ?? error);
  }
}

async function safeSyncBrevo(label: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (error: any) {
    console.error(`[Brevo] ${label} failed:`, error?.message ?? error);
  }
}

async function safeGetUserByEmail(email: string) {
  try {
    return await getUserByEmail(email);
  } catch (error: any) {
    console.error("[Auth] getUserByEmail failed:", error?.message ?? error);
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Unable to process your request right now. Please try again shortly.",
    });
  }
}

async function safeGetUserById(userId: number) {
  try {
    return await getUserById(userId);
  } catch (error: any) {
    console.error("[Auth] getUserById failed:", error?.message ?? error);
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Unable to process your request right now. Please try again shortly.",
    });
  }
}

async function createAndSendVerification(user: {
  id: number;
  email: string | null;
  name: string | null;
}) {
  if (!user.email) {
    throw new Error("User email is missing");
  }

  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

  await deleteEmailVerificationTokensForUser(user.id);

  await createEmailVerificationToken({
    userId: user.id,
    email: user.email,
    token,
    expiresAt,
  });

  try {
    await sendVerificationEmail({
      to: user.email,
      name: user.name,
      token,
    });

    console.log("Verification email sent successfully to:", user.email);

    return {
      emailSent: true,
      token,
    };
  } catch (error: any) {
    console.error("Verification email failed.");
    console.error("Error message:", error?.message);
    console.error("Error code:", error?.code);
    console.error("Error command:", error?.command);
    console.error("Error response:", error?.response);
    console.error("Full error object:", error);

    return {
      emailSent: false,
      token,
    };
  }
}

async function createAndSendPasswordReset(user: {
  id: number;
  email: string | null;
  name: string | null;
}) {
  if (!user.email) {
    return { emailSent: false };
  }

  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

  await deletePasswordResetTokensForUser(user.id);

  await createPasswordResetToken({
    userId: user.id,
    email: user.email,
    token,
    expiresAt,
    usedAt: null,
  });

  try {
    await sendPasswordResetEmail({
      to: user.email,
      name: user.name,
      token,
    });

    return { emailSent: true };
  } catch (error: any) {
    console.error("Password reset email failed.");
    console.error("Error message:", error?.message);
    console.error("Error code:", error?.code);
    console.error("Error command:", error?.command);
    console.error("Error response:", error?.response);
    console.error("Full error object:", error);

    return { emailSent: false };
  }
}


function generateTwoFactorCode() {
  return randomInt(100000, 1000000).toString();
}

async function createSessionForUser(ctx: any, user: any) {
  if (!user.email) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Account email is missing.",
    });
  }

  await upsertUser({
    openId: user.openId,
    lastSignedIn: new Date(),
  } as any);

  const latestUser = await safeGetUserByEmail(user.email);

  if (!latestUser) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to refresh signed-in user",
    });
  }

  const sessionToken = await sdk.createSessionToken(latestUser.openId, {
    name: latestUser.name ?? "",
    expiresInMs: ONE_YEAR_MS,
  });

  const cookieOptions = getSessionCookieOptions(ctx.req);
  ctx.res.cookie(COOKIE_NAME, sessionToken, { ...cookieOptions, maxAge: ONE_YEAR_MS });

  return latestUser;
}

async function createAndSendAdminTwoFactorCode(user: {
  id: number;
  email: string | null;
  name: string | null;
}) {
  if (!user.email) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Admin account email is missing.",
    });
  }

  const code = generateTwoFactorCode();
  const challengeId = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  await deleteTwoFactorCodesForUser(user.id);

  await createTwoFactorCode({
    userId: user.id,
    email: user.email,
    challengeId,
    codeHash: hashPassword(code),
    expiresAt,
    usedAt: null,
  });

  await sendTwoFactorCodeEmail({
    to: user.email,
    name: user.name,
    code,
  });

  return { challengeId };
}

async function notifyUser(params: {
  userId: number;
  type:
    | "new_bid"
    | "bid_accepted"
    | "new_message"
    | "payment_received"
    | "job_completed"
    | "dispute_opened"
    | "dispute_resolved"
    | "payout_requested"
    | "payout_paid"
    | "payout_rejected"
    | "system";
  title: string;
  message: string;
  link?: string;
}) {
  await createNotification({
    userId: params.userId,
    type: params.type,
    title: params.title,
    message: params.message,
    link: params.link,
    read: false,
  });
}

async function releasePaymentToHandyman(params:{jobId:number;handymanId:number;fromDispute?:boolean}){return finalizeSecuredJob(params.jobId,params.handymanId,params.fromDispute);}

const authRouter = router({
  me: publicProcedure.query((opts) => opts.ctx.user),

  signUp: publicProcedure
    .input(
      z.object({
        name: z.string().min(2).max(120),
        email: z.string().email(),
        password: z.string().min(6).max(100),
        phoneNumber: z.string().min(10).max(30),
        smsConsent: z.boolean().default(false),
        userType: z.enum(["homeowner", "handyman"]),
        skills: z.array(z.enum(JOB_CATEGORIES)).default([]),
        agreeTerms: z.literal(true),
        agreePrivacy: z.literal(true),
        confirmAge: z.literal(true),
        marketingOptIn: z.boolean().default(false),
        termsVersion: z.string().min(1),
        privacyVersion: z.string().min(1),
      })
    )
    .mutation(async ({ input }) => {
      const email = normalizeEmail(input.email);
      const phoneNumber = normalizeRequiredPhoneNumber(input.phoneNumber);
      const existing = await safeGetUserByEmail(email);

      if (existing) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "An account with this email already exists",
        });
      }

      if (input.userType === "handyman" && input.skills.length < 1) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Please select at least one skill so we can match you with jobs.",
        });
      }

      const now = new Date();

      const user = await createLocalUser({
        name: input.name,
        email,
        passwordHash: hashPassword(input.password),
        userType: input.userType,
        termsVersionAccepted: input.termsVersion || TERMS_VERSION,
        privacyVersionAccepted: input.privacyVersion || PRIVACY_VERSION,
        termsAcceptedAt: now,
        privacyAcceptedAt: now,
        ageConfirmedAt: now,
        marketingOptIn: input.marketingOptIn,
        marketingOptInAt: input.marketingOptIn ? now : null,
        phoneNumber,
        smsConsent: input.smsConsent,
        smsConsentAt: input.smsConsent ? now : null,
        smsOptedOutAt: null,
      });

      if (input.userType === "handyman") {
        await createHandymanProfile({
          userId: user.id,
          categories: JSON.stringify(input.skills),
        });
      }

      if (user.email) {
        await safeSyncBrevo("signUp", () =>
          syncUserToBrevo({
            email: user.email!,
            name: user.name,
            userType: input.userType,
            marketingOptIn: input.marketingOptIn,
          })
        );
      }

      const verificationResult = await createAndSendVerification(user);

      return {
        success: true,
        user,
        verificationRequired: true,
        emailSent: verificationResult.emailSent,
      };
    }),

  verifyEmail: publicProcedure
    .input(z.object({ token: z.string().min(10) }))
    .mutation(async ({ input }) => {
      const verification = await getValidEmailVerificationToken(input.token);

      if (!verification) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This verification link is invalid or expired.",
        });
      }

      await markUserEmailVerified(verification.userId);
      await deleteEmailVerificationTokenById(verification.id);
      await deleteEmailVerificationTokensForUser(verification.userId);

      return { success: true };
    }),

  resendVerification: publicProcedure
    .input(z.object({ email: z.string().email() }))
    .mutation(async ({ input }) => {
      const email = normalizeEmail(input.email);
      const user = await safeGetUserByEmail(email);

      if (!user) {
        return { success: true, emailSent: false };
      }

      if (user.emailVerified) {
        return { success: true, emailSent: false };
      }

      const verificationResult = await createAndSendVerification(user);

      return {
        success: true,
        emailSent: verificationResult.emailSent,
      };
    }),

  requestPasswordReset: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
      })
    )
    .mutation(async ({ input }) => {
      const email = normalizeEmail(input.email);
      const user = await safeGetUserByEmail(email);

      if (!user || !user.passwordHash || !user.email) {
        return { success: true, emailSent: false };
      }

      const result = await createAndSendPasswordReset(user);

      return {
        success: true,
        emailSent: result.emailSent,
      };
    }),

  resetPassword: publicProcedure
    .input(
      z.object({
        token: z.string().min(10),
        password: z.string().min(6).max(100),
      })
    )
    .mutation(async ({ input }) => {
      const resetToken = await getValidPasswordResetToken(input.token);

      if (!resetToken) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This password reset link is invalid or expired.",
        });
      }

      const user = await safeGetUserById(resetToken.userId);

      if (!user) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "User not found.",
        });
      }

      const newPasswordHash = hashPassword(input.password);

      await updateUserPassword(user.id, newPasswordHash);
      await markPasswordResetTokenUsed(resetToken.id);
      await deletePasswordResetTokensForUser(user.id);

      return { success: true };
    }),

  signIn: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
        password: z.string().min(6).max(100),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const email = normalizeEmail(input.email);
      const user = await safeGetUserByEmail(email);

      if (!user || !user.passwordHash) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Invalid email or password",
        });
      }

      const validPassword = verifyPassword(input.password, user.passwordHash);

      if (!validPassword) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Invalid email or password",
        });
      }

      if (!user.emailVerified) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Please verify your email before signing in.",
        });
      }

      const adminEmails = ["donovanmmoyo@gmail.com"].map((value) => value.toLowerCase());

      if (user.email && adminEmails.includes(user.email.toLowerCase()) && user.role !== "admin") {
        await upsertUser({
          openId: user.openId,
          role: "admin",
        });
      }

      const refreshedUser = await safeGetUserByEmail(email);

      if (!refreshedUser) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to load signed-in user",
        });
      }

      const isAdmin = refreshedUser.role === "admin";

      if (isAdmin) {
        const twoFactor = await createAndSendAdminTwoFactorCode(refreshedUser);

        return {
          success: true,
          twoFactorRequired: true,
          challengeId: twoFactor.challengeId,
          email: refreshedUser.email,
        };
      }

      const latestUser = await createSessionForUser(ctx, refreshedUser);

      return {
        success: true,
        twoFactorRequired: false,
        user: latestUser,
      };
    }),

  verifyTwoFactorCode: publicProcedure
    .input(
      z.object({
        email: z.string().email(),
        challengeId: z.string().min(20),
        code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code."),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const email = normalizeEmail(input.email);
      const user = await safeGetUserByEmail(email);

      if (!user || user.role !== "admin") {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "Invalid verification code.",
        });
      }

      const twoFactorCode = await getValidTwoFactorCode({
        email,
        challengeId: input.challengeId,
      });

      if (!twoFactorCode || twoFactorCode.userId !== user.id) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "This code is invalid or expired.",
        });
      }

      const validCode = verifyPassword(input.code, twoFactorCode.codeHash);

      if (!validCode) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "This code is invalid or expired.",
        });
      }

      await markTwoFactorCodeUsed(twoFactorCode.id);
      await deleteTwoFactorCodesForUser(user.id);

      const latestUser = await createSessionForUser(ctx, user);

      return {
        success: true,
        user: latestUser,
      };
    }),

  logout: publicProcedure.mutation(({ ctx }) => {
    const cookieOptions = getSessionCookieOptions(ctx.req);
    ctx.res.clearCookie(COOKIE_NAME, cookieOptions);
    return { success: true } as const;
  }),

  getAccountDeletionStatus: protectedProcedure.query(async ({ ctx }) => {
    return getAccountDeletionBlockers(ctx.user.id);
  }),

  deleteMyAccount: protectedProcedure
    .input(
      z.object({
        confirmation: z.literal("DELETE"),
      })
    )
    .mutation(async ({ ctx }) => {
      if (ctx.user.role === "admin") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Admin accounts cannot be deleted from this action.",
        });
      }

      const deletionStatus = await getAccountDeletionBlockers(ctx.user.id);

      if (!deletionStatus.canDelete) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `You cannot delete your account yet because you have: ${deletionStatus.blockers.join(
            ", "
          )}. Please resolve these first.`,
        });
      }

      await anonymizeUserAccount(ctx.user.id);

      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, cookieOptions);

      return { success: true };
    }),

  setUserType: protectedProcedure
    .input(z.object({ userType: z.enum(["homeowner", "handyman"]) }))
    .mutation(async ({ ctx, input }) => {
      await updateUserType(ctx.user.id, input.userType);

      if (input.userType === "handyman") {
        const existing = await getHandymanProfile(ctx.user.id);
        if (!existing) {
          await createHandymanProfile({
            userId: ctx.user.id,
            categories: "[]",
          });
        }
      }

      if (ctx.user.email) {
        await safeSyncBrevo("setUserType", () =>
          syncUserToBrevo({
            email: ctx.user.email!,
            name: ctx.user.name,
            userType: input.userType,
            marketingOptIn: (ctx.user as any).marketingOptIn ?? false,
          })
        );
      }

      return { success: true };
    }),
});

const handymanProfilesRouter = router({
  get: protectedProcedure.query(async ({ ctx }) => {
    return getHandymanProfile(ctx.user.id);
  }),

  getById: publicProcedure.input(z.object({ userId: z.number() })).query(async ({ input }) => {
    const profile = await getHandymanProfile(input.userId);
    const user = await safeGetUserById(input.userId);

    if (!profile || !user || user.userType !== "handyman" || !await accountCanAcquireWork(input.userId)) return null;

    return { ...publicProfessional(profile), userName: user.name };
  }),

  getAll: publicProcedure.query(async () => {
    const restricted=await restrictedAccountIds();
    return (await getAllHandymanProfiles()).filter(p=>!restricted.has(p.userId)).map(publicProfessional);
  }),

  createOrUpdate: protectedProcedure
    .input(
      z.object({
        name: z.string().min(2).max(120).optional(),
        bio: z.string().optional(),
        categories: z.array(z.string()).optional(),
        hourlyRate: z.number().optional(),
        insuranceCertUrl: z.string().optional(),
        profileImageUrl: z.string().optional(),
        serviceArea: z.string().max(500).optional(),
        externalGoogleReviewsUrl: z.string().url().optional().or(z.literal("")),
        externalFacebookReviewsUrl: z.string().url().optional().or(z.literal("")),
        externalWebsiteUrl: z.string().url().optional().or(z.literal("")),
        identityDocumentUrl: z.string().optional(),
        criminalRecordCheckUrl: z.string().optional(),
        tradeLicenseDocumentUrl: z.string().optional(),
        tradeLicenseType: z.string().max(120).optional(),
        tradeLicenseNumber: z.string().max(120).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "handyman" && ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const existing = await getHandymanProfile(ctx.user.id);

      if ("name" in input) {
        if (existing?.identityVerificationStatus === "approved") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Your name cannot be changed after ID Name Matched approval. Contact SaskHandy support if your legal name needs to be corrected.",
          });
        }

        await upsertUser({
          openId: ctx.user.openId,
          name: input.name?.trim(),
        });
      }

      for(const key of ["insuranceCertUrl","identityDocumentUrl","criminalRecordCheckUrl","tradeLicenseDocumentUrl"] as const){const value=input[key];if(value&&value!==existing?.[key]&&!new RegExp("^/api/verification-file/"+ctx.user.id+"/[A-Za-z0-9_-]{21}\\.(jpg|png|webp|pdf)$").test(value))throw new TRPCError({code:"BAD_REQUEST",message:"Upload the verification document through your profile."});}
      const dataToSave: any = {};

      if ("bio" in input) {
        dataToSave.bio = input.bio;
      }

      if ("categories" in input) {
        dataToSave.categories = JSON.stringify(input.categories ?? []);
      }

      if ("hourlyRate" in input) {
        dataToSave.hourlyRate = input.hourlyRate?.toFixed(2);
      }

      if ("insuranceCertUrl" in input) {
        dataToSave.insuranceCertUrl = input.insuranceCertUrl;
      }

      if ("profileImageUrl" in input) {
        dataToSave.profileImageUrl = input.profileImageUrl;
      }

      if ("serviceArea" in input) {
        dataToSave.serviceArea = input.serviceArea?.trim() || null;
      }

      if ("externalGoogleReviewsUrl" in input) {
        dataToSave.externalGoogleReviewsUrl = input.externalGoogleReviewsUrl?.trim() || null;
      }

      if ("externalFacebookReviewsUrl" in input) {
        dataToSave.externalFacebookReviewsUrl = input.externalFacebookReviewsUrl?.trim() || null;
      }

      if ("externalWebsiteUrl" in input) {
        dataToSave.externalWebsiteUrl = input.externalWebsiteUrl?.trim() || null;
      }

      if ("identityDocumentUrl" in input) {
        dataToSave.identityDocumentUrl = input.identityDocumentUrl;
        dataToSave.identityVerificationStatus = input.identityDocumentUrl ? "pending" : "not_submitted";
        dataToSave.identityReviewedAt = null;
        dataToSave.identityReviewedBy = null;
        dataToSave.identityRejectionReason = null;
      }

      if ("criminalRecordCheckUrl" in input) {
        dataToSave.criminalRecordCheckUrl = input.criminalRecordCheckUrl;
        dataToSave.criminalRecordCheckStatus = input.criminalRecordCheckUrl ? "pending" : "not_submitted";
        dataToSave.criminalRecordCheckReviewedAt = null;
        dataToSave.criminalRecordCheckReviewedBy = null;
        dataToSave.criminalRecordCheckNotes = null;
      }

      if ("tradeLicenseDocumentUrl" in input) {
        dataToSave.tradeLicenseDocumentUrl = input.tradeLicenseDocumentUrl;
        dataToSave.tradeLicenseVerificationStatus = input.tradeLicenseDocumentUrl ? "pending" : "not_submitted";
        dataToSave.tradeLicenseReviewedAt = null;
        dataToSave.tradeLicenseReviewedBy = null;
        dataToSave.tradeLicenseRejectionReason = null;
      }

      if ("tradeLicenseType" in input) {
        dataToSave.tradeLicenseType = input.tradeLicenseType?.trim() || null;
      }

      if ("tradeLicenseNumber" in input) {
        dataToSave.tradeLicenseNumber = input.tradeLicenseNumber?.trim() || null;
      }

      if (existing) {
        await updateHandymanProfile(ctx.user.id, dataToSave);
      } else {
        await createHandymanProfile({
          userId: ctx.user.id,
          bio: input.bio,
          categories: JSON.stringify(input.categories ?? []),
          hourlyRate: input.hourlyRate?.toFixed(2),
          insuranceCertUrl: input.insuranceCertUrl,
          profileImageUrl: input.profileImageUrl,
          serviceArea: input.serviceArea?.trim() || null,
          externalGoogleReviewsUrl: input.externalGoogleReviewsUrl?.trim() || null,
          externalFacebookReviewsUrl: input.externalFacebookReviewsUrl?.trim() || null,
          externalWebsiteUrl: input.externalWebsiteUrl?.trim() || null,
          identityDocumentUrl: input.identityDocumentUrl,
          identityVerificationStatus: input.identityDocumentUrl ? "pending" : "not_submitted",
          criminalRecordCheckUrl: input.criminalRecordCheckUrl,
          criminalRecordCheckStatus: input.criminalRecordCheckUrl ? "pending" : "not_submitted",
          tradeLicenseDocumentUrl: input.tradeLicenseDocumentUrl,
          tradeLicenseVerificationStatus: input.tradeLicenseDocumentUrl ? "pending" : "not_submitted",
          tradeLicenseType: input.tradeLicenseType?.trim() || null,
          tradeLicenseNumber: input.tradeLicenseNumber?.trim() || null,
        } as any);
      }

      return { success: true };
    }),
});

const jobsRouter = router({
  priceGuidance: protectedProcedure.input(z.object({category:z.enum(JOB_CATEGORIES),location:z.string().max(255)})).query(async({ctx,input})=>ctx.user.userType==="homeowner"?localPriceGuidance(input.category,input.location):null),
  matchingStatus: protectedProcedure.input(z.object({jobId:z.number().int().positive()})).query(async ({ctx,input})=>{
    const job=await getJobById(input.jobId);
    if(!job|| (job.homeownerId!==ctx.user.id&&ctx.user.role!=="admin"))throw new TRPCError({code:"NOT_FOUND"});
    return matchingEnabled()?getMatchingStatus(input.jobId):null;
  }),
  create: protectedProcedure
    .input(
      z.object({
        title: z.string().min(3).max(255),
        description: z.string().min(10),
        category: z.string(),
        location: z.string().min(2),
        photos: z.array(z.string().url()).max(8).optional(),
        requestedHandymanId: z.number().int().positive().optional(),
        budgetMin: z.number().positive().nullable().optional(),
        budgetMax: z.number().positive().nullable().optional(),
        timingPreference: z.enum(JOB_TIMING_PREFERENCE_VALUES).nullable().optional(),
        preferredStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        preferredEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      }).superRefine(validateJobTiming).refine(input=>validJobBudget(input.budgetMin,input.budgetMax),{message:"Enter a valid budget range or leave both values blank.",path:["budgetMin"]})
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "homeowner" && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only homeowners can post jobs" });
      }

      const expiresAt = getFreshJobExpiryDate();

      if(input.requestedHandymanId) await ensureDirectRequest(ctx.user.id,input.requestedHandymanId,input);
      const queueMatching = matchingEnabled();
      const jobId = await createJob({
        ...(input.requestedHandymanId?{requestedHandymanId:input.requestedHandymanId}:{}),
        homeownerId: ctx.user.id,
        title: input.title,
        description: input.description,
        category: input.category,
        location: input.location,
        photos: input.photos ?? [],
        budgetMin: input.budgetMin?.toFixed(2) ?? null,
        budgetMax: input.budgetMax?.toFixed(2) ?? null,
        timingPreference: input.timingPreference ?? null,
        preferredStartDate: input.timingPreference === "date_range" ? input.preferredStartDate ?? null : null,
        preferredEndDate: input.timingPreference === "date_range" ? input.preferredEndDate ?? null : null,
        expiresAt,
      }, queueMatching);

      if(ctx.user.role!=="admin")void confirmJobPosted(jobId,ctx.user.id);
      if (queueMatching) return { jobId };

      const timingLabel = formatJobTiming(
        input.timingPreference,
        input.preferredStartDate,
        input.preferredEndDate
      );

      const handymanProfiles = await getAllHandymanProfiles();

      const matchingProfiles = handymanProfiles.filter(profile=>eligibleForJobInvitation(profile,input));

      for (const profile of matchingProfiles) {
        const handyman = await safeGetUserById(profile.userId);
        if (!handyman || handyman.userType !== "handyman" || !await accountCanAcquireWork(handyman.id)) continue;

        await notifyUser({
          userId: handyman.id,
          type: "system",
          title: "New job posted",
          message: `A new ${input.category} job was posted: "${input.title}".${timingLabel ? ` Requested timing: ${timingLabel}.` : ""}`,
          link: `/handyman/jobs/${jobId}`,
        });

        if (handyman.email) {
          void safeSendEmail("sendNewJobPostedEmail", () =>
            sendNewJobPostedEmail({
              to: handyman.email!,
              handymanName: handyman.name,
              jobTitle: input.title,
              category: input.category,
              location: input.location,
              timing: timingLabel,
              jobId,
            })
          );
        }
      }

      return { jobId };
    }),

  update: protectedProcedure
    .input(
      z.object({
        jobId: z.number(),
        title: z.string().min(3).max(255),
        description: z.string().min(10),
        category: z.string(),
        location: z.string().min(2),
        photos: z.array(z.string().url()).max(8).optional(),
        requestedHandymanId: z.number().int().positive().optional(),
        budgetMin: z.number().positive().nullable().optional(),
        budgetMax: z.number().positive().nullable().optional(),
        timingPreference: z.enum(JOB_TIMING_PREFERENCE_VALUES).nullable().optional(),
        preferredStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
        preferredEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      }).superRefine(validateJobTiming).refine(input=>validJobBudget(input.budgetMin,input.budgetMax),{message:"Enter a valid budget range or leave both values blank.",path:["budgetMin"]})
    )
    .mutation(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });

      if (job.homeownerId !== ctx.user.id && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      if (job.status !== "open") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Only open jobs can be edited" });
      }

      if (job.selectedBidId || job.selectedHandymanId) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This job can no longer be edited" });
      }

      await updateJob(input.jobId, {
        title: input.title,
        description: input.description,
        category: input.category,
        location: input.location,
        photos: input.photos ?? [],
        budgetMin: input.budgetMin?.toFixed(2) ?? null,
        budgetMax: input.budgetMax?.toFixed(2) ?? null,
        timingPreference: input.timingPreference ?? null,
        preferredStartDate: input.timingPreference === "date_range" ? input.preferredStartDate ?? null : null,
        preferredEndDate: input.timingPreference === "date_range" ? input.preferredEndDate ?? null : null,
        expiresAt: getFreshJobExpiryDate(),
      });

      return { success: true };
    }),

  keepOpen: protectedProcedure
    .input(z.object({ jobId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });

      if (job.homeownerId !== ctx.user.id && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      if (job.status !== "open") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only open jobs can be kept open.",
        });
      }

      const expiresAt = getFreshJobExpiryDate();
      await updateJob(input.jobId, { expiresAt });

      return { success: true, expiresAt };
    }),

  remove: protectedProcedure
    .input(z.object({ jobId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });

      if (job.homeownerId !== ctx.user.id && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      if (job.status !== "open") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Only open jobs can be removed" });
      }

      const bidList = await getBidsForJob(input.jobId);
      if (bidList.length > 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Jobs with bids cannot be deleted. Cancel the job instead.",
        });
      }

      const payment = await getPaymentByJob(input.jobId);
      if (payment) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This job cannot be deleted because a payment record exists.",
        });
      }

      await deleteJobById(input.jobId);
      return { success: true };
    }),

  cancel: protectedProcedure
    .input(
      z.object({
        jobId: z.number(),
        reason: z
          .enum([
            "dont_trust_profile",
            "bids_too_expensive",
            "no_longer_needed",
            "hired_outside_saskhandy",
            "not_enough_bidder_info",
            "timing_didnt_work",
            "other",
          ])
          .optional(),
        details: z.string().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });

      if (job.homeownerId !== ctx.user.id && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      if (job.status !== "open") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Only open jobs can be cancelled" });
      }

      if (job.selectedBidId || job.selectedHandymanId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Accepted jobs cannot be cancelled from here.",
        });
      }

      await cancelJobWithReason(input.jobId, {
        reason: input.reason ?? "not_provided",
        details: input.details?.trim() || null,
      });

      return { success: true };
    }),

  getByHomeowner: protectedProcedure.query(async ({ ctx }) => {
    const homeownerJobs = await getJobsByHomeowner(ctx.user.id);
    return homeownerJobs.filter((job) => !isSystemExpiredJob(job));
  }),

  getById: publicProcedure
    .input(z.object({ jobId: z.number() }))
    .query(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });

      if (isSystemExpiredJob(job) && ctx.user?.role !== "admin") {
        throw new TRPCError({ code: "NOT_FOUND", message: "Job not found." });
      }

      if(!canSeeDirectedJob(job,ctx.user))throw new TRPCError({code:"NOT_FOUND"});
      if(job.status!=="open"&&ctx.user?.id!==job.homeownerId&&ctx.user?.id!==job.selectedHandymanId&&ctx.user?.role!=="admin")throw new TRPCError({code:"NOT_FOUND"});
      const homeowner = await safeGetUserById(job.homeownerId);
      return { ...job, homeownerName: homeowner?.name };
    }),

  getOpen: publicProcedure
    .input(
      z.object({
        limit: z.number().default(20),
        offset: z.number().default(0),
        category: z.string().optional(),
      })
    )
    .query(async ({ ctx,input }) => {
      // expiresAt is the maintenance deadline, not the visibility state.
      // The job remains live until the stale-job maintenance loop explicitly
      // archives it as system_expired. This preserves the legacy 7-day grace period.
      return getOpenJobs(input.limit, input.offset, input.category,ctx.user?.userType==="handyman"?ctx.user.id:undefined);
    }),

  updateStatus: protectedProcedure
    .input(
      z.object({
        jobId: z.number(),
        status: z.enum([
          "open",
          "awaiting_payment",
          "in_progress",
          "completed",
          "disputed",
          "cancelled",
        ]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });

      if (job.homeownerId !== ctx.user.id && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      if(input.status!=="completed")throw new TRPCError({code:"BAD_REQUEST",message:"Use the appropriate job, payment or resolution action to change status."});
      if (input.status === "completed") {
        if (job.status !== "in_progress") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Only an in-progress job can be marked complete.",
          });
        }

        const workReview = await getJobWorkReview(input.jobId);

        if (!workReview || workReview.status !== "ready") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "The handyman must submit the work for homeowner review before the job can be completed.",
          });
        }
      }

      if (!job.selectedHandymanId) throw new TRPCError({code:"CONFLICT",message:"No professional is assigned."});
      if (input.status === "completed" && job.selectedHandymanId) {
        await releasePaymentToHandyman({
          jobId: input.jobId,
          handymanId: job.selectedHandymanId,
        });
      }

      // finalizeSecuredJob updates payment and job atomically.
      if (input.status === "completed" && job.selectedHandymanId) {
        await notifyUser({
          userId: job.selectedHandymanId,
          type: "job_completed",
          title: "Job completed",
          message: `Your job "${job.title}" was marked complete. Your earnings are now available for payout request.`,
          link: "/handyman/earnings",
        });

        const handyman = await safeGetUserById(job.selectedHandymanId);
        if (handyman?.email) {
          void safeSendEmail("sendJobCompletedEmail", () =>
            sendJobCompletedEmail({
              to: handyman.email!,
              handymanName: handyman.name,
              jobTitle: job.title,
            })
          );
        }
      }

      return { success: true };
    }),

  getForHandyman: protectedProcedure.query(async ({ ctx }) => {
    return getJobsForHandyman(ctx.user.id);
  }),

  categories: publicProcedure.query(() => JOB_CATEGORIES),
});

const referralJobsRouter = router({
  getMine: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.userType !== "handyman") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Handyman access required." });
    }

    await expireExpiredQuotesForHandyman(ctx.user.id);
    const referrals = await getReferralJobsForHandyman(ctx.user.id);
    return referrals.map((referralJob) =>
      referralJob.status === "sent" || referralJob.status === "declined"
        ? {
            ...referralJob,
            homeownerName: "Homeowner",
            homeownerEmail: null,
            homeownerPhone: null,
            address: null,
          }
        : referralJob
    );
  }),

  getById: protectedProcedure
    .input(z.object({ referralJobId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const referralJob = await getReferralJobById(input.referralJobId);
      if (!referralJob) throw new TRPCError({ code: "NOT_FOUND" });

      const isAssignedHandyman = referralJob.handymanId === ctx.user.id;
      if (!isAssignedHandyman && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      if (
        isAssignedHandyman &&
        (referralJob.status === "sent" || referralJob.status === "declined")
      ) {
        return {
          ...referralJob,
          homeownerName: "Homeowner",
          homeownerEmail: null,
          homeownerPhone: null,
          address: null,
        };
      }

      return referralJob;
    }),

  getActivity: protectedProcedure
    .input(z.object({ referralJobId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      const job = await getReferralJobById(input.referralJobId);
      if (!job || job.handymanId !== ctx.user.id || ctx.user.userType !== "handyman") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }
      return getReferralWorkflowEvents(job.id, false);
    }),

  recordActivity: protectedProcedure
    .input(z.object({
      referralJobId: z.number().int().positive(),
      type: z.enum(["contacted", "inspection", "note"]),
      note: z.string().trim().min(3).max(1500),
      scheduledFor: z.string().datetime().nullable().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "handyman") throw new TRPCError({ code: "FORBIDDEN" });
      const job = await getReferralJobById(input.referralJobId);
      if (!job || job.handymanId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
      if (!["accepted", "quote_sent", "awaiting_payment", "in_progress"].includes(job.status)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Accept an open referral before recording progress." });
      }
      if (input.type !== "inspection" && input.scheduledFor) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Only inspections may have a scheduled date." });
      }
      await addReferralWorkflowEvent({
        referralJobId: job.id,
        actorUserId: ctx.user.id,
        type: input.type,
        note: input.note,
        scheduledFor: input.scheduledFor ? new Date(input.scheduledFor) : null,
        privateToAdmin: false,
      });
      return { success: true };
    }),

  accept: protectedProcedure
    .input(z.object({ referralJobId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "handyman") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Handyman access required." });
      }

      const referralJob = await getReferralJobById(input.referralJobId);
      if (!referralJob) throw new TRPCError({ code: "NOT_FOUND" });
      if (referralJob.handymanId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
      if (referralJob.status !== "sent") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This referral is no longer waiting for a response.",
        });
      }

      await updateReferralJobStatus(referralJob.id, "accepted");
      await notifyUser({
        userId: referralJob.createdByAdminId,
        type: "system",
        title: "Handyman accepted referral",
        message: `${ctx.user.name ?? "The assigned handyman"} accepted "${referralJob.title}".`,
        link: "/admin",
      });

      return { success: true };
    }),

  decline: protectedProcedure
    .input(z.object({ referralJobId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "handyman") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Handyman access required." });
      }

      const referralJob = await getReferralJobById(input.referralJobId);
      if (!referralJob) throw new TRPCError({ code: "NOT_FOUND" });
      if (referralJob.handymanId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
      if (referralJob.status !== "sent") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This referral is no longer waiting for a response.",
        });
      }

      await updateReferralJobStatus(referralJob.id, "declined");
      await notifyUser({
        userId: referralJob.createdByAdminId,
        type: "system",
        title: "Handyman declined referral",
        message: `${ctx.user.name ?? "The assigned handyman"} declined "${referralJob.title}".`,
        link: "/admin",
      });

      return { success: true };
    }),
});

const quotesRouter = router({
  getMine: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.userType !== "handyman") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Handyman access required." });
    }
    return expireExpiredQuotesForHandyman(ctx.user.id);
  }),

  deleteDraft: protectedProcedure
    .input(z.object({ quoteId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "handyman") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Handyman access required." });
      }

      const quote = await getQuoteById(input.quoteId);
      if (!quote) throw new TRPCError({ code: "NOT_FOUND", message: "Quote not found." });
      if (quote.handymanId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
      if (quote.status !== "draft" || quote.sentAt || quote.stripePaymentIntentId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only unsent draft quotes can be deleted.",
        });
      }

      await deleteQuote(quote.id);
      return { success: true };
    }),

  cancelSent: protectedProcedure
    .input(z.object({ quoteId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "handyman") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Handyman access required." });
      }

      const quote = await getQuoteById(input.quoteId);
      if (!quote) throw new TRPCError({ code: "NOT_FOUND", message: "Quote not found." });
      if (quote.handymanId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
      if (!["sent", "viewed"].includes(quote.status) || quote.stripePaymentIntentId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only a sent or viewed quote with no payment in progress can be withdrawn.",
        });
      }

      await updateQuoteStatus(quote.id, "cancelled");
      if (quote.referralJobId) {
        await updateReferralJobStatus(quote.referralJobId, "accepted");
      }
      return { success: true };
    }),

  create: protectedProcedure
    .input(
      z.object({
        referralJobId: z.number().int().positive().optional(),
        homeownerName: z.string().trim().min(1).max(255).optional(),
        homeownerEmail: z.union([z.string().trim().email().max(320), z.literal("")]).optional(),
        homeownerPhone: z.string().trim().max(30).optional(),
        address: z.string().trim().max(500).optional(),
        title: z.string().trim().min(3).max(255),
        scope: z.string().trim().min(1).max(10000),
        lineItems: z
          .array(
            z.object({
              description: z.string().trim().min(1).max(255),
              quantity: z.number().positive().max(10000),
              unitPrice: z.number().nonnegative().max(999999.99),
            })
          )
          .max(100)
          .optional(),
        customerNote: z.string().trim().max(5000).optional(),
        terms: z.string().trim().max(5000).optional(),
        subtotal: z.number().positive().max(999999.99),
        gstRate: z.number().min(0).max(100).optional(),
        pstRate: z.number().min(0).max(100).optional(),
        // Keep accepting old clients while they update.
        taxRate: z.number().min(0).max(100).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "handyman") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Handyman access required." });
      }

      let homeownerName = input.homeownerName?.trim() || "";
      let homeownerEmail = input.homeownerEmail?.trim() || null;
      let homeownerPhone = input.homeownerPhone?.trim() || null;
      let address = input.address?.trim() || null;
      let sourceType: "saskhandy_referral" | "handyman_customer" = "handyman_customer";
      let referralJobId: number | null = null;
      let platformFeeRate = Number(process.env.HANDYMAN_CUSTOMER_PLATFORM_FEE_RATE ?? "5");

      if (!Number.isFinite(platformFeeRate) || platformFeeRate < 0 || platformFeeRate > 100) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "The handyman customer quote fee is not configured correctly.",
        });
      }

      if (input.referralJobId) {
        await expireExpiredQuotesForHandyman(ctx.user.id);
        const referralJob = await getReferralJobById(input.referralJobId);
        if (!referralJob) throw new TRPCError({ code: "NOT_FOUND", message: "Referral not found." });
        if (referralJob.handymanId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
        if (referralJob.status !== "accepted") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "Accept the referral before creating its quote.",
          });
        }

        const activeQuote = (await getQuotesForHandyman(ctx.user.id)).find(
          (existingQuote) =>
            existingQuote.referralJobId === referralJob.id &&
            ["draft", "sent", "viewed", "approved", "payment_pending", "payment_failed", "paid", "completed"].includes(existingQuote.status)
        );
        if (activeQuote) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "A quote already exists for this referral. Open it from your quote list or withdraw it before creating another.",
          });
        }

        sourceType = "saskhandy_referral";
        referralJobId = referralJob.id;
        homeownerName = referralJob.homeownerName;
        homeownerEmail = referralJob.homeownerEmail;
        homeownerPhone = referralJob.homeownerPhone;
        address = referralJob.address;
        platformFeeRate = Number(referralJob.commissionRate);
      } else if (!homeownerName) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Enter the customer's name for a quote that is not linked to a SaskHandy referral.",
        });
      }

      const normalizedHomeownerPhone = homeownerPhone ? normalizePhoneNumber(homeownerPhone) : null;
      if (!normalizedHomeownerPhone) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A valid customer phone number is required to send the quote by text.",
        });
      }

      if (!input.referralJobId) {
        const customerEmail = homeownerEmail ? normalizeEmail(homeownerEmail) : "";
        const activeReferral = (await getReferralJobsForHandyman(ctx.user.id)).find((referralJob) => {
          if (!["sent", "accepted", "quote_sent", "awaiting_payment", "in_progress"].includes(referralJob.status)) {
            return false;
          }

          const referralPhone = referralJob.homeownerPhone
            ? normalizePhoneNumber(referralJob.homeownerPhone)
            : null;
          const referralEmail = referralJob.homeownerEmail
            ? normalizeEmail(referralJob.homeownerEmail)
            : "";
          const sameContact =
            (!!normalizedHomeownerPhone && normalizedHomeownerPhone === referralPhone) ||
            (!!customerEmail && customerEmail === referralEmail);

          return sameContact && isLikelySameReferralWork(
            { title: input.title, scope: input.scope, address },
            { title: referralJob.title, description: referralJob.description, address: referralJob.address }
          );
        });

        if (activeReferral) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `This work appears to match the active SaskHandy referral "${activeReferral.title}". Use the referral quote flow so its 20% commission stays attached. If this is separate work for the same customer, contact a SaskHandy admin for a manual review.`,
          });
        }
      }

      const subtotal = Number(input.subtotal.toFixed(2));
      if (input.lineItems?.length) {
        const itemizedSubtotal = Number(
          input.lineItems
            .reduce((total, item) => total + Math.round(item.quantity * item.unitPrice * 100) / 100, 0)
            .toFixed(2)
        );
        if (Math.round(itemizedSubtotal * 100) !== Math.round(subtotal * 100)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "The line items must add up to the quote subtotal.",
          });
        }
      }
      const usesSplitTaxes = input.gstRate !== undefined || input.pstRate !== undefined;
      const gstRate = Number((input.gstRate ?? 0).toFixed(2));
      const pstRate = Number((input.pstRate ?? 0).toFixed(2));
      const gstAmount = usesSplitTaxes
        ? Number(((subtotal * gstRate) / 100).toFixed(2))
        : null;
      const pstAmount = usesSplitTaxes
        ? Number(((subtotal * pstRate) / 100).toFixed(2))
        : null;
      const taxRate = usesSplitTaxes
        ? Number((gstRate + pstRate).toFixed(2))
        : Number((input.taxRate ?? 0).toFixed(2));
      const taxAmount = usesSplitTaxes
        ? Number((gstAmount! + pstAmount!).toFixed(2))
        : Number(((subtotal * taxRate) / 100).toFixed(2));
      const totalAmount = Number((subtotal + taxAmount).toFixed(2));
      const platformFeeAmount = Number(((subtotal * platformFeeRate) / 100).toFixed(2));
      const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

      const quote = await createQuote({
        handymanId: ctx.user.id,
        referralJobId,
        sourceType,
        homeownerName,
        homeownerEmail,
        homeownerPhone: normalizedHomeownerPhone,
        address,
        title: input.title,
        scope: input.scope,
        lineItems: input.lineItems ? JSON.stringify(input.lineItems) : null,
        customerNote: input.customerNote?.trim() || null,
        terms: input.terms?.trim() || null,
        subtotal: subtotal.toFixed(2),
        gstRate: usesSplitTaxes ? gstRate.toFixed(2) : null,
        gstAmount: gstAmount?.toFixed(2) ?? null,
        pstRate: usesSplitTaxes ? pstRate.toFixed(2) : null,
        pstAmount: pstAmount?.toFixed(2) ?? null,
        // Legacy combined values remain populated for older clients/records.
        taxRate: taxRate.toFixed(2),
        taxAmount: taxAmount.toFixed(2),
        totalAmount: totalAmount.toFixed(2),
        platformFeeRate: platformFeeRate.toFixed(2),
        platformFeeAmount: platformFeeAmount.toFixed(2),
        status: "draft",
        stripePaymentIntentId: null,
        expiresAt,
        sentAt: null,
        viewedAt: null,
        approvedAt: null,
        declinedAt: null,
        paidAt: null,
        completedAt: null,
      });

      return { quoteId: quote.id, publicToken: quote.publicToken };
    }),

  send: protectedProcedure
    .input(
      z.object({
        quoteId: z.number().int().positive(),
        confirmSmsPermission: z.literal(true),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "handyman") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Handyman access required." });
      }
      const quote = await getQuoteById(input.quoteId);
      if (!quote) throw new TRPCError({ code: "NOT_FOUND", message: "Quote not found." });
      if (quote.handymanId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
      if (quote.status !== "draft") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Only draft quotes can be sent." });
      }
      if (!quote.homeownerPhone) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "The quote has no customer phone number." });
      }

      const appUrl = (
        process.env.APP_URL ||
        process.env.RENDER_EXTERNAL_URL ||
        "https://saskhandy.com"
      ).replace(/\/$/, "");
      const quoteUrl = `${appUrl}/quote/${quote.publicToken}`;
      const sendKey="quick-quote-send:"+quote.id;
      const trackedSend=smsUpgradeEnabled();
      if(trackedSend&&!await claimCommunication(sendKey))throw new TRPCError({code:"CONFLICT",message:"This quote already has a send attempt. Check the SMS ledger before sending again."});
      try {
      const sent = await sendTransactionalSms({
        interactive:true,
        label: "quote link",
        user: { phoneNumber: quote.homeownerPhone, smsConsent: true },
        body: `SaskHandy: ${ctx.user.name ?? "Your handyman"} sent you a quote for "${quote.title}". Review it here: ${quoteUrl}`,
      });
      if(sent===false){
        if(trackedSend)await releaseCommunication(sendKey);
        throw new TRPCError({code:"PRECONDITION_FAILED",message:"SMS could not be submitted. The quote remains a draft."});
      }
      await updateQuoteStatus(quote.id, "sent");
      if (quote.referralJobId) {
        await updateReferralJobStatus(quote.referralJobId, "quote_sent");
      }

      if(trackedSend)await finishCommunication(sendKey,"done");
      return { success: true, quoteUrl };
      } catch(error){
        if(trackedSend)await finishCommunication(sendKey,"failed").catch(()=>{});
        throw error;
      }
    }),

  getPublic: publicProcedure
    .input(z.object({ token: z.string().min(64).max(128) }))
    .query(async ({ input }) => {
      const quote = await getQuoteByPublicToken(input.token);
      if (!quote || quote.status === "draft" || quote.status === "cancelled") {
        throw new TRPCError({ code: "NOT_FOUND", message: "Quote not found." });
      }
      if (await expireQuoteIfNeeded(quote)) {
        throw new TRPCError({ code: "NOT_FOUND", message: "This quote has expired." });
      }
      if (quote.status === "sent") await updateQuoteStatus(quote.id, "viewed");
      const handyman = await safeGetUserById(quote.handymanId);

      return {
        title: quote.title,
        scope: quote.scope,
        lineItems: quote.lineItems,
        customerNote: quote.customerNote,
        terms: quote.terms,
        subtotal: quote.subtotal,
        gstRate: quote.gstRate,
        gstAmount: quote.gstAmount,
        pstRate: quote.pstRate,
        pstAmount: quote.pstAmount,
        taxRate: quote.taxRate,
        taxAmount: quote.taxAmount,
        totalAmount: quote.totalAmount,
        status: quote.status === "sent" ? "viewed" : quote.status,
        expiresAt: quote.expiresAt,
        handymanName: handyman?.name ?? "Your handyman",
      };
    }),

  respond: publicProcedure
    .input(
      z.object({
        token: z.string().min(64).max(128),
        decision: z.enum(["approved", "declined"]),
      })
    )
    .mutation(async ({ input }) => {
      const quote = await getQuoteByPublicToken(input.token);
      if (!quote) throw new TRPCError({ code: "NOT_FOUND", message: "Quote not found." });
      if (await expireQuoteIfNeeded(quote)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This quote has expired." });
      }
      if (quote.status !== "sent" && quote.status !== "viewed") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This quote can no longer be approved or declined.",
        });
      }
      if (quote.referralJobId) {
        const referralJob = await getReferralJobById(quote.referralJobId);
        if (!referralJob || ["declined", "cancelled", "completed"].includes(referralJob.status)) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "This referral is no longer active, so this quote cannot be approved or declined.",
          });
        }
      }

      if(input.decision==='approved' && !await accountCanAcquireWork(quote.handymanId)) throw new TRPCError({code:'CONFLICT',message:'This professional is temporarily unavailable. Contact SaskHandy support.'});
      await updateQuoteStatus(quote.id, input.decision);
      if (quote.referralJobId) {
        await updateReferralJobStatus(
          quote.referralJobId,
          input.decision === "approved" ? "awaiting_payment" : "accepted"
        );
      }
      return { success: true, status: input.decision };
    }),

  complete: protectedProcedure
    .input(z.object({ quoteId: z.number().int().positive() }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "handyman") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Handyman access required." });
      }

      const quote = await getQuoteById(input.quoteId);
      if (!quote) throw new TRPCError({ code: "NOT_FOUND", message: "Quote not found." });
      if (quote.handymanId !== ctx.user.id) throw new TRPCError({ code: "FORBIDDEN" });
      if (quote.status === "completed") return { success: true, alreadyCompleted: true };
      if (quote.status !== "paid") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A quote can be marked complete after the customer’s payment is confirmed.",
        });
      }

      await updateQuoteStatus(quote.id, "completed");

      if (quote.referralJobId) {
        const referralJob = await getReferralJobById(quote.referralJobId);
        await updateReferralJobStatus(quote.referralJobId, "completed");
        if (referralJob) {
          await notifyUser({
            userId: referralJob.createdByAdminId,
            type: "system",
            title: "Referred quote completed",
            message: `${ctx.user.name ?? "The assigned handyman"} marked "${quote.title}" complete. The handyman’s quote earnings are now available for payout.`,
            link: "/admin",
          });
        }
      }

      return { success: true, alreadyCompleted: false };
    }),
});

const workReviewsRouter = router({
  getForJob: protectedProcedure
    .input(z.object({ jobId: z.number() }))
    .query(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Job not found." });
      }

      const isHomeowner = job.homeownerId === ctx.user.id;
      const isAssignedHandyman = job.selectedHandymanId === ctx.user.id;
      const isAdmin = ctx.user.role === "admin";

      if (!isHomeowner && !isAssignedHandyman && !isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      return getJobWorkReview(input.jobId);
    }),

  markReady: protectedProcedure
    .input(z.object({ jobId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Job not found." });
      }

      const isAssignedHandyman = job.selectedHandymanId === ctx.user.id;
      const isAdmin = ctx.user.role === "admin";

      if (!isAssignedHandyman && !isAdmin) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Only the handyman assigned to this job can submit the work for review.",
        });
      }

      if (job.status !== "in_progress") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Work can only be submitted for review after payment is secured and the job is in progress.",
        });
      }

      if (!job.selectedHandymanId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "No handyman is assigned to this job.",
        });
      }

      const existing = await getJobWorkReview(input.jobId);

      if (existing?.status === "ready") {
        return existing;
      }

      const review = await markJobWorkReady({
        jobId: input.jobId,
        handymanId: job.selectedHandymanId,
      });

      await createMessage({
        jobId: input.jobId,
        bidId: job.selectedBidId ?? undefined,
        senderId: ctx.user.id,
        content:
          existing?.status === "changes_requested"
            ? "I’ve made the requested changes. The work is ready for you to review again."
            : "The work is finished and ready for you to review.",
      });

      await notifyUser({
        userId: job.homeownerId,
        type: "system",
        title: "Work ready to review",
        message: `${ctx.user.name ?? "Your handyman"} marked "${job.title}" ready for your review.`,
        link: `/jobs/${job.id}`,
      });

      return review;
    }),

  requestChanges: protectedProcedure
    .input(z.object({ jobId: z.number() }))
    .mutation(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Job not found." });
      }

      const isHomeowner = job.homeownerId === ctx.user.id;
      const isAdmin = ctx.user.role === "admin";

      if (!isHomeowner && !isAdmin) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      if (job.status !== "in_progress") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only an in-progress job can have changes requested.",
        });
      }

      if (!job.selectedHandymanId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "No handyman is assigned to this job.",
        });
      }

      const existing = await getJobWorkReview(input.jobId);

      if (!existing || existing.status !== "ready") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "This job is not currently waiting for homeowner review.",
        });
      }

      const review = await markJobChangesRequested(input.jobId);

      await createMessage({
        jobId: input.jobId,
        bidId: job.selectedBidId ?? undefined,
        senderId: ctx.user.id,
        content:
          "I need a few changes before I can approve the job. I’ll add the details here in the chat.",
      });

      await notifyUser({
        userId: job.selectedHandymanId,
        type: "system",
        title: "Changes requested",
        message: `${ctx.user.name ?? "The homeowner"} requested changes on "${job.title}" before completion.`,
        link: `/handyman/jobs/${job.id}`,
      });

      return review;
    }),
});

const bidsRouter = router({
  create: protectedProcedure
    .input(
      z.object({
        jobId: z.number(),
        bidAmount: z.number().min(.5).max(999999.99),
        message: z.string().optional(),
        availability: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "handyman" && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "Only handymen can place bids" });
      }

      const job = await getJobById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });

      if(!canSeeDirectedJob(job,ctx.user))throw new TRPCError({code:"NOT_FOUND"});
      if (job.status !== "open") {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Job is not open for bids" });
      }

      const handymanProfile = await getHandymanProfile(ctx.user.id);
      const profileStatus = isHandymanProfileComplete({
        userName: ctx.user.name,
        profile: handymanProfile,
      });

      if (!handymanProfile || !profileStatus.isComplete) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `You’re almost ready to bid. Please finish these profile items first: ${profileStatus.missingFields.join(
            ", "
          )}. A complete profile helps homeowners know who they’re reviewing before choosing.`,
        });
      }

      if (
        containsRestrictedContactInfo(input.message) ||
        containsRestrictedContactInfo(input.availability)
      ) {
        throwRestrictedContactError();
      }

      const existingBids = await getBidsForJob(input.jobId);
      const alreadyBid = existingBids.find(
        (b) => b.handymanId === ctx.user.id && b.status === "pending"
      );

      if (alreadyBid) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "You already have a pending bid on this job",
        });
      }

      const bidId = await createBid({
        jobId: input.jobId,
        handymanId: ctx.user.id,
        bidAmount: input.bidAmount.toFixed(2),
        message: input.message,
        availability: input.availability,
      });

      await notifyUser({
        userId: job.homeownerId,
        type: "new_bid",
        title: "You have a new quote",
        message: `${ctx.user.name ?? "A handyman"} sent a quote for "${job.title}". Review it, choose your handyman and continue to payment when ready.`,
        link: `/jobs/${job.id}`,
      });

      const homeowner = await safeGetUserById(job.homeownerId);
      if (homeowner?.email) {
        void safeSendEmail("sendNewBidEmail", () =>
          sendNewBidEmail({
            to: homeowner.email!,
            homeownerName: homeowner.name,
            handymanName: ctx.user.name,
            jobTitle: job.title,
            bidAmount: input.bidAmount,
            jobId: job.id,
          })
        );
      }

      void safeSendSms("sendNewBidSms", () =>
        sendNewBidSms({
          user: homeowner,
          jobTitle: job.title,
          jobId: job.id,
        })
      );

      return { bidId };
    }),

  getForJob: protectedProcedure.input(z.object({ jobId: z.number() })).query(async ({ ctx, input }) => {
    const job = await getJobById(input.jobId);

    if (!job) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Job not found.",
      });
    }

    if (!canSeeDirectedJob(job,ctx.user)) throw new TRPCError({code:"NOT_FOUND"});
    if (isSystemExpiredJob(job) && ctx.user.role !== "admin") {
      throw new TRPCError({ code: "NOT_FOUND", message: "Job not found." });
    }

    const bidList = await getBidsForJob(input.jobId);

    const canViewAllBids = ctx.user.role === "admin" || job.homeownerId === ctx.user.id;

    const visibleBids = canViewAllBids
      ? bidList
      : bidList.filter((bid) => bid.handymanId === ctx.user.id);

    const enriched = await Promise.all(
      visibleBids.map(async (bid) => {
        const user = await safeGetUserById(bid.handymanId);
        const profile = await getHandymanProfile(bid.handymanId);

        return buildHandymanBidTrustFields({
          bid,
          user,
          profile,
        });
      })
    );

    return enriched;
  }),

  getForJobSummary: protectedProcedure
    .input(z.object({ jobId: z.number() }))
    .query(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);

      if (!job) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Job not found.",
        });
      }

      if (!canSeeDirectedJob(job,ctx.user)) throw new TRPCError({code:"NOT_FOUND"});
    if (isSystemExpiredJob(job) && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "NOT_FOUND", message: "Job not found." });
      }

      const bidList = await getBidsForJob(input.jobId);

      const canViewAllBids = ctx.user.role === "admin" || job.homeownerId === ctx.user.id;

      const visibleBids = canViewAllBids
        ? bidList
        : bidList.filter((bid) => bid.handymanId === ctx.user.id);

      const enrichedVisibleBids = await Promise.all(
        visibleBids.map(async (bid) => {
          const user = await safeGetUserById(bid.handymanId);
          const profile = await getHandymanProfile(bid.handymanId);

        return buildHandymanBidTrustFields({
          bid,
          user,
          profile,
        });
        })
      );

      return {
        visibleBids: enrichedVisibleBids,
        totalBidCount: bidList.length,
        hiddenBidCount: canViewAllBids ? 0 : Math.max(0, bidList.length - visibleBids.length),
        canViewAllBids,
      };
    }),

  getForHandyman: protectedProcedure.query(async ({ ctx }) => {
    const bidList = await getBidsForHandyman(ctx.user.id);
    const enriched = [];

    for (const bid of bidList) {
      const job = await getJobById(bid.jobId);

      // system_expired jobs are retained for Admin history only.
      if (!job || !canSeeDirectedJob(job,ctx.user)) continue;
      if (isSystemExpiredJob(job) && ctx.user.role !== "admin") {
        continue;
      }

      enriched.push({
        ...bid,
        jobTitle: job?.title,
        jobStatus: job?.status,
        jobLocation: job?.location,
      });
    }

    return enriched;
  }),

  accept: protectedProcedure.input(z.object({ bidId: z.number() })).mutation(async ({ ctx, input }) => {
    const bid = await getBidById(input.bidId);
    if (!bid) throw new TRPCError({ code: "NOT_FOUND" });

    const job = await getJobById(bid.jobId);
    if (!job) throw new TRPCError({ code: "NOT_FOUND" });

    if (job.homeownerId !== ctx.user.id) {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    if (job.status !== "open") {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Job is not open" });
    }

    const {amount,platformFee,handymanPayout}=await acceptMarketplaceQuote(input.bidId,ctx.user.id);

    await notifyUser({
      userId: bid.handymanId,
      type: "bid_accepted",
      title: "Bid accepted",
      message: `Your bid for "${job.title}" was accepted. Waiting for homeowner payment.`,
      link: "/handyman/dashboard",
    });

    const handyman = await safeGetUserById(bid.handymanId);
    if (handyman?.email) {
      void safeSendEmail("sendBidAcceptedEmail", () =>
        sendBidAcceptedEmail({
          to: handyman.email!,
          handymanName: handyman.name,
          jobTitle: job.title,
          bidAmount: amount,
          jobId: job.id,
        })
      );
    }

    void safeSendSms("sendPaymentNeededSms", () =>
      sendPaymentNeededSms({
        user: ctx.user,
        jobTitle: job.title,
        jobId: job.id,
      })
    );

    return { success: true, amount, platformFee, handymanPayout };
  }),

  reject: protectedProcedure.input(z.object({ bidId: z.number() })).mutation(async ({ ctx, input }) => {
    const bid = await getBidById(input.bidId);
    if (!bid) throw new TRPCError({ code: "NOT_FOUND" });

    const job = await getJobById(bid.jobId);
    if (!job) throw new TRPCError({ code: "NOT_FOUND" });

    if (job.homeownerId !== ctx.user.id) {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    if(job.status!=="open"||bid.status!=="pending")throw new TRPCError({code:"CONFLICT",message:"Only pending quotes can be declined."});
    await updateBidStatus(input.bidId, "rejected");

    if (job.status === "open") {
      await updateJob(job.id, { expiresAt: getFreshJobExpiryDate() });
    }

    return { success: true };
  }),
});

const paymentsRouter = router({
  getByJob: protectedProcedure.input(z.object({ jobId: z.number() })).query(async ({ ctx, input }) => {
    const job = await getJobById(input.jobId);
    if (!job) throw new TRPCError({ code: "NOT_FOUND" });

    if (
      job.homeownerId !== ctx.user.id &&
      job.selectedHandymanId !== ctx.user.id &&
      ctx.user.role !== "admin"
    ) {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    return getPaymentByJob(input.jobId);
  }),

  getHandymanEarnings: protectedProcedure.query(async ({ ctx }) => {
    const summary = await getHandymanPayoutSummary(ctx.user.id);

    return {
      payments: summary.completedPayments,
      completedQuotes: summary.completedQuotes,
      quoteEarnings: summary.quoteEarnings,
      payoutRequests: summary.payoutRequests,
      completedEarnings: summary.completedEarnings,
      pendingPayouts: summary.pendingPayouts,
      paidPayouts: summary.paidPayouts,
      availableBalance: summary.availableBalance,
      totalEarnings: summary.completedEarnings,
    };
  }),

  requestPayout: protectedProcedure
    .input(
      z.object({
        amount: z.number().positive(),
        payoutEmail: z.string().email(),
        notes: z.string().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.userType !== "handyman" && ctx.user.role !== "admin") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Only handymen can request payouts.",
        });
      }

      const summary = await getHandymanPayoutSummary(ctx.user.id);
      const availableBalance = parseFloat(summary.availableBalance);
      const requestedAmount = Number(input.amount.toFixed(2));

      if (requestedAmount <= 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Payout amount must be greater than zero.",
        });
      }

      if (requestedAmount > availableBalance) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: `You only have $${availableBalance.toFixed(2)} available to request.`,
        });
      }

      const payoutRequestId = await createPayoutRequest({
        handymanId: ctx.user.id,
        amount: requestedAmount.toFixed(2),
        payoutEmail: input.payoutEmail.trim(),
        notes: input.notes?.trim() || undefined,
        status: "pending",
      });

      await notifyUser({
        userId: ctx.user.id,
        type: "payout_requested",
        title: "Payout request submitted",
        message: `Your payout request for $${requestedAmount.toFixed(2)} has been submitted for review.`,
        link: "/handyman/earnings",
      });

      return {
        success: true,
        payoutRequestId,
      };
    }),

  getMyPayoutRequests: protectedProcedure.query(async ({ ctx }) => {
    return getPayoutRequestsByHandyman(ctx.user.id);
  }),

  updateStripeIntent: protectedProcedure
    .input(z.object({ jobId: z.number(), stripePaymentIntentId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const payment = await getPaymentByJob(input.jobId);
      if (!payment) throw new TRPCError({ code: "NOT_FOUND" });

      if (payment.homeownerId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      const job=await getJobById(input.jobId);
      if(!job||!job.selectedHandymanId||payment.stripePaymentIntentId!==input.stripePaymentIntentId)throw new TRPCError({code:"CONFLICT",message:"Payment does not match the checkout record."});
      const intent=await retrievePaymentIntent(input.stripePaymentIntentId);
      if(intent.status!=="succeeded"||!matchesIntent(intent,{id:payment.stripePaymentIntentId,amount:payment.amount,jobId:job.id,homeownerId:job.homeownerId,handymanId:job.selectedHandymanId}))throw new TRPCError({code:"CONFLICT",message:"Payment has not been confirmed."});
      await reconcilePayment(intent);
      return { success: true };
    }),
});

const reviewsRouter = router({
  create: protectedProcedure
    .input(
      z.object({
        jobId: z.number(),
        revieweeId: z.number(),
        rating: z.number().min(1).max(5).int(),
        comment: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });

      if (job.status !== "completed") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Job must be completed before leaving a review",
        });
      }

      if (job.homeownerId !== ctx.user.id && job.selectedHandymanId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      const existing = await getReviewForJob(input.jobId, ctx.user.id);
      if (existing) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "You already reviewed this job",
        });
      }

      await createReview({
        jobId: input.jobId,
        reviewerId: ctx.user.id,
        revieweeId: input.revieweeId,
        rating: input.rating,
        comment: input.comment,
      });

      if (job.selectedHandymanId === input.revieweeId) {
        await recalculateHandymanRating(input.revieweeId);
      }

      return { success: true };
    }),

  getForUser: publicProcedure.input(z.object({ userId: z.number() })).query(async ({ input }) => {
    const reviewList = await getReviewsForUser(input.userId);

    const enriched = await Promise.all(
      reviewList.map(async (r) => {
        const reviewer = await safeGetUserById(r.reviewerId);
        return { ...r, reviewerName: reviewer?.name };
      })
    );

    return enriched;
  }),

  getMyReview: protectedProcedure.input(z.object({ jobId: z.number() })).query(async ({ ctx, input }) => {
    return getReviewForJob(input.jobId, ctx.user.id);
  }),
});

const disputesRouter = router({
  create: protectedProcedure
    .input(z.object({ jobId: z.number(), reason: z.string().min(10) }))
    .mutation(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });

      if (job.homeownerId !== ctx.user.id && job.selectedHandymanId !== ctx.user.id) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      if (job.status !== "in_progress" && job.status !== "completed") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Can only dispute active or completed jobs",
        });
      }

      const existing = await getDisputeByJob(input.jobId);
      if (existing) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "A dispute already exists for this job",
        });
      }

      const disputeId = await openJobDispute(input.jobId,ctx.user.id,input.reason);

      const otherUserId =
        job.homeownerId === ctx.user.id ? job.selectedHandymanId : job.homeownerId;

      if (otherUserId) {
        await notifyUser({
          userId: otherUserId,
          type: "dispute_opened",
          title: "Dispute opened",
          message: `A dispute was opened for "${job.title}".`,
          link: `/jobs/${job.id}`,
        });

        const otherUser = await safeGetUserById(otherUserId);
        if (otherUser?.email) {
          void safeSendEmail("sendDisputeOpenedEmail", () =>
            sendDisputeOpenedEmail({
              to: otherUser.email!,
              recipientName: otherUser.name,
              jobTitle: job.title,
              reason: input.reason,
              jobId: job.id,
            })
          );
        }
      }

      return { disputeId };
    }),

  getByJob: protectedProcedure.input(z.object({ jobId: z.number() })).query(async ({ ctx, input }) => {
    const job = await getJobById(input.jobId);
    if (!job) throw new TRPCError({ code: "NOT_FOUND" });

    if (
      job.homeownerId !== ctx.user.id &&
      job.selectedHandymanId !== ctx.user.id &&
      ctx.user.role !== "admin"
    ) {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    return getDisputeByJob(input.jobId);
  }),

  getAll: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });

    const disputeList = await getAllDisputes();

    const enriched = await Promise.all(
      disputeList.map(async (d) => {
        const job = await getJobById(d.jobId);
        const initiator = await safeGetUserById(d.initiatedBy);
        return { ...d, jobTitle: job?.title, initiatorName: initiator?.name };
      })
    );

    return enriched;
  }),

  resolve: protectedProcedure
    .input(
      z.object({
        disputeId: z.number(),
        resolution: z.enum(["resolved_release", "resolved_refund"]),
        adminNotes: z.string(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });

      const allDisputes = await getAllDisputes();
      const dispute = allDisputes.find((d) => d.id === input.disputeId);

      if(!dispute||dispute.status!=="open")throw new TRPCError({code:"CONFLICT",message:"Only an open dispute can be resolved."});
      if (dispute) {
        const job = await getJobById(dispute.jobId);

        if (job) {
          const payment = await getPaymentByJob(job.id);

          if (payment) {
            if (input.resolution === "resolved_release") {
              if (!job.selectedHandymanId) {
                throw new TRPCError({
                  code: "BAD_REQUEST",
                  message: "This job does not have a selected handyman.",
                });
              }

              await releasePaymentToHandyman({
                jobId: job.id,
                handymanId: job.selectedHandymanId,
                fromDispute:true,
              });

              await resolveDispute(input.disputeId,input.resolution,input.adminNotes);

              await notifyUser({
                userId: job.selectedHandymanId,
                type: "dispute_resolved",
                title: "Dispute resolved",
                message: `A dispute for "${job.title}" was resolved and payment was released.`,
                link: "/handyman/earnings",
              });

              await notifyUser({
                userId: job.homeownerId,
                type: "dispute_resolved",
                title: "Dispute resolved",
                message: `The dispute for "${job.title}" was resolved and payment was released to the handyman.`,
                link: `/jobs/${job.id}`,
              });

              const homeowner = await safeGetUserById(job.homeownerId);
              const handyman = job.selectedHandymanId
                ? await safeGetUserById(job.selectedHandymanId)
                : null;

              if (homeowner?.email) {
                void safeSendEmail("sendDisputeResolvedEmail-homeowner", () =>
                  sendDisputeResolvedEmail({
                    to: homeowner.email!,
                    recipientName: homeowner.name,
                    jobTitle: job.title,
                    outcome: "Payment was released to the handyman.",
                    jobId: job.id,
                  })
                );
              }

              if (handyman?.email) {
                void safeSendEmail("sendDisputeResolvedEmail-handyman", () =>
                  sendDisputeResolvedEmail({
                    to: handyman.email!,
                    recipientName: handyman.name,
                    jobTitle: job.title,
                    outcome: "Payment was released.",
                    jobId: job.id,
                  })
                );
              }
            } else {
              if (!payment.stripePaymentIntentId||payment.status==="completed"||payment.stripeTransferId||payment.stripeTransferStatus!=="not_started")throw new TRPCError({code:"CONFLICT",message:"Payment has been released or cannot be verified. Manual reconciliation is required."});
              const refund=await stripe.refunds.create({payment_intent:payment.stripePaymentIntentId,amount:Math.round(Number(payment.amount)*100),reason:"requested_by_customer"},{idempotencyKey:"dispute-refund-"+dispute.id+"-"+payment.id});
              if(refund.status!=="succeeded")throw new TRPCError({code:"CONFLICT",message:"Stripe has not confirmed the refund. The dispute remains open."});

              await updatePayment(payment.id, { status: "refunded" });
              await updateJobStatus(job.id, "cancelled");
              await resolveDispute(input.disputeId,input.resolution,input.adminNotes);

              await notifyUser({
                userId: job.homeownerId,
                type: "dispute_resolved",
                title: "Dispute resolved",
                message: `The dispute for "${job.title}" was resolved and your payment was refunded.`,
                link: `/jobs/${job.id}`,
              });

              if (job.selectedHandymanId) {
                await notifyUser({
                  userId: job.selectedHandymanId,
                  type: "dispute_resolved",
                  title: "Dispute resolved",
                  message: `The dispute for "${job.title}" was resolved and the homeowner was refunded.`,
                  link: "/handyman/dashboard",
                });
              }

              const homeowner = await safeGetUserById(job.homeownerId);
              const handyman = job.selectedHandymanId
                ? await safeGetUserById(job.selectedHandymanId)
                : null;

              if (homeowner?.email) {
                void safeSendEmail("sendDisputeResolvedEmail-homeowner", () =>
                  sendDisputeResolvedEmail({
                    to: homeowner.email!,
                    recipientName: homeowner.name,
                    jobTitle: job.title,
                    outcome: "Your payment was refunded.",
                    jobId: job.id,
                  })
                );
              }

              if (handyman?.email) {
                void safeSendEmail("sendDisputeResolvedEmail-handyman", () =>
                  sendDisputeResolvedEmail({
                    to: handyman.email!,
                    recipientName: handyman.name,
                    jobTitle: job.title,
                    outcome: "The homeowner was refunded.",
                    jobId: job.id,
                  })
                );
              }
            }
          }
        }
      }

      return { success: true };
    }),
});

// Contact sharing is opt-in and confined to the accepted quote conversation.
const offPlatformPaymentPattern = /(?:e[\s-]?transfer|etransfer|cash\s+only|pay\s+(?:in\s+)?cash|outside\s+saskhandy|paypal|venmo|cash\s*app)/i;
async function canShareBookingContact(job: NonNullable<Awaited<ReturnType<typeof getJobById>>>, actorId:number, bidId?:number) {
  if (process.env.SASKHANDY_BOOKING_CONTACT !== "1" || job.status !== "in_progress" || !job.selectedBidId || !job.selectedHandymanId || bidId !== job.selectedBidId || ![job.homeownerId,job.selectedHandymanId].includes(actorId)) return false;
  const db=await getDb();
  const [bid, paymentRows, confirmation] = await Promise.all([getBidById(bidId),db.select().from(bookingPayments).where(eq(bookingPayments.jobId,job.id)).limit(2),db.select({id:bookingNotifications.id}).from(bookingNotifications).where(and(eq(bookingNotifications.userId,job.selectedHandymanId),eq(bookingNotifications.type,"payment_received"),eq(bookingNotifications.link,"/handyman/jobs/"+job.id))).limit(1)]);
  if(paymentRows.length!==1 || !confirmation.length)return false;
  const payment=paymentRows[0];
  return !!(bid && bid.jobId===job.id && bid.status==="accepted" && bid.handymanId===job.selectedHandymanId && payment && payment.status==="pending" && payment.stripePaymentIntentId && payment.homeownerId===job.homeownerId && payment.handymanId===job.selectedHandymanId && Number(payment.amount)===Number(bid.bidAmount));
}

const messagesRouter = router({
  contactPolicy: protectedProcedure.input(z.object({jobId:z.number().int().positive(),bidId:z.number().int().positive().optional()})).query(async({ctx,input})=>{
    const job=await getJobById(input.jobId);
    if(!job||!canSeeDirectedJob(job,ctx.user))throw new TRPCError({code:"NOT_FOUND"});
    return {enabled:process.env.SASKHANDY_BOOKING_CONTACT==="1",canShare:await canShareBookingContact(job,ctx.user.id,input.bidId)};
  }),
  getInbox: protectedProcedure.query(async ({ ctx }) => {
    const isHandyman = ctx.user.userType === "handyman";
    const allJobs = isHandyman
      ? await getJobsForHandyman(ctx.user.id)
      : await getJobsByHomeowner(ctx.user.id);

    const visibleJobs = allJobs.filter((job) => !isSystemExpiredJob(job));

    const conversationJobs = isHandyman
      ? visibleJobs
      : visibleJobs.filter((job) => !!job.selectedHandymanId);

    const conversations = await Promise.all(
      conversationJobs.map(async (job) => {
        const generalMessages = await getMessagesForJob(job.id);
        const bidMessages = job.selectedBidId
          ? await getMessagesForBid(job.id, job.selectedBidId)
          : [];

        const messageMap = new Map<number, (typeof generalMessages)[number]>();
        [...generalMessages, ...bidMessages].forEach((message) => {
          messageMap.set(message.id, message);
        });

        const conversationMessages = Array.from(messageMap.values()).sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        const latestMessage = conversationMessages.at(-1) ?? null;

        const generalUnread = await getUnreadCount(job.id, ctx.user.id);
        const bidUnread = job.selectedBidId
          ? await getUnreadCountForBid(job.id, job.selectedBidId, ctx.user.id)
          : 0;

        const otherPartyId = isHandyman ? job.homeownerId : job.selectedHandymanId;
        const otherParty = otherPartyId ? await safeGetUserById(otherPartyId) : null;
        const lastSender = latestMessage ? await safeGetUserById(latestMessage.senderId) : null;

        return {
          id: job.id,
          title: job.title,
          status: job.status,
          location: job.location,
          selectedBidId: job.selectedBidId,
          updatedAt: job.updatedAt,
          createdAt: job.createdAt,
          otherPartyName:
            otherParty?.name ?? (isHandyman ? "Homeowner" : "Handyman"),
          unreadCount: generalUnread + bidUnread,
          lastMessage: latestMessage
            ? {
                content: latestMessage.content,
                createdAt: latestMessage.createdAt,
                senderId: latestMessage.senderId,
                senderName: lastSender?.name ?? null,
              }
            : null,
        };
      })
    );

    return conversations.sort((a, b) => {
      const aTime = new Date(a.lastMessage?.createdAt ?? a.updatedAt ?? a.createdAt).getTime();
      const bTime = new Date(b.lastMessage?.createdAt ?? b.updatedAt ?? b.createdAt).getTime();
      return bTime - aTime;
    });
  }),

  create: protectedProcedure
    .input(
      z.object({
        jobId: z.number(),
        bidId: z.number().optional(),
        content: z.string().min(1).max(2000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });

      if (!canSeeDirectedJob(job,ctx.user)) throw new TRPCError({code:"NOT_FOUND"});
    if (isSystemExpiredJob(job) && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "NOT_FOUND", message: "Job not found." });
      }

      let recipientUserId: number | null | undefined = null;

      if (input.bidId) {
        const bid = await getBidById(input.bidId);

        if (!bid || bid.jobId !== input.jobId) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Bid not found for this job.",
          });
        }

        const isHomeowner = job.homeownerId === ctx.user.id;
        const isBidHandyman = bid.handymanId === ctx.user.id;
        const isAdmin = ctx.user.role === "admin";

        if (!isHomeowner && !isBidHandyman && !isAdmin) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }

        recipientUserId = isHomeowner ? bid.handymanId : job.homeownerId;
      } else {
        const isHomeowner = job.homeownerId === ctx.user.id;
        const isSelectedHandyman = job.selectedHandymanId === ctx.user.id;
        const isAdmin = ctx.user.role === "admin";

        if (!isHomeowner && !isSelectedHandyman && !isAdmin) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }

        if (!job.selectedHandymanId && !isAdmin) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "This job does not have an accepted handyman yet. Use bid chat instead.",
          });
        }

        recipientUserId = isHomeowner ? job.selectedHandymanId : job.homeownerId;
      }

      const shareEnabled=process.env.SASKHANDY_BOOKING_CONTACT==="1";
      const explicitVisitDetails=/\b(?:job address|street address|home address|my address|address is|postal code)\b/i.test(input.content);
      if ((shareEnabled && offPlatformPaymentPattern.test(input.content)) || ((containsRestrictedContactInfo(input.content) || (shareEnabled && explicitVisitDetails)) && !await canShareBookingContact(job,ctx.user.id,input.bidId))) {
        if(!shareEnabled)throwRestrictedContactError();
        throw new TRPCError({code:"BAD_REQUEST",message:offPlatformPaymentPattern.test(input.content)?"Keep all job payments on SaskHandy.":"Contact details can be shared in the accepted quote conversation after payment is secured. Review the job to accept the quote or complete payment."});
      }

      if (job.status === "open" && job.homeownerId === ctx.user.id) {
        await updateJob(job.id, { expiresAt: getFreshJobExpiryDate() });
      }

      const msg = await createMessage({
        jobId: input.jobId,
        bidId: input.bidId,
        senderId: ctx.user.id,
        content: input.content,
      });

      if (recipientUserId && recipientUserId !== ctx.user.id) {
        await notifyUser({
          userId: recipientUserId,
          type: "new_message",
          title: "New message",
          message: `You have a new message about "${job.title}".`,
          link: `/jobs/${job.id}`,
        });

        const recipient = await safeGetUserById(recipientUserId);

        if (recipient?.email) {
          void safeSendEmail("sendNewMessageEmail", () =>
            sendNewMessageEmail({
              to: recipient.email!,
              recipientName: recipient.name,
              senderName: ctx.user.name,
              jobTitle: job.title,
              jobId: job.id,
            })
          );
        }

        void safeSendSms("sendNewMessageSms", () =>
          sendNewMessageSms({
            user: recipient,
            jobTitle: job.title,
          })
        );
      }

      return { messageId: msg?.id };
    }),

  getForJob: protectedProcedure
    .input(
      z.object({
        jobId: z.number(),
        bidId: z.number().optional(),
        includeJobThread: z.boolean().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const job = await getJobById(input.jobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });

      if (!canSeeDirectedJob(job,ctx.user)) throw new TRPCError({code:"NOT_FOUND"});
    if (isSystemExpiredJob(job) && ctx.user.role !== "admin") {
        throw new TRPCError({ code: "NOT_FOUND", message: "Job not found." });
      }

      let jobMessages;

      if (input.bidId) {
        const bid = await getBidById(input.bidId);

        if (!bid || bid.jobId !== input.jobId) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Bid not found for this job.",
          });
        }

        const isHomeowner = job.homeownerId === ctx.user.id;
        const isBidHandyman = bid.handymanId === ctx.user.id;
        const isAdmin = ctx.user.role === "admin";

        if (!isHomeowner && !isBidHandyman && !isAdmin) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }

        const bidMessages = await getMessagesForBid(input.jobId, input.bidId);

        if (input.includeJobThread && (isAdmin || isHomeowner || (job.selectedBidId===bid.id && job.selectedHandymanId===ctx.user.id))) {
          const generalJobMessages = await getMessagesForJob(input.jobId);
          const messageMap = new Map<number, any>();

          [...bidMessages, ...generalJobMessages].forEach((msg) => {
            messageMap.set(msg.id, msg);
          });

          jobMessages = Array.from(messageMap.values()).sort(
            (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
          );
        } else {
          jobMessages = bidMessages;
        }
      } else {
        const isHomeowner = job.homeownerId === ctx.user.id;
        const isSelectedHandyman = job.selectedHandymanId === ctx.user.id;
        const isAdmin = ctx.user.role === "admin";

        if (!isHomeowner && !isSelectedHandyman && !isAdmin) {
          throw new TRPCError({ code: "FORBIDDEN" });
        }

        jobMessages = await getMessagesForJob(input.jobId);
      }

      const enriched = await Promise.all(
        jobMessages.map(async (msg) => {
          const sender = await safeGetUserById(msg.senderId);

          return {
            ...msg,
            senderName: sender?.name,
            isRead: msg.readBy ? JSON.parse(msg.readBy).includes(ctx.user.id) : false,
          };
        })
      );

      for (const msg of jobMessages) {
        if (msg.senderId !== ctx.user.id) {
          await markMessageAsRead(msg.id, ctx.user.id);
        }
      }

      return enriched;
    }),

  getUnreadCount: protectedProcedure
    .input(
      z.object({
        jobId: z.number(),
        bidId: z.number().optional(),
        includeJobThread: z.boolean().optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      if (input.bidId) {
        const bidUnread = await getUnreadCountForBid(
          input.jobId,
          input.bidId,
          ctx.user.id
        );

        if (input.includeJobThread) {
          const jobUnread = await getUnreadCount(input.jobId, ctx.user.id);
          return bidUnread + jobUnread;
        }

        return bidUnread;
      }

      return getUnreadCount(input.jobId, ctx.user.id);
    }),
});


const reportsRouter = router({
  create: protectedProcedure
    .input(
      z.object({
        reportedUserId: z.number().optional(),
        jobId: z.number().optional(),
        bidId: z.number().optional(),
        messageId: z.number().optional(),
        reason: z.enum([
          "unsafe",
          "suspicious_profile",
          "inappropriate_message",
          "off_platform_payment",
          "false_information",
          "other",
        ]),
        details: z.string().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (!input.reportedUserId && !input.jobId && !input.bidId && !input.messageId) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Please choose something to report.",
        });
      }

      let jobId = input.jobId;
      let reportedUserId = input.reportedUserId;

      if (input.bidId) {
        const bid = await getBidById(input.bidId);
        if (!bid) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Bid not found." });
        }

        jobId = jobId ?? bid.jobId;
        reportedUserId = reportedUserId ?? bid.handymanId;
      }

      if (jobId) {
        const job = await getJobById(jobId);
        if (!job) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Job not found." });
        }

        const isHomeowner = job.homeownerId === ctx.user.id;
        const isSelectedHandyman = job.selectedHandymanId === ctx.user.id;
        const isAdmin = ctx.user.role === "admin";

        if (!isHomeowner && !isSelectedHandyman && !isAdmin) {
          const bid = input.bidId ? await getBidById(input.bidId) : null;
          const isBidHandyman = bid?.handymanId === ctx.user.id;

          if (!isBidHandyman) {
            throw new TRPCError({ code: "FORBIDDEN" });
          }
        }
      }

      const reportId = await createReport({
        reporterUserId: ctx.user.id,
        reportedUserId: reportedUserId ?? null,
        jobId: jobId ?? null,
        bidId: input.bidId ?? null,
        messageId: input.messageId ?? null,
        reason: input.reason,
        details: input.details?.trim() || null,
        status: "open",
      });

      await notifyUser({
        userId: ctx.user.id,
        type: "system",
        title: "Report received",
        message: "Thanks for reporting your concern. The SaskHandy team will review it.",
        link: jobId ? `/jobs/${jobId}` : "/support",
      });

      return { success: true, reportId };
    }),

  getAll: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    return getAllReports();
  }),

  updateStatus: protectedProcedure
    .input(
      z.object({
        reportId: z.number(),
        status: z.enum(["open", "reviewing", "resolved", "dismissed"]),
        adminNotes: z.string().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });

      await updateReportStatus(input.reportId, {
        status: input.status,
        adminNotes: input.adminNotes?.trim() || null,
      });

      return { success: true };
    }),
});


const notificationsRouter = router({
  getMine: protectedProcedure
    .input(z.object({ limit: z.number().min(1).max(100).default(20) }).optional())
    .query(async ({ ctx, input }) => {
      return getNotificationsForUser(ctx.user.id, input?.limit ?? 20);
    }),

  getUnreadCount: protectedProcedure.query(async ({ ctx }) => {
    return getUnreadNotificationCount(ctx.user.id);
  }),

  markRead: protectedProcedure.input(z.object({ notificationId: z.number() })).mutation(async ({ ctx, input }) => {
    await markNotificationRead(input.notificationId, ctx.user.id);
    return { success: true };
  }),

  markAllRead: protectedProcedure.mutation(async ({ ctx }) => {
    await markAllNotificationsRead(ctx.user.id);
    return { success: true };
  }),
});

const adminRouter = router({
  bookingAttention: protectedProcedure.query(async({ctx})=>{
    if(ctx.user.role!=="admin")throw new TRPCError({code:"FORBIDDEN"});
    if(process.env.SASKHANDY_BOOKING_CONTACT!=="1")return {enabled:false,rows:[]};
    const db=await getDb(),now=new Date(),cutoff=new Date(now.getTime()-86400000);
    const fields={jobId:bookingJobs.id,title:bookingJobs.title,status:bookingJobs.status};
    const [quotes,payment]=await Promise.all([
      db.select(fields).from(bookingJobs).where(and(eq(bookingJobs.status,"open"),or(isNull(bookingJobs.expiresAt),gt(bookingJobs.expiresAt,now)),sql`EXISTS (SELECT 1 FROM ${bookingBids} WHERE ${bookingBids.jobId}=${bookingJobs.id} AND ${bookingBids.status}='pending' AND ${bookingBids.createdAt}<=${cutoff})`)).orderBy(asc(bookingJobs.createdAt)).limit(25),
      db.select(fields).from(bookingJobs).innerJoin(bookingBids,eq(bookingBids.id,bookingJobs.selectedBidId)).where(and(eq(bookingJobs.status,"awaiting_payment"),eq(bookingBids.jobId,bookingJobs.id),eq(bookingBids.status,"accepted"),lte(bookingBids.updatedAt,cutoff))).orderBy(asc(bookingBids.updatedAt)).limit(25)
    ]);
    const appointments=process.env.SASKHANDY_V2_APPOINTMENTS==="1"?await db.select({...fields,endAt:bookingAppointments.endAt}).from(bookingJobs).innerJoin(bookingAppointments,eq(bookingAppointments.jobId,bookingJobs.id)).where(and(eq(bookingJobs.status,"in_progress"),eq(bookingAppointments.status,"confirmed"),eq(bookingAppointments.homeownerId,bookingJobs.homeownerId),eq(bookingAppointments.handymanId,bookingJobs.selectedHandymanId),lte(bookingAppointments.endAt,cutoff))).orderBy(asc(bookingAppointments.endAt)).limit(25):[];
    return {enabled:true,rows:[...quotes.map(j=>({...j,reason:"Quote awaiting decision (24h+)"})),...payment.map(j=>({...j,reason:"Accepted quote awaiting payment (24h+)"})),...appointments.map(j=>({jobId:j.jobId,title:j.title,status:j.status,reason:"Appointment ended 24h+ ago; job still in progress"}))]};
  }),

  matchingHealth: protectedProcedure.query(async ({ctx})=>{
    if(ctx.user.role!=="admin")throw new TRPCError({code:"FORBIDDEN"});
    return matchingEnabled()?getMatchingHealth():null;
  }),
  getReferralJobs: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    return getAllReferralJobsForAdmin();
  }),
  getReferralActivity: protectedProcedure
    .input(z.object({ referralJobId: z.number().int().positive() }))
    .query(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const job = await getReferralJobById(input.referralJobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });
      return getReferralWorkflowEvents(job.id, true);
    }),

  recordReferralActivity: protectedProcedure
    .input(z.object({
      referralJobId: z.number().int().positive(),
      type: z.enum(["outreach", "contacted", "inspection", "note"]),
      note: z.string().trim().min(3).max(1500),
      scheduledFor: z.string().datetime().nullable().optional(),
    }))
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
      const job = await getReferralJobById(input.referralJobId);
      if (!job) throw new TRPCError({ code: "NOT_FOUND" });
      if (["completed", "cancelled", "declined"].includes(job.status)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "This referral is closed." });
      }
      if (!["inspection", "outreach"].includes(input.type) && input.scheduledFor) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Only inspections and admin outreach reminders may have a scheduled date." });
      }
      await addReferralWorkflowEvent({
        referralJobId: job.id,
        actorUserId: ctx.user.id,
        type: input.type,
        note: input.note,
        scheduledFor: input.scheduledFor ? new Date(input.scheduledFor) : null,
        privateToAdmin: true,
      });
      return { success: true };
    }),

  createReferralJob: protectedProcedure
    .input(
      z.object({
        handymanId: z.number().int().positive(),
        homeownerName: z.string().trim().min(1).max(255),
        homeownerEmail: z.union([z.string().trim().email().max(320), z.literal("")]).optional(),
        homeownerPhone: z.string().trim().max(30).optional(),
        address: z.string().trim().max(500).optional(),
        title: z.string().trim().min(3).max(255),
        description: z.string().trim().min(10).max(10000),
        category: z.string().trim().min(1).max(100),
        photos: z.array(z.string().url()).max(8).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });

      const handyman = await safeGetUserById(input.handymanId);
      if (!handyman || handyman.userType !== "handyman") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Select a valid handyman account.",
        });
      }

      let referralJobId: number;
      try {
        referralJobId = await createReferralJob({
          createdByAdminId: ctx.user.id,
          handymanId: handyman.id,
          homeownerName: input.homeownerName,
          homeownerEmail: input.homeownerEmail?.trim() || null,
          homeownerPhone: input.homeownerPhone?.trim() || null,
          address: input.address?.trim() || null,
          title: input.title,
          description: input.description,
          category: input.category,
          photos: input.photos ?? [],
        });
      } catch (error) {
        if (error instanceof ReferralEligibilityError) {
          throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
        }
        throw error;
      }

      await notifyUser({
        userId: handyman.id,
        type: "system",
        title: "New SaskHandy referral",
        message: `You have been assigned a new referral: "${input.title}". Review it in your dashboard.`,
        link: "/handyman/dashboard",
      });

      return { referralJobId };
    }),
  getUsers: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    return getAllUsers();
  }),

  getJobs: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    return getAllJobsForAdmin();
  }),

  deleteJob: protectedProcedure.input(z.object({ jobId: z.number() })).mutation(async ({ ctx, input }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    const job = await getJobById(input.jobId);

    if (!job) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Job not found",
      });
    }

    if(accountManagementEnabled()){const db=await getDb();const [record]=await db.select({id:externalJobCompletions.jobId}).from(externalJobCompletions).where(eq(externalJobCompletions.jobId,input.jobId)).limit(1);if(record)throw new TRPCError({code:"CONFLICT",message:"External completion history must be preserved."});}
    await adminDeleteJobById(input.jobId);

    return { success: true };
  }),

  deleteUser: protectedProcedure.input(z.object({ userId: z.number() })).mutation(async ({ ctx, input }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN", message: "Admin access required" });
    }

    if (ctx.user.id === input.userId) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "You cannot delete your own admin account.",
      });
    }

    const user = await safeGetUserById(input.userId);

    if (!user) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "User not found",
      });
    }

    if (user.role === "admin") {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Admin users cannot be deleted from this action.",
      });
    }

    await deleteUserById(input.userId);

    return { success: true };
  }),

  getStats: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });

    const userList = await getAllUsers();
    const openJobList = await getOpenJobs(1000);
    const disputeList = await getAllDisputes();
    const payoutRequestList = await getAllPayoutRequests();

    return {
      totalUsers: userList.length,
      homeowners: userList.filter((u) => u.userType === "homeowner").length,
      handymen: userList.filter((u) => u.userType === "handyman").length,
      openJobs: openJobList.length,
      openDisputes: disputeList.filter((d) => d.status === "open").length,
      pendingPayoutRequests: payoutRequestList.filter((p) => p.status === "pending").length,
    };
  }),

  getInsuranceQueue: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });
    return getHandymanProfilesForAdmin();
  }),

  setInsuranceVerification: protectedProcedure
    .input(
      z.object({
        userId: z.number(),
        insuranceVerified: z.boolean(),
        rejectionReason: z.string().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });

      await setHandymanInsuranceVerification(
        input.userId,
        input.insuranceVerified,
        input.rejectionReason?.trim() || null
      );

      await notifyUser({
        userId: input.userId,
        type: "system",
        title: input.insuranceVerified ? "Insurance approved" : "Insurance review update",
        message: input.insuranceVerified
          ? "Your insurance document has been approved and can now appear as verified on your SaskHandy profile."
          : `Your insurance document was not approved. ${
              input.rejectionReason?.trim() ||
              "The rejected file has been removed. Please upload a clearer or updated document from your profile page."
            }`,
        link: "/handyman/profile",
      });

      return { success: true };
    }),

  setIdentityVerification: protectedProcedure
    .input(
      z.object({
        userId: z.number(),
        status: z.enum(["not_submitted", "pending", "approved", "rejected"]),
        rejectionReason: z.string().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });

      await setHandymanIdentityVerification(input.userId, {
        status: input.status,
        reviewedBy: ctx.user.id,
        rejectionReason: input.rejectionReason?.trim() || null,
      });

      if (input.status === "approved" || input.status === "rejected") {
        await notifyUser({
          userId: input.userId,
          type: "system",
          title: input.status === "approved" ? "ID name matched" : "ID verification update",
          message:
            input.status === "approved"
              ? "Your ID name match has been approved and can now appear on your SaskHandy profile."
              : `Your ID verification was not approved. ${
                  input.rejectionReason?.trim() ||
                  "The rejected file has been removed. Please upload a clearer document that matches your profile name."
                }`,
          link: "/handyman/profile",
        });
      }

      return { success: true };
    }),

  setCriminalRecordCheckStatus: protectedProcedure
    .input(
      z.object({
        userId: z.number(),
        status: z.enum(["not_submitted", "pending", "reviewed", "rejected", "expired"]),
        expiresAt: z.string().datetime().optional(),
        notes: z.string().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });

      await setHandymanCriminalRecordCheckStatus(input.userId, {
        status: input.status,
        reviewedBy: ctx.user.id,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        notes: input.notes?.trim() || null,
      });

      if (input.status === "reviewed" || input.status === "rejected") {
        await notifyUser({
          userId: input.userId,
          type: "system",
          title:
            input.status === "reviewed"
              ? "Criminal record check reviewed"
              : "Criminal record check update",
          message:
            input.status === "reviewed"
              ? "Your criminal record check document has been reviewed and can now appear on your SaskHandy profile."
              : `Your criminal record check document was not approved. ${
                  input.notes?.trim() ||
                  "The rejected file has been removed. Please upload a clearer or updated document from your profile page."
                }`,
          link: "/handyman/profile",
        });
      }

      return { success: true };
    }),

  setTradeLicenseVerification: protectedProcedure
    .input(
      z.object({
        userId: z.number(),
        status: z.enum(["not_submitted", "pending", "approved", "rejected"]),
        rejectionReason: z.string().max(1000).optional(),
        notes: z.string().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") throw new TRPCError({ code: "FORBIDDEN" });

      await setHandymanTradeLicenseVerification(input.userId, {
        status: input.status,
        reviewedBy: ctx.user.id,
        rejectionReason: input.rejectionReason?.trim() || null,
        notes: input.notes?.trim() || null,
      });

      if (input.status === "approved" || input.status === "rejected") {
        await notifyUser({
          userId: input.userId,
          type: "system",
          title: input.status === "approved" ? "Trade licence verified" : "Trade licence update",
          message:
            input.status === "approved"
              ? "Your trade licence has been verified and can now appear on your SaskHandy profile."
              : `Your trade licence was not approved. ${
                  input.rejectionReason?.trim() ||
                  "The rejected file has been removed. Please upload a clearer, valid, or matching licence document from your profile page."
                }`,
          link: "/handyman/profile",
        });
      }

      return { success: true };
    }),

  getPayoutRequests: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    const payoutRequestList = await getAllPayoutRequests();

    const enriched = await Promise.all(
      payoutRequestList.map(async (request) => {
        const user = await safeGetUserById(request.handymanId);
        return {
          ...request,
          handymanName: user?.name ?? null,
          handymanEmail: user?.email ?? null,
        };
      })
    );

    return enriched;
  }),

  updatePayoutRequestStatus: protectedProcedure
    .input(
      z.object({
        payoutRequestId: z.number(),
        status: z.enum(["paid", "rejected"]),
        adminNotes: z.string().max(1000).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      const payoutRequest = await getPayoutRequestById(input.payoutRequestId);

      if (!payoutRequest) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Payout request not found.",
        });
      }

      if (payoutRequest.status !== "pending") {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Only pending payout requests can be updated.",
        });
      }

      await updatePayoutRequest(input.payoutRequestId, {
        status: input.status,
        adminNotes: input.adminNotes?.trim() || undefined,
        paidAt: input.status === "paid" ? new Date() : null,
      } as any);

      await notifyUser({
        userId: payoutRequest.handymanId,
        type: input.status === "paid" ? "payout_paid" : "payout_rejected",
        title: input.status === "paid" ? "Payout marked paid" : "Payout request rejected",
        message:
          input.status === "paid"
            ? `Your payout request for $${parseFloat(payoutRequest.amount).toFixed(2)} has been marked as paid.`
            : `Your payout request for $${parseFloat(payoutRequest.amount).toFixed(2)} was rejected.`,
        link: "/handyman/earnings",
      });

      const handyman = await safeGetUserById(payoutRequest.handymanId);
      if (handyman?.email) {
        if (input.status === "paid") {
          void safeSendEmail("sendPayoutPaidEmail", () =>
            sendPayoutPaidEmail({
              to: handyman.email!,
              handymanName: handyman.name,
              amount: parseFloat(payoutRequest.amount),
            })
          );
        } else {
          void safeSendEmail("sendPayoutRejectedEmail", () =>
            sendPayoutRejectedEmail({
              to: handyman.email!,
              handymanName: handyman.name,
              amount: parseFloat(payoutRequest.amount),
              adminNotes: input.adminNotes ?? null,
            })
          );
        }
      }

      return { success: true };
    }),

  getFlaggedUsers: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    const users = await getAllUsers();
    const disputes = await getAllDisputes();

    const flaggedMap = new Map<
      number,
      {
        userId: number;
        name: string | null;
        email: string | null;
        reasons: string[];
        openDisputes: number;
        totalDisputes: number;
      }
    >();

    for (const dispute of disputes) {
      const job = await getJobById(dispute.jobId);
      if (!job) continue;

      const involvedUserIds = [job.homeownerId, job.selectedHandymanId].filter(
        (value): value is number => typeof value === "number"
      );

      for (const userId of involvedUserIds) {
        const user = users.find((u) => u.id === userId);
        if (!user) continue;

        const existing =
          flaggedMap.get(userId) ?? {
            userId,
            name: user.name ?? null,
            email: user.email ?? null,
            reasons: [],
            openDisputes: 0,
            totalDisputes: 0,
          };

        existing.totalDisputes += 1;

        if (dispute.status === "open") {
          existing.openDisputes += 1;
        }

        flaggedMap.set(userId, existing);
      }
    }

    const flaggedUsers = Array.from(flaggedMap.values())
      .map((item) => {
        const reasons: string[] = [];

        if (item.openDisputes > 0) {
          reasons.push(`${item.openDisputes} open dispute${item.openDisputes > 1 ? "s" : ""}`);
        }

        if (item.totalDisputes >= 2) {
          reasons.push(`${item.totalDisputes} total disputes`);
        }

        return {
          ...item,
          reasons,
        };
      })
      .filter((item) => item.reasons.length > 0)
      .sort((a, b) => {
        if (b.openDisputes !== a.openDisputes) return b.openDisputes - a.openDisputes;
        return b.totalDisputes - a.totalDisputes;
      });

    return flaggedUsers;
  }),
});

const supportRouter = router({
  getFaqs: publicProcedure.query(() => {
    return [
      {
        id: "payments",
        title: "How do payments work?",
        answer:
          "When a homeowner accepts a bid, payment is collected through Stripe and held by SaskHandy until the job is marked complete.",
      },
      {
        id: "awaiting-payment",
        title: "Why is my job awaiting payment?",
        answer:
          "That means a bid has been accepted, but the payment has not been completed or confirmed yet.",
      },
      {
        id: "disputes",
        title: "How do disputes work?",
        answer:
          "If something goes wrong during or after the job, a dispute can be opened. Admin reviews the case and can release payment or refund the homeowner.",
      },
      {id:"missed-appointment",title:"What if someone misses an appointment?",answer:"Open the job after the confirmed appointment time, report the missed visit or propose an agreed refund. A report does not establish fault or automatically move money."},
      {id:"extra-work",title:"What if more work is needed?",answer:"The professional can send a separate quote for additional work from the active job. The original payment stays unchanged; review the new scope and approve payment before extra work starts."},
      {id:"repeat-booking",title:"How can I hire the same professional again?",answer:"Open My Home to book a published appointment or request a private quote. Recurring requests can ask the same professional for a new quote on a schedule; they never charge automatically."},
      {
        id: "identity-check",
        title: "What does ID Name Matched mean?",
        answer:
          "It means the handyman uploaded identification and SaskHandy confirmed the name on the ID matches the name on their profile.",
      },
      {
        id: "gold-shield",
        title: "What does Gold Shield mean?",
        answer:
          "Gold Shield means the handyman has ID Name Matched and Criminal Record Check Reviewed badges. It helps homeowners review trust signals, but it does not replace your own judgment.",
      },
      {
        id: "external-reviews",
        title: "What are external reviews?",
        answer:
          "Some handymen may link to Google, Facebook, or website reviews while they build SaskHandy reviews. These links are shown as external review sources.",
      },
      {
        id: "insurance",
        title: "What does insurance reviewed mean?",
        answer:
          "It means the handyman uploaded an insurance document and it was reviewed by admin.",
      },
      {
        id: "payouts",
        title: "When does a handyman get paid?",
        answer:
          "After completed jobs, handymen can request a manual payout. Payout requests should be submitted by end of day Friday, and approved payouts are processed on Saturday.",
      },
    ];
  }),

  createTicket: protectedProcedure
    .input(
      z.object({
        subject: z.string().min(3).max(255),
        category: z.enum(["general", "payments", "dispute", "account", "insurance", "technical"]),
        content: z.string().min(10),
        jobId: z.number().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const ticketId = await createSupportTicket({
        userId: ctx.user.id,
        subject: input.subject,
        category: input.category,
        content: input.content,
        jobId: input.jobId,
      });

      await addSupportTicketMessage({
        ticketId,
        senderId: ctx.user.id,
        senderRole: "user",
        content: input.content,
      });

      return { ticketId };
    }),

  getMine: protectedProcedure.query(async ({ ctx }) => {
    const tickets = await getSupportTicketsForUser(ctx.user.id);

    return tickets.map((ticket) => ({
      ...ticket,
      submitterName: ctx.user.name ?? null,
      submitterEmail: ctx.user.email ?? null,
      submitterUserType: ctx.user.userType ?? null,
    }));
  }),

  getAll: protectedProcedure.query(async ({ ctx }) => {
    if (ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    const tickets = await getAllSupportTickets();

    return Promise.all(
      tickets.map(async (ticket) => {
        const submitter = await safeGetUserById(ticket.userId);

        return {
          ...ticket,
          submitterName: submitter?.name ?? null,
          submitterEmail: submitter?.email ?? null,
          submitterUserType: submitter?.userType ?? null,
        };
      })
    );
  }),

  getById: protectedProcedure.input(z.object({ ticketId: z.number() })).query(async ({ ctx, input }) => {
    const ticket = await getSupportTicketById(input.ticketId);
    if (!ticket) throw new TRPCError({ code: "NOT_FOUND" });

    if (ticket.userId !== ctx.user.id && ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    const submitter = await safeGetUserById(ticket.userId);

    return {
      ...ticket,
      submitterName: submitter?.name ?? null,
      submitterEmail: submitter?.email ?? null,
      submitterUserType: submitter?.userType ?? null,
    };
  }),

  getMessages: protectedProcedure.input(z.object({ ticketId: z.number() })).query(async ({ ctx, input }) => {
    const ticket = await getSupportTicketById(input.ticketId);
    if (!ticket) throw new TRPCError({ code: "NOT_FOUND" });

    if (ticket.userId !== ctx.user.id && ctx.user.role !== "admin") {
      throw new TRPCError({ code: "FORBIDDEN" });
    }

    const ticketMessages = await getSupportTicketMessages(input.ticketId);

    return Promise.all(
      ticketMessages.map(async (message) => {
        const sender = await safeGetUserById(message.senderId);

        return {
          ...message,
          senderName: sender?.name ?? null,
          senderEmail: sender?.email ?? null,
          senderUserType: sender?.userType ?? null,
        };
      })
    );
  }),

  reply: protectedProcedure
    .input(
      z.object({
        ticketId: z.number(),
        content: z.string().min(1).max(3000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const ticket = await getSupportTicketById(input.ticketId);
      if (!ticket) throw new TRPCError({ code: "NOT_FOUND" });

      const isAdmin = ctx.user.role === "admin";
      const isOwner = ticket.userId === ctx.user.id;

      if (!isAdmin && !isOwner) {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      await addSupportTicketMessage({
        ticketId: input.ticketId,
        senderId: ctx.user.id,
        senderRole: isAdmin ? "admin" : "user",
        content: input.content,
      });

      return { success: true };
    }),

  updateStatus: protectedProcedure
    .input(
      z.object({
        ticketId: z.number(),
        status: z.enum(["open", "replied", "closed"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (ctx.user.role !== "admin") {
        throw new TRPCError({ code: "FORBIDDEN" });
      }

      await updateSupportTicketStatus(input.ticketId, input.status);
      return { success: true };
    }),
});

export const appRouter = router({
  smsAdmin: smsAdminRouter,
  accountManagement: accountAdminRouter,
  externalJobAdmin: externalJobAdminRouter,
  commission: commissionRouter,
  system: systemRouter,
  auth: authRouter,
  handymanProfiles: handymanProfilesRouter,
  jobs: jobsRouter,
  appointments: appointmentRouter,
  myHome: myHomeRouter,
  proTools: proToolsRouter,
  instantBooking: instantBookingRouter,
  refunds: refundRouter,
  serviceWorkflows: serviceWorkflowsRouter,
  referralJobs: referralJobsRouter,
  quotes: quotesRouter,
  workReviews: workReviewsRouter,
  bids: bidsRouter,
  payments: paymentsRouter,
  reviews: reviewsRouter,
  disputes: disputesRouter,
  reports: reportsRouter,
  messages: messagesRouter,
  notifications: notificationsRouter,
  admin: adminRouter,
  support: supportRouter,
  stripe: stripeRouter,
});

export type AppRouter = typeof appRouter;
