import { MARKETPLACE_BOOKING_COPY } from "../shared/marketplaceBookingCopy";
import nodemailer from "nodemailer";

const APP_URL =
  process.env.APP_URL ||
  process.env.RENDER_EXTERNAL_URL ||
  "";

const EMAIL_FROM = process.env.EMAIL_FROM ?? "";
const SMTP_HOST = process.env.SMTP_HOST ?? "";
const SMTP_PORT = Number(process.env.SMTP_PORT ?? "587");
const SMTP_USER = process.env.SMTP_USER ?? "";
const SMTP_PASS = process.env.SMTP_PASS ?? "";

function getTransporter() {
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS || !EMAIL_FROM || !APP_URL) {
    throw new Error("Email environment variables are not fully configured");
  }

  return nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: {
      user: SMTP_USER,
      pass: SMTP_PASS,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 10000,
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(message));
    }, ms);

    promise
      .then((result) => {
        clearTimeout(timer);
        resolve(result);
      })
      .catch((error) => {
        clearTimeout(timer);
        reject(error);
      });
  });
}

function escapeHtml(input: string) {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

async function sendEmail(params: {
  to: string;
  subject: string;
  html: string;
  text: string;
}) {
  const transporter = getTransporter();

  await withTimeout(
    transporter.sendMail({
      from: EMAIL_FROM,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
    12000,
    "Email send timed out"
  );

  console.log(`[Email] Sent "${params.subject}" to ${params.to}`);
}

async function sendActionEmail(params: {
  to: string;
  subject: string;
  heading: string;
  intro?: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}) {
  const safeHeading = escapeHtml(params.heading);
  const safeIntro = params.intro ? escapeHtml(params.intro) : "";
  const safeBody = escapeHtml(params.body).replace(/\n/g, "<br/>");
  const safeFooterNote = params.footerNote ? escapeHtml(params.footerNote) : "";

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827; max-width: 640px; margin: 0 auto;">
      <h2 style="margin-bottom: 12px;">${safeHeading}</h2>
      ${safeIntro ? `<p style="margin: 0 0 14px 0;">${safeIntro}</p>` : ""}
      <p style="margin: 0 0 18px 0;">${safeBody}</p>

      ${
        params.ctaLabel && params.ctaUrl
          ? `
            <p style="margin: 0 0 18px 0;">
              <a
                href="${params.ctaUrl}"
                style="display:inline-block;padding:12px 18px;background:#047857;color:#ffffff;text-decoration:none;border-radius:999px;font-weight:600;"
              >
                ${escapeHtml(params.ctaLabel)}
              </a>
            </p>
          `
          : ""
      }

      ${
        params.ctaUrl
          ? `<p style="margin: 0 0 14px 0; font-size: 13px; color: #6b7280;">If the button does not work, use this link:<br/><a href="${params.ctaUrl}">${params.ctaUrl}</a></p>`
          : ""
      }

      ${
        safeFooterNote
          ? `<p style="margin-top: 18px; font-size: 13px; color: #6b7280;">${safeFooterNote}</p>`
          : ""
      }
    </div>
  `;

  const text = [
    params.heading,
    params.intro ?? "",
    params.body,
    params.ctaUrl ? `${params.ctaLabel ?? "Open"}: ${params.ctaUrl}` : "",
    params.footerNote ?? "",
  ]
    .filter(Boolean)
    .join("\n\n");

  await sendEmail({
    to: params.to,
    subject: params.subject,
    html,
    text,
  });
}

export async function sendVerificationEmail(params: {
  to: string;
  name?: string | null;
  token: string;
}) {
  const verificationUrl =
    `${APP_URL}/verify-email?token=${encodeURIComponent(params.token)}` +
    `&email=${encodeURIComponent(params.to)}`;

  await sendEmail({
    to: params.to,
    subject: "Verify your email for SaskHandy",
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
        <h2>Verify your email</h2>
        <p>Hello ${params.name ? escapeHtml(params.name) : ""},</p>
        <p>Thanks for creating your SaskHandy account. Please verify your email address by clicking the button below.</p>
        <p>
          <a href="${verificationUrl}" style="display:inline-block;padding:12px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;">
            Verify Email
          </a>
        </p>
        <p>If the button does not work, use this link:</p>
        <p><a href="${verificationUrl}">${verificationUrl}</a></p>
        <p>This link will expire in 24 hours.</p>
      </div>
    `,
    text: `Verify your email for SaskHandy: ${verificationUrl}`,
  });
}

export async function sendPasswordResetEmail(params: {
  to: string;
  name?: string | null;
  token: string;
}) {
  const resetUrl =
    `${APP_URL}/reset-password?token=${encodeURIComponent(params.token)}` +
    `&email=${encodeURIComponent(params.to)}`;

  await sendEmail({
    to: params.to,
    subject: "Reset your SaskHandy password",
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827;">
        <h2>Reset your password</h2>
        <p>Hello ${params.name ? escapeHtml(params.name) : ""},</p>
        <p>We received a request to reset your SaskHandy password. Click the button below to choose a new password.</p>
        <p>
          <a href="${resetUrl}" style="display:inline-block;padding:12px 18px;background:#2563eb;color:#ffffff;text-decoration:none;border-radius:8px;">
            Reset Password
          </a>
        </p>
        <p>If the button does not work, use this link:</p>
        <p><a href="${resetUrl}">${resetUrl}</a></p>
        <p>This link will expire in 1 hour.</p>
        <p>If you did not request this, you can ignore this email.</p>
      </div>
    `,
    text: `Reset your SaskHandy password: ${resetUrl}`,
  });
}


export async function sendTwoFactorCodeEmail(params: {
  to: string;
  name?: string | null;
  code: string;
}) {
  await sendEmail({
    to: params.to,
    subject: "Your SaskHandy admin sign-in code",
    html: `
      <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #111827; max-width: 640px; margin: 0 auto;">
        <h2>Admin sign-in code</h2>
        <p>Hello ${params.name ? escapeHtml(params.name) : ""},</p>
        <p>Use this code to finish signing in to your SaskHandy admin account:</p>
        <p style="font-size: 32px; letter-spacing: 8px; font-weight: 700; margin: 24px 0;">${escapeHtml(params.code)}</p>
        <p>This code expires in 10 minutes.</p>
        <p>If you did not try to sign in, reset your password and review admin access immediately.</p>
      </div>
    `,
    text: `Your SaskHandy admin sign-in code is: ${params.code}\n\nThis code expires in 10 minutes. If you did not try to sign in, reset your password and review admin access immediately.`,
  });
}

export async function sendNewBidEmail(params: {
  to: string;
  homeownerName?: string | null;
  handymanName?: string | null;
  jobTitle: string;
  bidAmount: number;
  jobId?: number;
}) {
  const ctaUrl = params.jobId ? `${APP_URL}/jobs/${params.jobId}` : `${APP_URL}/dashboard`;

  await sendActionEmail({
    to: params.to,
    subject: `New quote for "${params.jobTitle}"`,
    heading: "You have a new quote",
    intro: params.homeownerName ? `Hi ${params.homeownerName},` : undefined,
    body: `${params.handymanName ?? "A handyman"} sent a quote of $${params.bidAmount.toFixed(
      2
    )} for "${params.jobTitle}".\n\n${MARKETPLACE_BOOKING_COPY.quoteNextStep}\n\n${MARKETPLACE_BOOKING_COPY.paymentHold}`,
    ctaLabel: MARKETPLACE_BOOKING_COPY.reviewCta,
    ctaUrl,
  });
}

export async function sendBidAcceptedEmail(params: {
  to: string;
  handymanName?: string | null;
  jobTitle: string;
  bidAmount: number;
  jobId?: number;
}) {
  const ctaUrl = `${APP_URL}/handyman/dashboard`;

  await sendActionEmail({
    to: params.to,
    subject: `Your quote was accepted for "${params.jobTitle}"`,
    heading: "Your quote was accepted",
    intro: params.handymanName ? `Hi ${params.handymanName},` : undefined,
    body: `Your quote of $${params.bidAmount.toFixed(
      2
    )} for "${params.jobTitle}" was accepted. The job will move forward once the homeowner completes payment.`,
    ctaLabel: "View Dashboard",
    ctaUrl,
  });
}

export async function sendPaymentReceivedEmail(params: {
  to: string;
  handymanName?: string | null;
  jobTitle: string;
}) {
  await sendActionEmail({
    to: params.to,
    subject: `Payment received — confirm the job time for "${params.jobTitle}"`,
    heading: "Payment received — confirm the job time",
    intro: params.handymanName ? `Hi ${params.handymanName},` : undefined,
    body: `The homeowner payment for "${params.jobTitle}" has been received.

Please message the homeowner as soon as possible to confirm your next availability, arrival time, and any details you need before starting the job.

Keeping the homeowner updated helps avoid cancellations, refunds, and account review.`,
    ctaLabel: "Open Dashboard",
    ctaUrl: `${APP_URL}/handyman/dashboard`,
    footerNote:
      "Keep scheduling updates and job communication on SaskHandy so the job record stays clear.",
  });
}

export async function sendNewMessageEmail(params: {
  to: string;
  recipientName?: string | null;
  senderName?: string | null;
  jobTitle: string;
  jobId?: number;
}) {
  await sendActionEmail({
    to: params.to,
    subject: `New message about "${params.jobTitle}"`,
    heading: "You have a new message",
    intro: params.recipientName ? `Hi ${params.recipientName},` : undefined,
    body: `${params.senderName ?? "Someone"} sent you a new message about "${
      params.jobTitle
    }".`,
    ctaLabel: "Open Messages",
    ctaUrl: `${APP_URL}/messages`,
  });
}

export async function sendJobCompletedEmail(params: {
  to: string;
  handymanName?: string | null;
  jobTitle: string;
}) {
  await sendActionEmail({
    to: params.to,
    subject: `Job completed: "${params.jobTitle}"`,
    heading: "Job marked complete",
    intro: params.handymanName ? `Hi ${params.handymanName},` : undefined,
    body: `The homeowner marked "${params.jobTitle}" as complete. Your earnings are now available for payout request.`,
    ctaLabel: "View Earnings",
    ctaUrl: `${APP_URL}/handyman/earnings`,
  });
}

export async function sendPayoutPaidEmail(params: {
  to: string;
  handymanName?: string | null;
  amount: number;
}) {
  await sendActionEmail({
    to: params.to,
    subject: "Your payout was marked as paid",
    heading: "Payout marked paid",
    intro: params.handymanName ? `Hi ${params.handymanName},` : undefined,
    body: `Your payout request for $${params.amount.toFixed(
      2
    )} has been marked as paid.`,
    ctaLabel: "View Earnings",
    ctaUrl: `${APP_URL}/handyman/earnings`,
  });
}

export async function sendPayoutRejectedEmail(params: {
  to: string;
  handymanName?: string | null;
  amount: number;
  adminNotes?: string | null;
}) {
  await sendActionEmail({
    to: params.to,
    subject: "Your payout request was rejected",
    heading: "Payout request rejected",
    intro: params.handymanName ? `Hi ${params.handymanName},` : undefined,
    body: `Your payout request for $${params.amount.toFixed(2)} was rejected.${
      params.adminNotes ? `\n\nAdmin notes: ${params.adminNotes}` : ""
    }`,
    ctaLabel: "View Earnings",
    ctaUrl: `${APP_URL}/handyman/earnings`,
  });
}

export async function sendDisputeOpenedEmail(params: {
  to: string;
  recipientName?: string | null;
  jobTitle: string;
  reason?: string | null;
  jobId?: number;
}) {
  const ctaUrl = params.jobId ? `${APP_URL}/jobs/${params.jobId}` : `${APP_URL}/dashboard`;

  await sendActionEmail({
    to: params.to,
    subject: `Dispute opened for "${params.jobTitle}"`,
    heading: "A dispute was opened",
    intro: params.recipientName ? `Hi ${params.recipientName},` : undefined,
    body: `A dispute was opened for "${params.jobTitle}".${
      params.reason ? `\n\nReason: ${params.reason}` : ""
    }\n\nOur team will review and resolve it as soon as possible.`,
    ctaLabel: "View Job",
    ctaUrl,
  });
}

export async function sendDisputeResolvedEmail(params: {
  to: string;
  recipientName?: string | null;
  jobTitle: string;
  outcome: string;
  jobId?: number;
}) {
  const ctaUrl = params.jobId ? `${APP_URL}/jobs/${params.jobId}` : `${APP_URL}/dashboard`;

  await sendActionEmail({
    to: params.to,
    subject: `Dispute resolved for "${params.jobTitle}"`,
    heading: "Dispute resolved",
    intro: params.recipientName ? `Hi ${params.recipientName},` : undefined,
    body: `The dispute for "${params.jobTitle}" has been resolved.\n\nOutcome: ${params.outcome}`,
    ctaLabel: "View Details",
    ctaUrl,
  });
}


export async function sendOpenJobBidReminderEmail(params: {
  to: string;
  homeownerName?: string | null;
  jobTitle: string;
  jobId: number;
  pendingBidCount: number;
  reminderNumber: 1 | 2 | 3;
}) {
  const ctaUrl = `${APP_URL}/jobs/${params.jobId}`;
  const bidText = `${params.pendingBidCount} quote${params.pendingBidCount === 1 ? "" : "s"}`;

  const subjectByReminder = {
    1: `You have ${bidText} waiting for "${params.jobTitle}"`,
    2: `Reminder: your SaskHandy quotes are still waiting`,
    3: `Final reminder: review your quotes for "${params.jobTitle}"`,
  } as const;

  const headingByReminder = {
    1: "You have quotes waiting",
    2: "Your quotes are still waiting",
    3: "Final reminder to review your quotes",
  } as const;

  const bodyByReminder = {
    1: `Your job "${params.jobTitle}" has ${bidText} waiting. You can compare the quotes and message handymen to confirm scope and availability.`,
    2: `Your job "${params.jobTitle}" still has ${bidText} waiting. If one looks like a good fit, review the handyman profile and ask any questions.`,
    3: `Your job "${params.jobTitle}" still has ${bidText} waiting. Open the job to review the quotes, or update the request if you need something different.`,
  } as const;

  await sendActionEmail({
    to: params.to,
    subject: subjectByReminder[params.reminderNumber],
    heading: headingByReminder[params.reminderNumber],
    intro: params.homeownerName ? `Hi ${params.homeownerName},` : undefined,
    body: `${bodyByReminder[params.reminderNumber]}\n\n${MARKETPLACE_BOOKING_COPY.quoteNextStep}\n\n${MARKETPLACE_BOOKING_COPY.paymentHold}`,
    ctaLabel: "Review Quotes",
    ctaUrl,
    footerNote:
      "Keep messages and payment on SaskHandy so job details, payment protection, and dispute support stay connected.",
  });
}

function formatReminderMoney(value?: string | number | null) {
  if (value === undefined || value === null) return null;

  const amount = typeof value === "number" ? value : Number.parseFloat(value);

  if (!Number.isFinite(amount)) return null;

  return `$${amount.toFixed(2)}`;
}

export async function sendPaymentReminderEmail(params: {
  to: string;
  homeownerName?: string | null;
  jobTitle: string;
  handymanName?: string | null;
  bidAmount?: string | number | null;
  jobId: number;
}) {
  const ctaUrl = `${APP_URL}/jobs/${params.jobId}`;
  const amountText = formatReminderMoney(params.bidAmount);
  const handymanText = params.handymanName ? ` from ${params.handymanName}` : "";
  const amountSentence = amountText ? ` The accepted bid is ${amountText}.` : "";

  await sendActionEmail({
    to: params.to,
    subject: `Complete payment for "${params.jobTitle}"`,
    heading: MARKETPLACE_BOOKING_COPY.pendingTitle,
    intro: params.homeownerName ? `Hi ${params.homeownerName},` : undefined,
    body: `You accepted a quote${handymanText} for "${params.jobTitle}".${amountSentence}\n\n${MARKETPLACE_BOOKING_COPY.pendingBody}\n\n${MARKETPLACE_BOOKING_COPY.paymentHold}`,
    ctaLabel: MARKETPLACE_BOOKING_COPY.continueCta,
    ctaUrl,
    footerNote:
      "If your earlier payment attempt failed or was closed, you can reopen the job and try again.",
  });
}

export async function sendNewJobPostedEmail(params: {
  to: string;
  handymanName?: string | null;
  jobTitle: string;
  category: string;
  location: string;
  timing?: string | null;
  jobId?: number;
}) {
  const ctaUrl = params.jobId ? `${APP_URL}/handyman/jobs/${params.jobId}` : `${APP_URL}/handyman/browse`;
  const timingLine = params.timing ? `Requested timing: ${params.timing}\n\n` : "";

  await sendActionEmail({
    to: params.to,
    subject: `New ${params.category} job posted: "${params.jobTitle}"`,
    heading: "A new job matches your services",
    intro: params.handymanName ? `Hi ${params.handymanName},` : undefined,
    body: `A new job in ${params.location} was posted in the "${params.category}" category.\n\nJob: ${params.jobTitle}\n\n${timingLine}Open the job to review the details and send a quote if it is a good fit.`,
    ctaLabel: "View Job",
    ctaUrl,
  });
}

// ─── Stale Job Lifecycle Emails ───────────────────────────────────────────────

export async function sendStaleJobWarningEmail(params: {
  to: string;
  homeownerName?: string | null;
  jobTitle: string;
  jobId: number;
  daysRemaining: number;
  pendingBidCount?: number;
}) {
  const ctaUrl = `${APP_URL}/jobs/${params.jobId}`;
  const daysRemaining = Math.max(1, Math.ceil(params.daysRemaining));
  const dayText = `${daysRemaining} day${daysRemaining === 1 ? "" : "s"}`;
  const pendingBidCount = Math.max(0, params.pendingBidCount ?? 0);
  const bidSentence =
    pendingBidCount > 0
      ? ` You currently have ${pendingBidCount} pending bid${pendingBidCount === 1 ? "" : "s"} waiting for review.`
      : "";
  const isFinalWarning = daysRemaining <= 7;

  await sendActionEmail({
    to: params.to,
    subject: isFinalWarning
      ? `Action needed: "${params.jobTitle}" will be removed soon`
      : `Your SaskHandy job "${params.jobTitle}" is still open`,
    heading: isFinalWarning ? "Your job will be removed soon" : "Do you still need this job?",
    intro: params.homeownerName ? `Hi ${params.homeownerName},` : undefined,
    body: `Your job "${params.jobTitle}" is still open on SaskHandy.${bidSentence}\n\nIf you still need help, open the job and take action — respond to a bid, message a handyman, edit the job, or choose Keep Job Open. If there is no homeowner activity, the listing will be removed from the active marketplace in ${dayText}.`,
    ctaLabel: "Review Job",
    ctaUrl,
    footerNote:
      "If the listing is removed and you still need the work later, you can post a new job on SaskHandy.",
  });
}

export async function sendJobArchivedAfterInactivityEmail(params: {
  to: string;
  homeownerName?: string | null;
  jobTitle: string;
}) {
  await sendActionEmail({
    to: params.to,
    subject: `Your SaskHandy job was removed after inactivity`,
    heading: "Your job is no longer active",
    intro: params.homeownerName ? `Hi ${params.homeownerName},` : undefined,
    body: `We removed "${params.jobTitle}" from the active SaskHandy marketplace because there was no homeowner activity before the deadline. The listing is no longer visible to handymen and cannot receive new bids.\n\nIf you still need the work done, you can post a new job whenever you are ready.`,
    ctaLabel: "Post a New Job",
    ctaUrl: `${APP_URL}/post-job`,
  });
}

export async function sendExpiredJobBidClosedEmail(params: {
  to: string;
  handymanName?: string | null;
  jobTitle: string;
}) {
  await sendActionEmail({
    to: params.to,
    subject: `Job no longer available: "${params.jobTitle}"`,
    heading: "This job is no longer active",
    intro: params.handymanName ? `Hi ${params.handymanName},` : undefined,
    body: `The homeowner did not keep "${params.jobTitle}" active, so the listing was removed from the SaskHandy marketplace. Your pending bid was closed because the listing expired — it was not rejected by the homeowner.`,
    ctaLabel: "Browse Open Jobs",
    ctaUrl: `${APP_URL}/handyman/browse`,
  });
}


/** Customer-service notifications only. Destination is restricted to SaskHandy routes. */
export async function sendCommunicationEmail(params:{to:string;subject:string;body:string;path:string}){
 if(!/^\/(jobs\/\d+|handyman\/jobs\/\d+|handyman\/dashboard|admin)$/.test(params.path))throw Error("Invalid communication link");
 await sendActionEmail({to:params.to,subject:params.subject,heading:params.subject,body:params.body,ctaLabel:"Open SaskHandy",ctaUrl:APP_URL.replace(/\/$/,"")+params.path});
}
