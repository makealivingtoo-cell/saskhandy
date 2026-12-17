// One consistent booking flow across homeowner UI and job notifications.
// Selecting a handyman accepts the quote; payment confirmation secures the booking.
export const MARKETPLACE_BOOKING_COPY = {
  chooseCta: "Choose Handyman & Continue to Payment",
  continueCta: "Continue to Payment",
  reviewCta: "Review quote",
  quoteNextStep: "Review the quote, choose your handyman when you're ready, then continue to secure payment through SaskHandy.",
  paymentHold: "Your payment is held securely through SaskHandy until you confirm the job is complete.",
  selectionNotice: "Choosing accepts this quote and opens payment. You are not charged until you confirm payment.",
  pendingTitle: "One last step: secure your booking",
  pendingBody: "Your handyman has been selected, but your booking is not secured yet. Confirm availability, then complete payment through SaskHandy before the visit or work begins.",
} as const;

export function marketplaceQuoteSms(jobUrl: string) {
  return `SaskHandy: New quote! Review it, choose your handyman, then continue to secure payment: ${jobUrl}`;
}

export function marketplacePaymentNeededSms(jobUrl: string) {
  return `SaskHandy: Continue to payment to secure your booking. Payment is held until you confirm the work is complete: ${jobUrl}`;
}

export function marketplaceDashboardAction(status: string) {
  if (status === "awaiting_payment") return MARKETPLACE_BOOKING_COPY.continueCta;
  if (status === "open") return "View job & quotes";
  return null;
}
