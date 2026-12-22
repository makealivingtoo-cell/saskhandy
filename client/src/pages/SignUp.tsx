import { readRequestStart, clearRequestStart, consumeBookingReturn, bindRequestStart } from "@/lib/requestDraft";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";
import { trackGrowth, type FunnelReason } from "@/lib/growthAnalytics";
import { trackCompleteRegistration } from "@/lib/metaPixel";
import { Eye, EyeOff, Hammer, Loader2, UserCheck, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { registrationErrors, type RegistrationField } from "@shared/registrationValidation";

type UserType = "homeowner" | "handyman";

const TERMS_VERSION = "2026-04-11";
const PRIVACY_VERSION = "2026-04-11";

const HANDYMAN_SKILLS = [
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

type HandymanSkill = (typeof HANDYMAN_SKILLS)[number];


export default function SignUp() {
  const { isAuthenticated, loading, user } = useAuth();
  const [, navigate] = useLocation();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [userType, setUserType] = useState<UserType>(() => new URLSearchParams(typeof window === "undefined" ? "" : window.location.search).get("role") === "handyman" ? "handyman" : "homeowner");
  const [selectedSkills, setSelectedSkills] = useState<HandymanSkill[]>([]);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [confirmAge, setConfirmAge] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const [smsConsent, setSmsConsent] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const registrationViewed = useRef(false);
  const registrationStarted = useRef(false);
  const reportedErrors = useRef(new Set<string>());
  const [touched, setTouched] = useState<Partial<Record<RegistrationField, boolean>>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  useEffect(() => {
    if (!loading && !isAuthenticated && !registrationViewed.current) {
      registrationViewed.current = true;
      trackGrowth("registration_view", userType);
    }
  }, [loading, isAuthenticated, userType]);
  const startRegistration = () => {
    if (!loading && !isAuthenticated && !registrationStarted.current) {
      registrationStarted.current = true;
      trackGrowth("registration_start", userType);
    }
  };

  useEffect(() => {
    if (!loading && isAuthenticated) {
      if (user?.role === "admin") { clearRequestStart(); navigate("/admin"); }
      else if (user?.userType === "handyman") { clearRequestStart(); navigate("/handyman/dashboard"); }
      else if (user?.userType === "homeowner") navigate(consumeBookingReturn()?"/book":readRequestStart(user.id) !== null ? "/post-job" : "/dashboard");
      else navigate("/role-select");
    }
  }, [loading, isAuthenticated, user, navigate]);

  const toggleSkill = (skill: HandymanSkill) => {
    setSelectedSkills((prev) =>
      prev.includes(skill)
        ? prev.filter((item) => item !== skill)
        : [...prev, skill]
    );
  };

  const signUp = trpc.auth.signUp.useMutation({
    onSuccess: (data: any) => {
      if (userType === "handyman") clearRequestStart();
      else if (typeof data?.user?.id === "number") bindRequestStart(data.user.id);
      trackCompleteRegistration("website", userType);
      trackGrowth("sign_up", userType);
      trackGrowth(data?.emailSent === false ? "verification_email_failed" : "verification_email_sent", userType);

      if (data?.emailSent === false) {
        toast.warning(
          "Account created, but verification email could not be sent yet. You can resend it on the next screen."
        );
      } else {
        toast.success(
          userType === "handyman"
            ? "Account created. Verify your email, then complete your profile and ID Name Matched approval before bidding."
            : "Account created. Check your email to verify your account."
        );
      }

      navigate(`/verify-email?email=${encodeURIComponent(email.trim())}`);
    },
    onError: (err) => {
      trackGrowth("registration_error", userType, {reason:"request_failed"});
      toast.error(err.message);
    },
  });

  const resendVerification = trpc.auth.resendVerification.useMutation({
    onSuccess: (data: any) => {
      trackGrowth(data?.emailSent ? "verification_email_sent" : "verification_email_failed", userType);
      if (data?.emailSent) {
        toast.success("Verification email sent.");
        navigate(`/verify-email?email=${encodeURIComponent(email.trim())}`);
      } else {
        toast.error("We could not send the verification email right now.");
      }
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });

  const errors = registrationErrors({
    name, email, phoneNumber, password, confirmPassword, userType, selectedSkills,
    agreeTerms, agreePrivacy, confirmAge,
  });
  const markTouched = (field: RegistrationField) => {
    setTouched(prev => prev[field] ? prev : { ...prev, [field]: true });
  };
  const visibleError = (field: RegistrationField) =>
    (submitAttempted || touched[field]) ? errors[field] : undefined;
  const errorProps = (field: RegistrationField, hintId?: string) => ({
    "aria-invalid": Boolean(visibleError(field)),
    "aria-describedby": [hintId, visibleError(field) ? `${field}-error` : undefined].filter(Boolean).join(" ") || undefined,
  });
  const fieldError = (field: RegistrationField) => {
    const message = visibleError(field);
    return message ? <p id={`${field}-error`} className="text-xs text-destructive" aria-live="polite">{message}</p> : null;
  };
  const fieldReason = (field: RegistrationField): FunnelReason => {
    switch (field) {
      case "phoneNumber": return "phone";
      case "confirmPassword": return "password_mismatch";
      case "agreeTerms":
      case "agreePrivacy":
      case "confirmAge": return "agreements";
      default: return field;
    }
  };
  const reportFieldError = (field: RegistrationField) => {
    markTouched(field);
    if (!loading && !isAuthenticated && errors[field] && !reportedErrors.current.has(field)) {
      reportedErrors.current.add(field);
      trackGrowth("registration_error", userType, { reason: fieldReason(field) });
    }
  };

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (signUp.isPending) return;
    setSubmitAttempted(true);
    trackGrowth("registration_submit", userType);
    const first = Object.keys(errors)[0] as RegistrationField | undefined;
    if (first) {
      trackGrowth("registration_error", userType, { reason: fieldReason(first) });
      const target = document.getElementById(first === "skills" ? "skillSelect" : first);
      target?.focus();
      target?.scrollIntoView({ block: "center" });
      return;
    }

    signUp.mutate({
      name: name.trim(),
      email: email.trim(),
      phoneNumber: phoneNumber.trim(),
      password,
      userType,
      skills: userType === "handyman" ? selectedSkills : [],
      agreeTerms: true,
      agreePrivacy: true,
      confirmAge: true,
      marketingOptIn,
      smsConsent,
      termsVersion: TERMS_VERSION,
      privacyVersion: PRIVACY_VERSION,
    });
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border/60 bg-white">
        <div className="container flex items-center justify-between h-14">
          <Link href="/">
            <div className="flex items-center gap-2 cursor-pointer">
              <div className="w-8 h-8 bg-primary rounded-md flex items-center justify-center">
                <Hammer className="w-4 h-4 text-primary-foreground" />
              </div>
              <span className="font-semibold text-base tracking-tight">SaskHandy</span>
            </div>
          </Link>

          <Link href="/">
            <span className="text-sm text-muted-foreground hover:text-foreground cursor-pointer">
              Back to Home
            </span>
          </Link>
        </div>
      </header>

      <main className="container py-10">
        <div className="max-w-md mx-auto">
          <div className="bg-white rounded-2xl border border-border/60 shadow-sm p-8">
            <div className="mb-6 text-center">
              <h1 className="text-2xl font-serif text-foreground mb-2">Join SaskHandy</h1>
              <p className="text-sm text-muted-foreground">
                Create an account to post jobs or bid on local home projects.
              </p>
            </div>

            <form onSubmit={handleSubmit} onFocusCapture={startRegistration} onChangeCapture={startRegistration} noValidate className="space-y-5">
              <div className="space-y-2">
                <label htmlFor="name" className="text-sm font-medium text-foreground">
                  Full Name
                </label>
                <Input
                  id="name"
                  {...errorProps("name")}
                  autoComplete="name"
                  onBlur={() => reportFieldError("name")}
                  placeholder="Your full name"
                  value={name}
                  onChange={(e) => { setName(e.target.value); markTouched("name"); }}
                  required
                  minLength={2}
                  maxLength={120}
                />
                {fieldError("name")}

                <p className="text-xs text-muted-foreground">
                  {userType === "handyman"
                    ? "Use your legal name. If you submit ID verification later, this name must match your government ID."
                    : "Use your real name so people know who they are communicating with."}
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="email" className="text-sm font-medium text-foreground">
                  Email
                </label>
                <Input
                  id="email"
                  {...errorProps("email")}
                  autoComplete="email"
                  onBlur={() => reportFieldError("email")}
                  type="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); markTouched("email"); }}
                  required
                />
                {fieldError("email")}
              </div>

              <div className="space-y-2">
                <label htmlFor="phoneNumber" className="text-sm font-medium text-foreground">
                  Phone Number
                </label>
                <Input
                  id="phoneNumber"
                  {...errorProps("phoneNumber", "phoneNumber-hint")}
                  onBlur={() => reportFieldError("phoneNumber")}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="306-555-1234"
                  value={phoneNumber}
                  onChange={(e) => { setPhoneNumber(e.target.value); markTouched("phoneNumber"); }}
                  required
                  maxLength={30}
                />
                {fieldError("phoneNumber")}
                <p id="phoneNumber-hint" className="text-xs text-muted-foreground">
                  Used for important SaskHandy job updates, payment updates, and support. Your
                  number is not shown publicly.
                </p>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-foreground">I am signing up as</label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setUserType("homeowner");
                      setSelectedSkills([]);
                    }}
                    className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                      userType === "homeowner"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-foreground hover:border-primary/30"
                    }`}
                  >
                    <span className="block text-sm font-semibold">Homeowner</span>
                    <span className="block text-xs mt-1 text-muted-foreground">
                      Post jobs and compare local bids.
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setUserType("handyman")}
                    className={`rounded-xl border px-4 py-3 text-left transition-colors ${
                      userType === "handyman"
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border text-foreground hover:border-primary/30"
                    }`}
                  >
                    <span className="block text-sm font-semibold">Handyman</span>
                    <span className="block text-xs mt-1 text-muted-foreground">
                      Build a verified profile and bid on local jobs.
                    </span>
                  </button>
                </div>
              </div>

              {userType === "handyman" && (
                <div className="space-y-4 rounded-xl border border-primary/20 bg-primary/5 p-4">
                  <div className="flex items-start gap-3">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                      <UserCheck className="w-4 h-4" />
                    </div>

                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Before you can bid
                      </p>
                      <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        To help homeowners feel safer, handymen must complete a profile and get ID
                        Name Matched before sending bids. After signup, you’ll add a profile photo,
                        short bio, skills/services, and submit ID for review.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label htmlFor="skillSelect" className="text-sm font-medium text-foreground">
                        Add your skills
                      </label>
                      <p className="text-xs text-muted-foreground mt-1">
                        Choose at least one skill so we can show you relevant local jobs.
                      </p>
                    </div>

                    <select
                      id="skillSelect"
                      {...errorProps("skills")}
                      value=""
                      onBlur={() => reportFieldError("skills")}
                      onChange={(e) => {
                        markTouched("skills");
                        const skill = e.target.value as HandymanSkill;
                        if (!skill) return;

                        setSelectedSkills((prev) =>
                          prev.includes(skill) ? prev : [...prev, skill]
                        );

                        e.currentTarget.value = "";
                      }}
                      className="w-full rounded-xl border border-border bg-white px-4 py-3 text-sm text-foreground outline-none transition-colors focus:border-primary aria-invalid:border-destructive"
                    >
                      <option value="">Select a skill to add...</option>
                      {HANDYMAN_SKILLS.filter((skill) => !selectedSkills.includes(skill)).map(
                        (skill) => (
                          <option key={skill} value={skill}>
                            {skill}
                          </option>
                        )
                      )}
                    </select>

                    {selectedSkills.length > 0 && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {selectedSkills.map((skill) => (
                          <span
                            key={skill}
                            className="inline-flex items-center gap-1 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary"
                          >
                            {skill}
                            <button
                              type="button"
                              onClick={() => toggleSkill(skill)}
                              className="rounded-full hover:bg-primary/10"
                              aria-label={`Remove ${skill}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}

                    {fieldError("skills")}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label htmlFor="password" className="text-sm font-medium text-foreground">
                  Password
                </label>

                <div className="relative">
                  <Input
                    id="password"
                    {...errorProps("password", "password-hint")}
                    autoComplete="new-password"
                    onBlur={() => reportFieldError("password")}
                    type={showPassword ? "text" : "password"}
                    placeholder="Create a password"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); markTouched("password"); }}
                    required
                    minLength={6}
                    maxLength={100}
                    className="pr-11"
                  />

                  <button
                    type="button"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {fieldError("password")}
                <p id="password-hint" className="text-xs text-muted-foreground">Use 6–100 characters. Choose a unique password.</p>
              </div>

              <div className="space-y-2">
                <label htmlFor="confirmPassword" className="text-sm font-medium text-foreground">
                  Confirm Password
                </label>

                <div className="relative">
                  <Input
                    id="confirmPassword"
                    {...errorProps("confirmPassword")}
                    autoComplete="new-password"
                    onBlur={() => reportFieldError("confirmPassword")}
                    type={showConfirmPassword ? "text" : "password"}
                    placeholder="Re-enter your password"
                    value={confirmPassword}
                    onChange={(e) => { setConfirmPassword(e.target.value); markTouched("confirmPassword"); }}
                    required
                    minLength={6}
                    maxLength={100}
                    className="pr-11"
                  />

                  <button
                    type="button"
                    aria-label={showConfirmPassword ? "Hide confirmation password" : "Show confirmation password"}
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    {showConfirmPassword ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                </div>
                {fieldError("confirmPassword")}
              </div>

              <div className="rounded-xl border border-border/60 bg-muted/20 p-3 space-y-2.5">
                <label className="flex items-start gap-2.5 text-xs sm:text-sm">
                  <input
                    type="checkbox"
                    id="agreeTerms"
                    {...errorProps("agreeTerms")}
                    required
                    checked={agreeTerms}
                    onChange={(e) => { setAgreeTerms(e.target.checked); markTouched("agreeTerms"); }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-border"
                  />
                  <span className="text-muted-foreground">
                    I agree to the{" "}
                    <Link href="/terms">
                      <span className="text-primary hover:underline cursor-pointer">
                        Terms and Conditions
                      </span>
                    </Link>
                    .
                  </span>
                </label>
                {fieldError("agreeTerms")}

                <label className="flex items-start gap-2.5 text-xs sm:text-sm">
                  <input
                    type="checkbox"
                    id="agreePrivacy"
                    {...errorProps("agreePrivacy")}
                    required
                    checked={agreePrivacy}
                    onChange={(e) => { setAgreePrivacy(e.target.checked); markTouched("agreePrivacy"); }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-border"
                  />
                  <span className="text-muted-foreground">
                    I have read and agree to the{" "}
                    <Link href="/privacy">
                      <span className="text-primary hover:underline cursor-pointer">
                        Privacy Policy
                      </span>
                    </Link>
                    .
                  </span>
                </label>
                {fieldError("agreePrivacy")}

                <label className="flex items-start gap-2.5 text-xs sm:text-sm">
                  <input
                    type="checkbox"
                    id="confirmAge"
                    {...errorProps("confirmAge")}
                    required
                    checked={confirmAge}
                    onChange={(e) => { setConfirmAge(e.target.checked); markTouched("confirmAge"); }}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-border"
                  />
                  <span className="text-muted-foreground">
                    I confirm that I am at least 18 years old and legally able to enter into this
                    agreement.
                  </span>
                </label>
                {fieldError("confirmAge")}

                <label className="flex items-start gap-2.5 text-xs sm:text-sm">
                  <input
                    type="checkbox"
                    checked={smsConsent}
                    onChange={(e) => setSmsConsent(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-border"
                  />
                  <span className="text-muted-foreground">
                    I agree to receive important SaskHandy text messages about my account, jobs, bids,
                    payments, disputes, and support. Message frequency varies. Message and data rates may apply. Reply STOP to opt out.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs sm:text-sm">
                  <input
                    type="checkbox"
                    checked={marketingOptIn}
                    onChange={(e) => setMarketingOptIn(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-border"
                  />
                  <span className="text-muted-foreground">
                    I would like to receive occasional product updates and service emails.
                  </span>
                </label>
              </div>

              {submitAttempted && Object.keys(errors).length > 0 && (
                <p className="text-sm text-destructive" role="alert">Please correct the highlighted fields to create your account.</p>
              )}
              {signUp.error?.data?.code === "CONFLICT" && (
                <div className="rounded-md border border-border bg-muted/30 p-3 text-sm space-y-2" role="alert">
                  <p>{signUp.error.message}</p>
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    <Link href="/sign-in" className="text-primary underline">Sign in</Link>
                    <Link href="/forgot-password" className="text-primary underline">Reset password</Link>
                    <Link href="/support" className="text-primary underline">Contact support</Link>
                  </div>
                </div>
              )}
              <Button
                type="submit"
                className="w-full"
                size="lg"
                disabled={signUp.isPending}
              >
                {signUp.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Creating Account...
                  </>
                ) : userType === "handyman" ? (
                  "Create Handyman Account"
                ) : (
                  "Create Homeowner Account"
                )}
              </Button>
            </form>

            <div className="mt-4 text-center space-y-2">
              <p className="text-sm text-muted-foreground">
                Already signed up but did not get the email?
              </p>

              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => { trackGrowth("verification_resend", userType); resendVerification.mutate({ email: email.trim() }); }}
                disabled={!email.trim() || resendVerification.isPending}
              >
                {resendVerification.isPending ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Resending...
                  </>
                ) : (
                  "Resend Verification Email"
                )}
              </Button>
            </div>

            <p className="text-sm text-muted-foreground text-center mt-6">
              Already have an account?{" "}
              <Link href="/sign-in">
                <span className="text-primary hover:underline cursor-pointer">Sign in</span>
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}