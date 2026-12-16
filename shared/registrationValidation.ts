import { normalizePhoneNumber } from "./smsPolicy.ts";

export type RegistrationField =
  | "name" | "email" | "phoneNumber" | "password" | "confirmPassword"
  | "skills" | "agreeTerms" | "agreePrivacy" | "confirmAge";

type RegistrationValues = {
  name: string;
  email: string;
  phoneNumber: string;
  password: string;
  confirmPassword: string;
  userType: "homeowner" | "handyman";
  selectedSkills: readonly string[];
  agreeTerms: boolean;
  agreePrivacy: boolean;
  confirmAge: boolean;
};

// Keep field order aligned with the signup page for focus on failed submission.
export function registrationErrors(values: RegistrationValues): Partial<Record<RegistrationField, string>> {
  const errors: Partial<Record<RegistrationField, string>> = {};
  const name = values.name.trim();
  const email = values.email.trim();
  const phone = values.phoneNumber.trim();
  if (name.length < 2) errors.name = "Enter your full name (at least 2 characters).";
  else if (name.length > 120) errors.name = "Your name must be 120 characters or fewer.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "Enter a valid email address, like name@example.com.";
  if (!/^\+?[\d\s().-]+$/.test(phone) || phone.length < 10 || phone.length > 30 || !normalizePhoneNumber(phone)) {
    errors.phoneNumber = "Enter a valid phone number, like 306-555-1234. For international numbers, include + and the country code.";
  }
  if (values.userType === "handyman" && values.selectedSkills.length === 0) errors.skills = "Select at least one skill.";
  if (values.password.length < 6) errors.password = "Use at least 6 characters.";
  else if (values.password.length > 100) errors.password = "Use no more than 100 characters.";
  if (!values.confirmPassword) errors.confirmPassword = "Re-enter your password.";
  else if (values.confirmPassword !== values.password) errors.confirmPassword = "Passwords do not match.";
  if (!values.agreeTerms) errors.agreeTerms = "Accept the Terms and Conditions to continue.";
  if (!values.agreePrivacy) errors.agreePrivacy = "Accept the Privacy Policy to continue.";
  if (!values.confirmAge) errors.confirmAge = "Confirm that you are at least 18 years old.";
  return errors;
}
