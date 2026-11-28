import {describe,it,expect} from "vitest";
import {analyticsPageContext} from "../client/src/lib/growthAnalytics";
describe("growth analytics URL minimization",()=>{
 it("keeps approved campaign parameters on public acquisition pages",()=>{const v=analyticsPageContext("https://saskhandy.com/snow-removal-saskatoon?utm_source=facebook&utm_medium=paid_social&utm_campaign=winter&email=person%40example.invalid#private");expect(v.page_location).toBe("https://saskhandy.com/snow-removal-saskatoon?utm_source=facebook&utm_medium=paid_social&utm_campaign=winter");});
 it("redacts private path identifiers and query strings",()=>{const v=analyticsPageContext("https://saskhandy.com/quote/secret-token?utm_source=private&email=person%40example.invalid","https://example.invalid/private?token=secret");expect(v.page_location).toBe("https://saskhandy.com/quote/:id");expect(v.page_referrer).toBe("https://example.invalid");});
 it("keeps professional campaign attribution but drops dashboard queries",()=>{expect(analyticsPageContext("https://saskhandy.com/handyman-jobs-saskatoon?utm_source=facebook").page_location).toBe("https://saskhandy.com/handyman-jobs-saskatoon?utm_source=facebook");expect(analyticsPageContext("https://saskhandy.com/handyman/dashboard?utm_source=private").page_location).toBe("https://saskhandy.com/handyman/dashboard");});
 it("does not send verification email addresses",()=>{expect(analyticsPageContext("https://saskhandy.com/verify-email?email=person%40example.invalid").page_location).toBe("https://saskhandy.com/verify-email");});
});
