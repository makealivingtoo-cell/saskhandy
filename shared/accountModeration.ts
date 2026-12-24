export const accountStatuses = ["active", "restricted", "locked", "suspended"] as const;
export type AccountStatus = typeof accountStatuses[number];

export function effectiveAccountStatus(state: {status: AccountStatus; expiresAt: Date | null} | null | undefined, now = new Date()): AccountStatus {
  return !state || (state.expiresAt && state.expiresAt <= now) ? "active" : state.status;
}

// Restricted accounts can finish existing work, but cannot acquire new work.
// Locked/suspended accounts additionally have a narrow mutation allowlist.
// Read access, support, disputes and earned payouts are preserved.
const newWork = new Set([
  "auth.setUserType", "bids.create", "quotes.create", "quotes.send",
  "referralJobs.accept", "instantBooking.publish", "instantBooking.publishSchedule", "appointments.setAvailability",
  "serviceWorkflows.proposeAddition", "jobs.create", "instantBooking.reserve"
]);
const allowedWhileLocked = new Set([
  "support.createTicket", "support.reply", "notifications.markRead", "notifications.markAllRead",
  "disputes.create", "reports.create", "refunds.propose", "refunds.respond",
  "payments.requestPayout", "workReviews.markReady", "jobs.updateStatus",
  "quotes.complete", "quotes.cancelSent", "quotes.deleteDraft", "referralJobs.decline",
  "referralJobs.recordActivity", "messages.create", "appointments.propose",
  "appointments.respond", "appointments.cancel", "instantBooking.withdraw", "instantBooking.withdrawMany",
  "commission.checkout", "commission.refresh", "commission.dispute", "auth.deleteMyAccount", "serviceWorkflows.reportMissed", "reviews.create"
]);
export function accountActionAllowed(status: AccountStatus, path: string, type: string): boolean {
  if (status === "active" || type !== "mutation") return true;
  if (newWork.has(path)) return false;
  if (status === "restricted") return true;
  return allowedWhileLocked.has(path);
}
