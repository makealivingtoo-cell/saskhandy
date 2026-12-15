import {
  boolean,
  date,
  decimal,
  int,
  index,
  uniqueIndex,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";

// ─── Users ────────────────────────────────────────────────────────────────────
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  passwordHash: varchar("passwordHash", { length: 255 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  userType: mysqlEnum("userType", ["homeowner", "handyman", "unset"])
    .default("unset")
    .notNull(),

  emailVerified: boolean("emailVerified").default(false).notNull(),
  emailVerifiedAt: timestamp("emailVerifiedAt"),

  termsVersionAccepted: varchar("termsVersionAccepted", { length: 32 }),
  termsAcceptedAt: timestamp("termsAcceptedAt"),
  privacyVersionAccepted: varchar("privacyVersionAccepted", { length: 32 }),
  privacyAcceptedAt: timestamp("privacyAcceptedAt"),
  ageConfirmedAt: timestamp("ageConfirmedAt"),
  marketingOptIn: boolean("marketingOptIn").default(false).notNull(),
  marketingOptInAt: timestamp("marketingOptInAt"),

  phoneNumber: varchar("phoneNumber", { length: 30 }),
  smsConsent: boolean("smsConsent").default(false).notNull(),
  smsConsentAt: timestamp("smsConsentAt"),
  smsOptedOutAt: timestamp("smsOptedOutAt"),

  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn"),
});

export const emailVerificationTokens = mysqlTable("email_verification_tokens", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  token: varchar("token", { length: 128 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const passwordResetTokens = mysqlTable("password_reset_tokens", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  token: varchar("token", { length: 128 }).notNull().unique(),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const twoFactorCodes = mysqlTable("two_factor_codes", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  email: varchar("email", { length: 320 }).notNull(),
  challengeId: varchar("challengeId", { length: 128 }).notNull().unique(),
  codeHash: varchar("codeHash", { length: 255 }).notNull(),
  expiresAt: timestamp("expiresAt").notNull(),
  usedAt: timestamp("usedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

export type EmailVerificationToken = typeof emailVerificationTokens.$inferSelect;
export type InsertEmailVerificationToken = typeof emailVerificationTokens.$inferInsert;

export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type InsertPasswordResetToken = typeof passwordResetTokens.$inferInsert;

export type TwoFactorCode = typeof twoFactorCodes.$inferSelect;
export type InsertTwoFactorCode = typeof twoFactorCodes.$inferInsert;

// ─── Handyman Profiles ────────────────────────────────────────────────────────
export const handymanProfiles = mysqlTable("handyman_profiles", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  bio: text("bio"),
  categories: varchar("categories", { length: 1000 }).default("[]"),
  hourlyRate: decimal("hourlyRate", { precision: 10, scale: 2 }),
  rating: decimal("rating", { precision: 3, scale: 2 }).default("0.00"),
  totalJobs: int("totalJobs").default(0).notNull(),
  totalEarnings: decimal("totalEarnings", { precision: 12, scale: 2 }).default("0.00"),
  verified: boolean("verified").default(false).notNull(),
  backgroundCheckPassed: boolean("backgroundCheckPassed").default(false).notNull(),
  insuranceVerified: boolean("insuranceVerified").default(false).notNull(),
  insuranceCertUrl: text("insuranceCertUrl"),
  profileImageUrl: text("profileImageUrl"),

  serviceArea: text("serviceArea"),
  externalGoogleReviewsUrl: text("externalGoogleReviewsUrl"),
  externalFacebookReviewsUrl: text("externalFacebookReviewsUrl"),
  externalWebsiteUrl: text("externalWebsiteUrl"),

  identityVerificationStatus: mysqlEnum("identityVerificationStatus", [
    "not_submitted",
    "pending",
    "approved",
    "rejected",
  ])
    .default("not_submitted")
    .notNull(),
  identityDocumentUrl: text("identityDocumentUrl"),
  identityReviewedAt: timestamp("identityReviewedAt"),
  identityReviewedBy: int("identityReviewedBy"),
  identityRejectionReason: text("identityRejectionReason"),

  criminalRecordCheckStatus: mysqlEnum("criminalRecordCheckStatus", [
    "not_submitted",
    "pending",
    "reviewed",
    "rejected",
    "expired",
  ])
    .default("not_submitted")
    .notNull(),
  criminalRecordCheckUrl: text("criminalRecordCheckUrl"),
  criminalRecordCheckReviewedAt: timestamp("criminalRecordCheckReviewedAt"),
  criminalRecordCheckReviewedBy: int("criminalRecordCheckReviewedBy"),
  criminalRecordCheckExpiresAt: timestamp("criminalRecordCheckExpiresAt"),
  criminalRecordCheckNotes: text("criminalRecordCheckNotes"),

  tradeLicenseVerificationStatus: mysqlEnum("tradeLicenseVerificationStatus", [
    "not_submitted",
    "pending",
    "approved",
    "rejected",
  ])
    .default("not_submitted")
    .notNull(),
  tradeLicenseType: varchar("tradeLicenseType", { length: 120 }),
  tradeLicenseNumber: varchar("tradeLicenseNumber", { length: 120 }),
  tradeLicenseDocumentUrl: text("tradeLicenseDocumentUrl"),
  tradeLicenseReviewedAt: timestamp("tradeLicenseReviewedAt"),
  tradeLicenseReviewedBy: int("tradeLicenseReviewedBy"),
  tradeLicenseRejectionReason: text("tradeLicenseRejectionReason"),
  tradeLicenseNotes: text("tradeLicenseNotes"),

  stripeAccountId: varchar("stripeAccountId", { length: 255 }),
  stripeChargesEnabled: boolean("stripeChargesEnabled").default(false).notNull(),
  stripePayoutsEnabled: boolean("stripePayoutsEnabled").default(false).notNull(),
  stripeDetailsSubmitted: boolean("stripeDetailsSubmitted").default(false).notNull(),

  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type HandymanProfile = typeof handymanProfiles.$inferSelect;
export type InsertHandymanProfile = typeof handymanProfiles.$inferInsert;

// ─── Jobs ─────────────────────────────────────────────────────────────────────
export const jobs = mysqlTable("jobs", {
  id: int("id").autoincrement().primaryKey(),
  homeownerId: int("homeownerId").notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  description: text("description").notNull(),
  category: varchar("category", { length: 100 }).notNull(),
  location: varchar("location", { length: 255 }).notNull(),
  photos: text("photos"),
  budgetMin: decimal("budgetMin", { precision: 10, scale: 2 }),
  budgetMax: decimal("budgetMax", { precision: 10, scale: 2 }),
  timingPreference: varchar("timingPreference", { length: 32 }),
  preferredStartDate: date("preferredStartDate", { mode: "string" }),
  preferredEndDate: date("preferredEndDate", { mode: "string" }),
  status: mysqlEnum("status", [
    "open",
    "awaiting_payment",
    "in_progress",
    "completed",
    "disputed",
    "cancelled",
  ])
    .default("open")
    .notNull(),
  selectedHandymanId: int("selectedHandymanId"),
  requestedHandymanId: int("requestedHandymanId"),
  selectedBidId: int("selectedBidId"),

  cancelReason: varchar("cancelReason", { length: 120 }),
  cancelDetails: text("cancelDetails"),
  cancelledAt: timestamp("cancelledAt"),

  // Legacy first bid reminder field kept for compatibility with existing production data.
  bidReminderSentAt: timestamp("bidReminderSentAt"),
  lastBidReminderCheckedAt: timestamp("lastBidReminderCheckedAt"),

  bidReminder1SentAt: timestamp("bidReminder1SentAt"),
  bidReminder2SentAt: timestamp("bidReminder2SentAt"),
  bidReminder3SentAt: timestamp("bidReminder3SentAt"),

  paymentReminderSentAt: timestamp("paymentReminderSentAt"),
  lastPaymentReminderCheckedAt: timestamp("lastPaymentReminderCheckedAt"),

  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  expiresAt: timestamp("expiresAt"),
});

export type Job = typeof jobs.$inferSelect;
export type InsertJob = typeof jobs.$inferInsert;

// ─── SaskHandy-referred jobs ─────────────────────────────────────────────────
// Admin-created leads do not require a homeowner account. The homeowner can
// review and pay a quote from a secure public link later in the flow.
export const referralJobs = mysqlTable("referral_jobs", {
  id: int("id").autoincrement().primaryKey(),
  createdByAdminId: int("createdByAdminId").notNull(),
  handymanId: int("handymanId").notNull(),

  homeownerName: varchar("homeownerName", { length: 255 }).notNull(),
  homeownerEmail: varchar("homeownerEmail", { length: 320 }),
  homeownerPhone: varchar("homeownerPhone", { length: 30 }),
  address: varchar("address", { length: 500 }),

  title: varchar("title", { length: 255 }).notNull(),
  description: text("description").notNull(),
  category: varchar("category", { length: 100 }).notNull(),
  photos: text("photos"),

  // The referral source and 20% commission are fixed when the admin creates it.
  // The commission amount is calculated from the accepted quote.
  sourceType: mysqlEnum("sourceType", ["saskhandy_referral"])
    .default("saskhandy_referral")
    .notNull(),
  commissionRate: decimal("commissionRate", { precision: 5, scale: 2 })
    .default("20.00")
    .notNull(),

  status: mysqlEnum("status", [
    "sent",
    "accepted",
    "declined",
    "quote_sent",
    "awaiting_payment",
    "in_progress",
    "completed",
    "cancelled",
  ])
    .default("sent")
    .notNull(),
  acceptedAt: timestamp("acceptedAt"),
  declinedAt: timestamp("declinedAt"),
  quoteSentAt: timestamp("quoteSentAt"),
  completedAt: timestamp("completedAt"),

  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type ReferralJob = typeof referralJobs.$inferSelect;
export type InsertReferralJob = typeof referralJobs.$inferInsert;

// Internal progress history: entries do not trigger any notifications or payments.
export const referralWorkflowEvents = mysqlTable("referral_workflow_events", {
  id: int("id").autoincrement().primaryKey(),
  referralJobId: int("referralJobId").notNull(),
  actorUserId: int("actorUserId").notNull(),
  type: mysqlEnum("type", ["outreach", "contacted", "inspection", "note"]).notNull(),
  note: text("note").notNull(),
  scheduledFor: timestamp("scheduledFor"),
  privateToAdmin: boolean("privateToAdmin").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ReferralWorkflowEvent = typeof referralWorkflowEvents.$inferSelect;


// ─── Quick quotes ─────────────────────────────────────────────────────────────
// One quote flow serves SaskHandy referrals and a handyman's own customers.
// Source and fee values are assigned by the server, never by the public customer.
export const quotes = mysqlTable("quotes", {
  id: int("id").autoincrement().primaryKey(),
  handymanId: int("handymanId").notNull(),
  referralJobId: int("referralJobId"),

  sourceType: mysqlEnum("sourceType", ["saskhandy_referral", "handyman_customer"]).notNull(),

  homeownerName: varchar("homeownerName", { length: 255 }).notNull(),
  homeownerEmail: varchar("homeownerEmail", { length: 320 }),
  homeownerPhone: varchar("homeownerPhone", { length: 30 }),
  address: varchar("address", { length: 500 }),

  title: varchar("title", { length: 255 }).notNull(),
  scope: text("scope").notNull(),
  // JSON string containing optional quote line items.
  lineItems: text("lineItems"),
  customerNote: text("customerNote"),
  terms: text("terms"),

  subtotal: decimal("subtotal", { precision: 10, scale: 2 }).notNull(),
  // Separate provincial and federal taxes for new quotes; null preserves legacy quote display.
  gstRate: decimal("gstRate", { precision: 5, scale: 2 }),
  gstAmount: decimal("gstAmount", { precision: 10, scale: 2 }),
  pstRate: decimal("pstRate", { precision: 5, scale: 2 }),
  pstAmount: decimal("pstAmount", { precision: 10, scale: 2 }),
  // Legacy combined fields remain for quotes created before the tax split.
  taxRate: decimal("taxRate", { precision: 5, scale: 2 }),
  taxAmount: decimal("taxAmount", { precision: 10, scale: 2 }).default("0.00").notNull(),
  totalAmount: decimal("totalAmount", { precision: 10, scale: 2 }).notNull(),

  // Set and locked by the server according to sourceType and the linked referral job.
  platformFeeRate: decimal("platformFeeRate", { precision: 5, scale: 2 }).notNull(),
  platformFeeAmount: decimal("platformFeeAmount", { precision: 10, scale: 2 }).notNull(),

  status: mysqlEnum("status", [
    "draft",
    "sent",
    "viewed",
    "approved",
    "declined",
    "expired",
    "payment_pending",
    "paid",
    "completed",
    "cancelled",
    "payment_failed",
  ])
    .default("draft")
    .notNull(),

  // Random, unguessable token used by the customer without signing in.
  publicToken: varchar("publicToken", { length: 128 }).notNull().unique(),
  stripePaymentIntentId: varchar("stripePaymentIntentId", { length: 255 }),

  expiresAt: timestamp("expiresAt"),
  sentAt: timestamp("sentAt"),
  viewedAt: timestamp("viewedAt"),
  approvedAt: timestamp("approvedAt"),
  declinedAt: timestamp("declinedAt"),
  paidAt: timestamp("paidAt"),
  completedAt: timestamp("completedAt"),

  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Quote = typeof quotes.$inferSelect;
export type InsertQuote = typeof quotes.$inferInsert;

// ─── Bids ─────────────────────────────────────────────────────────────────────
export const bids = mysqlTable("bids", {
  id: int("id").autoincrement().primaryKey(),
  jobId: int("jobId").notNull(),
  handymanId: int("handymanId").notNull(),
  bidAmount: decimal("bidAmount", { precision: 10, scale: 2 }).notNull(),
  message: text("message"),
  availability: varchar("availability", { length: 255 }),
  status: mysqlEnum("status", ["pending", "accepted", "rejected", "cancelled"])
    .default("pending")
    .notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Bid = typeof bids.$inferSelect;
export type InsertBid = typeof bids.$inferInsert;

// ─── Payments ─────────────────────────────────────────────────────────────────
export const payments = mysqlTable("payments", {
  id: int("id").autoincrement().primaryKey(),
  jobId: int("jobId").notNull(),
  homeownerId: int("homeownerId").notNull(),
  handymanId: int("handymanId").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  platformFee: decimal("platformFee", { precision: 10, scale: 2 }).notNull(),
  handymanPayout: decimal("handymanPayout", { precision: 10, scale: 2 }).notNull(),
  stripePaymentIntentId: varchar("stripePaymentIntentId", { length: 255 }),
  stripeTransferId: varchar("stripeTransferId", { length: 255 }),
  stripeTransferStatus: mysqlEnum("stripeTransferStatus", [
    "not_started",
    "pending",
    "paid",
    "failed",
  ])
    .default("not_started")
    .notNull(),
  status: mysqlEnum("status", ["pending", "completed", "failed", "refunded"])
    .default("pending")
    .notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Payment = typeof payments.$inferSelect;
export type InsertPayment = typeof payments.$inferInsert;

// ─── Payout Requests ──────────────────────────────────────────────────────────
export const payoutRequests = mysqlTable("payout_requests", {
  id: int("id").autoincrement().primaryKey(),
  handymanId: int("handymanId").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  payoutEmail: varchar("payoutEmail", { length: 320 }).notNull(),
  notes: text("notes"),
  adminNotes: text("adminNotes"),
  status: mysqlEnum("status", ["pending", "paid", "rejected"])
    .default("pending")
    .notNull(),
  requestedAt: timestamp("requestedAt").defaultNow().notNull(),
  paidAt: timestamp("paidAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type PayoutRequest = typeof payoutRequests.$inferSelect;
export type InsertPayoutRequest = typeof payoutRequests.$inferInsert;

// ─── Notifications ────────────────────────────────────────────────────────────
export const notifications = mysqlTable("notifications", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  type: mysqlEnum("type", [
    "new_bid",
    "bid_accepted",
    "new_message",
    "payment_received",
    "job_completed",
    "dispute_opened",
    "dispute_resolved",
    "payout_requested",
    "payout_paid",
    "payout_rejected",
    "system",
  ])
    .default("system")
    .notNull(),
  title: varchar("title", { length: 255 }).notNull(),
  message: text("message").notNull(),
  link: varchar("link", { length: 500 }),
  read: boolean("read").default(false).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Notification = typeof notifications.$inferSelect;
export type InsertNotification = typeof notifications.$inferInsert;

// ─── Reviews ──────────────────────────────────────────────────────────────────
export const reviews = mysqlTable("reviews", {
  id: int("id").autoincrement().primaryKey(),
  jobId: int("jobId").notNull(),
  reviewerId: int("reviewerId").notNull(),
  revieweeId: int("revieweeId").notNull(),
  rating: int("rating").notNull(),
  comment: text("comment"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Review = typeof reviews.$inferSelect;
export type InsertReview = typeof reviews.$inferInsert;

// ─── Disputes ─────────────────────────────────────────────────────────────────
export const disputes = mysqlTable("disputes", {
  id: int("id").autoincrement().primaryKey(),
  jobId: int("jobId").notNull(),
  initiatedBy: int("initiatedBy").notNull(),
  reason: text("reason").notNull(),
  status: mysqlEnum("status", ["open", "resolved_release", "resolved_refund"])
    .default("open")
    .notNull(),
  adminNotes: text("adminNotes"),
  resolvedAt: timestamp("resolvedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Dispute = typeof disputes.$inferSelect;
export type InsertDispute = typeof disputes.$inferInsert;

// ─── Reports / Safety Flags ───────────────────────────────────────────────────
export const reports = mysqlTable("reports", {
  id: int("id").autoincrement().primaryKey(),
  reporterUserId: int("reporterUserId").notNull(),
  reportedUserId: int("reportedUserId"),
  jobId: int("jobId"),
  bidId: int("bidId"),
  messageId: int("messageId"),
  reason: mysqlEnum("reason", [
    "unsafe",
    "suspicious_profile",
    "inappropriate_message",
    "off_platform_payment",
    "false_information",
    "other",
  ]).notNull(),
  details: text("details"),
  status: mysqlEnum("status", ["open", "reviewing", "resolved", "dismissed"])
    .default("open")
    .notNull(),
  adminNotes: text("adminNotes"),
  resolvedAt: timestamp("resolvedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export type Report = typeof reports.$inferSelect;
export type InsertReport = typeof reports.$inferInsert;

// ─── Messages ─────────────────────────────────────────────────────────────────
export const messages = mysqlTable("messages", {
  id: int("id").autoincrement().primaryKey(),
  jobId: int("jobId").notNull(),
  bidId: int("bidId"),
  senderId: int("senderId").notNull(),
  content: text("content").notNull(),
  readBy: varchar("readBy", { length: 1000 }).default("[]"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type Message = typeof messages.$inferSelect;
export type InsertMessage = typeof messages.$inferInsert;

// ─── Support Tickets ──────────────────────────────────────────────────────────
export const supportTickets = mysqlTable("support_tickets", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  subject: varchar("subject", { length: 255 }).notNull(),
  category: mysqlEnum("category", [
    "general",
    "payments",
    "dispute",
    "account",
    "insurance",
    "technical",
  ])
    .default("general")
    .notNull(),
  status: mysqlEnum("status", ["open", "replied", "closed"])
    .default("open")
    .notNull(),
  jobId: int("jobId"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const supportTicketMessages = mysqlTable("support_ticket_messages", {
  id: int("id").autoincrement().primaryKey(),
  ticketId: int("ticketId").notNull(),
  senderId: int("senderId").notNull(),
  senderRole: mysqlEnum("senderRole", ["user", "admin"]).notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type SupportTicket = typeof supportTickets.$inferSelect;
export type InsertSupportTicket = typeof supportTickets.$inferInsert;

export type SupportTicketMessage = typeof supportTicketMessages.$inferSelect;
export type InsertSupportTicketMessage = typeof supportTicketMessages.$inferInsert;

// V2 matching is opt-in at runtime; these tables do not alter historical job data.
export const jobMatchRuns = mysqlTable("job_match_runs", {
  jobId: int("jobId").primaryKey(),
  wave: int("wave").default(0).notNull(),
  status: mysqlEnum("status",["searching","quote_received","no_quote","closed"]).default("searching").notNull(),
  startedAt: timestamp("startedAt").defaultNow().notNull(),
  nextRunAt: timestamp("nextRunAt").defaultNow().notNull(),
}, t=>[index("job_match_due_idx").on(t.status,t.nextRunAt)]);
export const jobMatchInvitations = mysqlTable("job_match_invitations", {
  id: int("id").autoincrement().primaryKey(),
  jobId: int("jobId").notNull(),
  handymanId: int("handymanId").notNull(),
  emailStatus: mysqlEnum("emailStatus",["pending","sending","sent","failed","skipped"]).default("pending").notNull(),
  attempts: int("attempts").default(0).notNull(),
  nextAttemptAt: timestamp("nextAttemptAt").defaultNow().notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
},t=>[uniqueIndex("job_match_unique_invite").on(t.jobId,t.handymanId),index("job_match_email_due_idx").on(t.emailStatus,t.nextAttemptAt)]);

// An appointment is separate from job and payment state. A reschedule proposal
// never removes the previously confirmed slot until both parties agree.
export const jobAppointments = mysqlTable("job_appointments",{
  jobId:int("jobId").primaryKey(),
  homeownerId:int("homeownerId").notNull(),
  handymanId:int("handymanId").notNull(),
  status:mysqlEnum("status",["pending","confirmed","cancelled"]).default("pending").notNull(),
  startAt:timestamp("startAt"),
  endAt:timestamp("endAt"),
  proposedStartAt:timestamp("proposedStartAt"),
  proposedEndAt:timestamp("proposedEndAt"),
  proposedBy:int("proposedBy"),
  version:int("version").default(1).notNull(),
  reminderSentAt:timestamp("reminderSentAt"),
  createdAt:timestamp("createdAt").defaultNow().notNull(),
  updatedAt:timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
},t=>[index("appointment_pro_schedule").on(t.handymanId,t.status,t.startAt),index("appointment_home_schedule").on(t.homeownerId,t.status,t.startAt)]);
export const professionalAvailability = mysqlTable("professional_availability",{
  handymanId:int("handymanId").primaryKey(),
  acceptingJobs:boolean("acceptingJobs").default(true).notNull(),
  updatedAt:timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const savedProfessionals = mysqlTable("saved_professionals",{
 id:int("id").autoincrement().primaryKey(),
 homeownerId:int("homeownerId").notNull(),
 handymanId:int("handymanId").notNull(),
 createdAt:timestamp("createdAt").defaultNow().notNull(),
},t=>[uniqueIndex("saved_professional_unique").on(t.homeownerId,t.handymanId)]);
export const homeProperties = mysqlTable("home_properties",{
 id:int("id").autoincrement().primaryKey(),
 homeownerId:int("homeownerId").notNull(),
 label:varchar("label",{length:100}).notNull(),
 city:varchar("city",{length:100}).notNull(),
 createdAt:timestamp("createdAt").defaultNow().notNull(),
},t=>[index("home_properties_owner_idx").on(t.homeownerId)]);
export const homeMaintenance = mysqlTable("home_maintenance",{
 id:int("id").autoincrement().primaryKey(),
 homeownerId:int("homeownerId").notNull(),
 propertyId:int("propertyId").notNull(),
 title:varchar("title",{length:160}).notNull(),
 dueDate:date("dueDate",{mode:"string"}).notNull(),
 completed:boolean("completed").default(false).notNull(),
 reminderSentAt:timestamp("reminderSentAt"),
 createdAt:timestamp("createdAt").defaultNow().notNull(),
},t=>[index("home_maintenance_owner_idx").on(t.homeownerId),index("home_maintenance_due_idx").on(t.completed,t.dueDate)]);

export const quoteTemplates = mysqlTable("quote_templates",{
 id:int("id").autoincrement().primaryKey(),
 handymanId:int("handymanId").notNull(),
 name:varchar("name",{length:100}).notNull(),
 title:varchar("title",{length:255}).notNull(),
 scope:text("scope").notNull(),
 lineItems:text("lineItems"),
 subtotal:decimal("subtotal",{precision:10,scale:2}).notNull(),
 gstRate:decimal("gstRate",{precision:5,scale:2}),
 pstRate:decimal("pstRate",{precision:5,scale:2}),
 createdAt:timestamp("createdAt").defaultNow().notNull(),
},t=>[index("quote_templates_owner_idx").on(t.handymanId)]);

export const instantSlots = mysqlTable("instant_slots",{
 id:int("id").autoincrement().primaryKey(),
 handymanId:int("handymanId").notNull(),
 service:varchar("service",{length:64}).notNull(),
 scope:text("scope").notNull(),
 price:decimal("price",{precision:10,scale:2}).notNull(),
 startAt:timestamp("startAt").notNull(),
 endAt:timestamp("endAt").notNull(),
 status:mysqlEnum("status",["available","reserved","withdrawn"]).default("available").notNull(),
 jobId:int("jobId"),
 holdUntil:timestamp("holdUntil"),
 checkoutStartedAt:timestamp("checkoutStartedAt"),
 createdAt:timestamp("createdAt").defaultNow().notNull(),
},t=>[uniqueIndex("instant_slot_job_unique").on(t.jobId),index("instant_slot_provider_idx").on(t.handymanId,t.status,t.startAt)]);

export const refundCases=mysqlTable("refund_cases",{
 jobId:int("jobId").primaryKey(),
 proposerId:int("proposerId").notNull(),
 amount:decimal("amount",{precision:10,scale:2}).notNull(),
 reason:text("reason").notNull(),
 status:mysqlEnum("status",["proposed","approved","processing","settled","escalated","needs_review"]).default("proposed").notNull(),
 stripeRefundId:varchar("stripeRefundId",{length:255}),
 approvedAt:timestamp("approvedAt"),
 createdAt:timestamp("createdAt").defaultNow().notNull(),
 updatedAt:timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
},t=>[index("refund_cases_status_idx").on(t.status,t.updatedAt)]);

export const recurringRequests=mysqlTable("recurring_requests",{
 id:int("id").autoincrement().primaryKey(),homeownerId:int("homeownerId").notNull(),handymanId:int("handymanId").notNull(),
 title:varchar("title",{length:160}).notNull(),description:text("description").notNull(),category:varchar("category",{length:100}).notNull(),location:varchar("location",{length:255}).notNull(),
 intervalDays:int("intervalDays").notNull(),nextRunAt:timestamp("nextRunAt").notNull(),lastJobId:int("lastJobId"),
 status:mysqlEnum("status",["active","paused","ended"]).default("active").notNull(),createdAt:timestamp("createdAt").defaultNow().notNull(),
},t=>[index("recurring_owner_idx").on(t.homeownerId),index("recurring_due_idx").on(t.status,t.nextRunAt)]);
export const jobAdditions=mysqlTable("job_additions",{
 id:int("id").autoincrement().primaryKey(),parentJobId:int("parentJobId").notNull(),childJobId:int("childJobId").notNull(),
 requestKey:varchar("requestKey",{length:36}).notNull(),createdAt:timestamp("createdAt").defaultNow().notNull(),
},t=>[uniqueIndex("addition_key_idx").on(t.requestKey),uniqueIndex("addition_child_idx").on(t.childJobId),index("addition_parent_idx").on(t.parentJobId)]);

 // Transactional communications ledger. No historical messages are imported.
export const smsMessages = mysqlTable("sms_messages", {
  id: varchar("id",{length:36}).primaryKey(),
  providerSid: varchar("providerSid",{length:40}).unique(),
  direction: mysqlEnum("direction",["inbound","outbound"]).notNull(),
  phone: varchar("phone",{length:16}).notNull(),
  userId: int("userId"),
  adminId: int("adminId"),
  label: varchar("label",{length:80}).notNull(),
  body: text("body").notNull(),
  status: varchar("status",{length:24}).notNull(),
  errorCode: varchar("errorCode",{length:20}),
  readAt: timestamp("readAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, t=>[index("sms_phone_created_idx").on(t.phone,t.createdAt),index("sms_direction_created_idx").on(t.direction,t.createdAt)]);
export const smsSuppressions = mysqlTable("sms_suppressions",{
  phone: varchar("phone",{length:16}).primaryKey(),
  stoppedAt: timestamp("stoppedAt").defaultNow().notNull(),
});
export const communicationEvents = mysqlTable("communication_events",{
  eventKey: varchar("eventKey",{length:160}).primaryKey(),
  status: varchar("status",{length:16}).default("claimed").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const smsCooldowns = mysqlTable("sms_cooldowns",{
 phone:varchar("phone",{length:16}).primaryKey(),
 lastAt:timestamp("lastAt"),
});

/** Separate tables allow the account-management feature to be activated after migration. */
export const handymanAccountStates = mysqlTable("handyman_account_states", {
  userId: int("userId").primaryKey(),
  status: mysqlEnum("status", ["active","restricted","locked","suspended"]).notNull().default("active"),
  reason: varchar("reason", {length: 160}).notNull(),
  message: text("message").notNull(),
  expiresAt: timestamp("expiresAt"),
  updatedBy: int("updatedBy").notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().notNull().onUpdateNow(),
});
export const handymanAccountEvents = mysqlTable("handyman_account_events", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  adminId: int("adminId").notNull(),
  action: mysqlEnum("action", ["status","message","warning","note"]).notNull(),
  previousStatus: mysqlEnum("previousStatus", ["active","restricted","locked","suspended"]).notNull(),
  status: mysqlEnum("status", ["active","restricted","locked","suspended"]).notNull(),
  reason: varchar("reason", {length: 160}).notNull(),
  message: text("message").notNull(),
  expiresAt: timestamp("expiresAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
}, t => [index("handyman_account_events_user_idx").on(t.userId,t.id)]);

/** Admin-verified off-platform completion, separate from Stripe payment records. */
export const externalJobCompletions = mysqlTable("external_job_completions", {
 jobId:int("jobId").primaryKey(),
 bidId:int("bidId").notNull(),
 handymanId:int("handymanId").notNull(),
 homeownerId:int("homeownerId").notNull(),
 adminId:int("adminId").notNull(),
 previousStatus:mysqlEnum("previousStatus",["cancelled"]).notNull(),
 previousCancelReason:varchar("previousCancelReason",{length:120}),
 previousCancelDetails:text("previousCancelDetails"),
 previousCancelledAt:timestamp("previousCancelledAt"),
 jobAmount:decimal("jobAmount",{precision:10,scale:2}).notNull(),
 reason:text("reason").notNull(),
 createdAt:timestamp("createdAt").defaultNow().notNull(),
},t=>[index("external_completion_handyman_idx").on(t.handymanId,t.createdAt)]);

export const commissionRequests=mysqlTable("commission_requests",{
 jobId:int("jobId").primaryKey(),
 handymanId:int("handymanId").notNull(),
 jobAmount:decimal("jobAmount",{precision:10,scale:2}).notNull(),
 rate:decimal("rate",{precision:5,scale:2}).notNull(),
 amountCents:int("amountCents").notNull(),
 status:mysqlEnum("status",["pending","disputed","paid","waived","cancelled"]).notNull().default("pending"),
 restrictUntilPaid:boolean("restrictUntilPaid").notNull().default(false),
 reason:text("reason").notNull(),
 deadline:timestamp("deadline"),
 createdBy:int("createdBy").notNull(),
 checkoutId:varchar("checkoutId",{length:255}),
 attempt:int("attempt").notNull().default(0),
 paymentIntentId:varchar("paymentIntentId",{length:255}),
 paidAt:timestamp("paidAt"),
 createdAt:timestamp("createdAt").defaultNow().notNull(),
 updatedAt:timestamp("updatedAt").defaultNow().notNull().onUpdateNow(),
},t=>[index("commission_handyman_status_idx").on(t.handymanId,t.status)]);
export const commissionEvents=mysqlTable("commission_events",{
 id:int("id").autoincrement().primaryKey(),
 jobId:int("jobId").notNull(),
 actorId:int("actorId"),
 action:varchar("action",{length:40}).notNull(),
 reason:text("reason").notNull(),
 createdAt:timestamp("createdAt").defaultNow().notNull(),
},t=>[index("commission_events_job_idx").on(t.jobId,t.id)]);
