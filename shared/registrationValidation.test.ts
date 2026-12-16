import { describe, expect, it } from "vitest";
import { registrationErrors } from "./registrationValidation";

const valid = {
  name: "Test User", email: "test@example.com", phoneNumber: "306-555-0100",
  password: "sample-password", confirmPassword: "sample-password",
  userType: "homeowner" as const, selectedSkills: [],
  agreeTerms: true, agreePrivacy: true, confirmAge: true,
};

describe("registration validation", () => {
  it("accepts a complete homeowner form without marketing or SMS consent", () => {
    expect(registrationErrors(valid)).toEqual({});
  });
  it("rejects an email mistakenly entered in the phone field", () => {
    expect(registrationErrors({ ...valid, phoneNumber: valid.email })).toHaveProperty("phoneNumber");
    expect(registrationErrors({ ...valid, phoneNumber: "abc3065550100@example.com" })).toHaveProperty("phoneNumber");
  });
  it("handles invalid and formatted valid phone numbers", () => {
    for (const phoneNumber of ["", "306", "306555010000", "23065550100", "++13065550100"]) {
      expect(registrationErrors({ ...valid, phoneNumber })).toHaveProperty("phoneNumber");
    }
    for (const phoneNumber of ["3065550100", "(306) 555-0100", "1-306-555-0100", "+1 306 555 0100", "+44 20 7946 0958"]) {
      expect(registrationErrors({ ...valid, phoneNumber })).toEqual({});
    }
  });
  it("rejects missing or invalid email and name", () => {
    for (const email of ["", "abc", "test@", "test@server", "test @example.com"]) {
      expect(registrationErrors({ ...valid, email })).toHaveProperty("email");
    }
    expect(registrationErrors({ ...valid, name: " " })).toHaveProperty("name");
    expect(registrationErrors({ ...valid, name: "x".repeat(121) })).toHaveProperty("name");
  });
  it("explains password length and matching errors", () => {
    expect(registrationErrors({ ...valid, password: "123", confirmPassword: "123" })).toHaveProperty("password");
    expect(registrationErrors({ ...valid, password: "x".repeat(101), confirmPassword: "x".repeat(101) })).toHaveProperty("password");
    expect(registrationErrors({ ...valid, confirmPassword: "" })).toHaveProperty("confirmPassword");
    expect(registrationErrors({ ...valid, confirmPassword: "different" })).toHaveProperty("confirmPassword");
  });
  it("requires skills only for handymen and preserves required agreements", () => {
    expect(registrationErrors({ ...valid, userType: "handyman" })).toHaveProperty("skills");
    expect(registrationErrors({ ...valid, userType: "handyman", selectedSkills: ["Carpentry"] })).toEqual({});
    expect(Object.keys(registrationErrors({ ...valid, agreeTerms: false, agreePrivacy: false, confirmAge: false }))).toEqual(["agreeTerms", "agreePrivacy", "confirmAge"]);
  });
  it("orders errors in the same order as the form and clears corrected fields", () => {
    expect(Object.keys(registrationErrors({ ...valid, name: "", phoneNumber: valid.email, confirmPassword: "different" }))).toEqual(["name", "phoneNumber", "confirmPassword"]);
    expect(registrationErrors(valid)).toEqual({});
  });
});
