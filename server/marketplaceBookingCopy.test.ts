import { describe, expect, it } from "vitest";
import { MARKETPLACE_BOOKING_COPY, marketplaceDashboardAction, marketplaceQuoteSms, marketplacePaymentNeededSms } from "../shared/marketplaceBookingCopy";

describe("homeowner marketplace booking copy", () => {
  const jobUrl = "https://saskhandy.com/jobs/123";
  it("distinguishes selecting a quote from authorizing a payment", () => {
    expect(MARKETPLACE_BOOKING_COPY.chooseCta).toBe("Choose Handyman & Continue to Payment");
    expect(MARKETPLACE_BOOKING_COPY.selectionNotice).toContain("not charged until you confirm payment");
    expect(MARKETPLACE_BOOKING_COPY.pendingBody).toContain("booking is not secured yet");
  });
  it("links the correct job in compact transactional texts with a clear next step", () => {
    const quote = marketplaceQuoteSms(jobUrl);
    const payment = marketplacePaymentNeededSms(jobUrl);
    expect(quote).toContain("choose your handyman, then continue to secure payment");
    expect(payment).toContain("held until you confirm the work is complete");
    for (const message of [quote, payment]) {
      expect(message).toContain(jobUrl);
      expect(message.length).toBeLessThanOrEqual(160);
      expect(message).toMatch(/^[\x20-\x7e]+$/);
    }
  });
  it("shows the payment action only on jobs awaiting payment", () => {
    expect(marketplaceDashboardAction("awaiting_payment")).toBe("Continue to Payment");
    expect(marketplaceDashboardAction("open")).toBe("View job & quotes");
    for (const status of ["in_progress", "completed", "cancelled", "disputed"]) {
      expect(marketplaceDashboardAction(status)).toBeNull();
    }
  });
});
