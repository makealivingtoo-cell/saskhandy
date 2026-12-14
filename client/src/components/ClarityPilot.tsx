import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";

// Optional analytics pilot. Automatic cookieless mode requires a separately
// approved, time-limited release after privacy and route-isolation checks.
// Fail closed on unknown hosts; staging and production never share a project.
const projectId = typeof window === "undefined" ? undefined : ({
  "saskhandy.com": "zq1ty501h0",
  "www.saskhandy.com": "zq1ty501h0",
  "saskhandy-v2.onrender.com": "zq29w45eqn",
} as Record<string, string>)[window.location.hostname];
export const clarityPilotEnabled = import.meta.env.VITE_CLARITY_ENABLED === "true" && Boolean(projectId);
const pilotStart = Date.parse(import.meta.env.VITE_CLARITY_OPTOUT_START ?? "");
const pilotEnd = Date.parse(import.meta.env.VITE_CLARITY_OPTOUT_END ?? "");
// Only activate after an approved launch; unknown or invalid dates fail closed.
export function clarityOptOutActive(now = Date.now()) {
  return clarityPilotEnabled && import.meta.env.VITE_CLARITY_OPTOUT_PILOT === "true" &&
    Number.isFinite(pilotStart) && Number.isFinite(pilotEnd) &&
    pilotEnd > pilotStart && pilotEnd - pilotStart <= 7 * 24 * 60 * 60 * 1000 &&
    now >= pilotStart && now < pilotEnd;
}
// Explicit allowlist: do not add authenticated, token-bearing or user-content routes here.
const publicPaths = new Set([
  "/",
  "/about",
  "/snow-removal-saskatoon",
  "/furniture-assembly-saskatoon",
  "/property-maintenance-saskatoon",
  "/house-cleaning-saskatoon",
  "/handyman-jobs-saskatoon",
  "/blog",
  "/saskatchewan-handyman-services",
  "/saskatoon-handyman-services",
  "/regina-handyman-services",
  "/local-handyman-services-regina",
  "/tv-mounting-regina",
  "/furniture-assembly-regina",
  "/drywall-repair-regina",
  "/fence-repair-regina",
  "/deck-repair-regina",
  "/minor-plumbing-handyman-regina",
  "/interior-painting-handyman-regina",
  "/ring-doorbell-installation-regina",
  "/furniture-assembly-saskatchewan",
  "/tv-mounting-saskatchewan",
  "/plumbing-repairs-saskatchewan",
  "/electrical-help-saskatchewan",
  "/yard-work-saskatchewan",
  "/drywall-painting-saskatchewan",
  "/moose-jaw-handyman-services",
  "/prince-albert-handyman-services",
  "/warman-handyman-services",
  "/martensville-handyman-services",
  "/tv-mounting-saskatoon",
  "/best-tv-wall-mount-saskatoon",
  "/ring-doorbell-installation-saskatoon",
  "/smart-doorbell-installation-saskatoon",
  "/smart-home-doorbell-integration-saskatoon",
  "/diy-vs-professional-doorbell-installation-saskatoon",
  "/local-seo-tv-mounting-doorbell-installation-saskatoon",
  "/deck-repair-saskatoon",
  "/professional-deck-staining-saskatoon",
  "/fence-repair-and-gate-fix-saskatoon",
  "/fence-post-replacement-saskatoon",
  "/drywall-repair-and-patching-saskatoon",
  "/ceiling-drywall-water-damage-repair-saskatoon",
  "/interior-painting-handyman-saskatoon",
  "/baseboard-and-trim-installation-saskatoon",
  "/faucet-repair-and-installation-saskatoon",
  "/leaky-toilet-repair-service-saskatoon",
  "/minor-plumbing-handyman-saskatoon",
  "/caulking-repair-bathtub-shower-saskatoon",
  "/ikea-furniture-assembly-saskatoon",
  "/wayfair-furniture-assembler-saskatoon",
  "/bbq-assembly-service-saskatoon",
  "/wall-hanging-mirror-and-art-installation-saskatoon",
  "/blinds-and-curtain-rod-installation-saskatoon",
  "/interior-door-hanging-service-saskatoon",
  "/deadbolt-and-door-lock-replacement-saskatoon",
  "/local-handyman-services-saskatoon",
  "/terms",
  "/blog/furniture-assembly-quote-checklist-saskatoon",
  "/blog/how-to-price-handyman-jobs",
  "/blog/winter-home-maintenance-checklist-saskatoon",
  "/blog/how-to-create-a-handyman-quote",
  "/blog/snow-removal-quote-checklist-saskatoon",
  "/blog/finding-handyman-customers-saskatoon",
  "/blog/how-to-hire-a-handyman-in-saskatchewan",
  "/blog/small-home-jobs-you-should-not-put-off",
  "/blog/what-homeowners-should-ask-before-accepting-a-bid"
]);
const preferenceKey = "saskhandy:clarity-consent:v3:" + projectId;
const allowedParams = new Set(["utm_source","utm_medium","utm_campaign","utm_content","utm_term","utm_id","fbclid","utm_source_platform","gclid","dclid","gbraid","wbraid","msclkid"]);
type Preference = "allow" | "decline" | null;
type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[][] };
const clarityWindow = () => window as Window & { clarity?: ClarityFn };

function readPreference(): Preference {
  try {
    if (sessionStorage.getItem(preferenceKey) === "decline") return "decline";
    const value = localStorage.getItem(preferenceKey);
    // Browser privacy signals take precedence over automatic collection.
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (nav.globalPrivacyControl === true || nav.doNotTrack === "1") return "decline";
    return value === "allow" || value === "decline" ? value : null;
  } catch { return "decline"; }
}

function safePublicUrl(url: URL) {
  if (!publicPaths.has(url.pathname) || url.hash) return false;
  for (const [key, value] of url.searchParams) {
    if (!allowedParams.has(key) || /[@\r\n]/.test(value) || value.length > 200) return false;
  }
  return true;
}

function eligibleEntry() {
  if (!safePublicUrl(new URL(window.location.href))) return false;
  if (document.referrer) {
    try {
      const ref = new URL(document.referrer);
      // Avoid replaying a document with a sensitive route/token in its referrer.
      if (ref.origin === window.location.origin ? !safePublicUrl(ref) :
          (ref.pathname !== "/" || Boolean(ref.search || ref.hash))) return false;
    } catch { return false; }
  }
  return true;
}

// Clarity has no documented full replay-off switch for a running SPA document.
// Use real document navigation before any new URL can be observed by the tag.
function isolateNavigation() {
  const push = history.pushState;
  const replace = history.replaceState;
  const wrap = (original: History["pushState"], replaceEntry: boolean): History["pushState"] =>
    function (this: History, data: unknown, unused: string, url?: string | URL | null) {
      if (url != null) {
        const destination = new URL(url, window.location.href);
        if (destination.origin === window.location.origin && destination.href !== window.location.href) {
          if (replaceEntry) window.location.replace(destination.href);
          else window.location.assign(destination.href);
          return;
        }
      }
      return original.call(this, data, unused, url);
    };
  const guardedPush = wrap(push, false);
  const guardedReplace = wrap(replace, true);
  history.pushState = guardedPush;
  history.replaceState = guardedReplace;
  const originalUrl = window.location.href;
  const handlePop = () => {
    if (window.location.href !== originalUrl) window.location.reload();
  };
  window.addEventListener("popstate", handlePop, true);
  return () => {
    if (history.pushState === guardedPush) history.pushState = push;
    if (history.replaceState === guardedReplace) history.replaceState = replace;
    window.removeEventListener("popstate", handlePop, true);
  };
}

function loadClarity(allowCookies: boolean) {
  const w = clarityWindow();
  if (w.clarity || !projectId) return;
  const stub: ClarityFn = (...args) => { (stub.q ??= []).push(args); };
  w.clarity = stub;
  stub("consentv2", { ad_Storage: "denied", analytics_Storage: allowCookies ? "granted" : "denied" });
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.clarity.ms/tag/" + projectId;
  document.head.appendChild(script);
}

export function ClarityPilotBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const entry = useRef(clarityPilotEnabled && eligibleEntry());
  const started = useRef(false);
  const originalUrl = useRef(window.location.href);
  const [preference, setPreference] = useState<Preference>(readPreference);
  const auth = trpc.auth.me.useQuery(undefined, {
    enabled: entry.current && publicPaths.has(location),
    retry: false, refetchOnWindowFocus: false,
  });
  const eligible = entry.current && publicPaths.has(location) && auth.isSuccess && auth.data === null && window.location.href === originalUrl.current;
  const automatic = preference === null && clarityOptOutActive();
  const leaving = started.current && (!eligible || !eligibleEntry());

  useLayoutEffect(() => {
    if (!entry.current) return;
    return isolateNavigation();
  }, []);

  // Defense in depth: prevent rendering another route in a recorded document.
  // Normal pilot-page links use full document navigation rather than SPA links.
  useLayoutEffect(() => {
    if (leaving) window.location.reload();
  }, [leaving]);

  useEffect(() => {
    if (!eligible || (preference !== "allow" && !automatic) || started.current || !eligibleEntry()) return;
    const start = () => {
      if (started.current || !eligibleEntry() || readPreference() === "decline") return;
      if (preference !== "allow" && !clarityOptOutActive()) return;
      started.current = true;
      loadClarity(preference === "allow");
    };
    if (!automatic) { start(); return; }
    // Give visitors a chance to read the non-blocking notice and opt out first.
    const timer = window.setTimeout(start, 10000);
    return () => window.clearTimeout(timer);
  }, [eligible, preference, automatic]);

  useEffect(() => {
    if (!automatic) return;
    // End automatic recording even if a public page is left open at pilot expiry.
    const timer = window.setTimeout(() => window.location.reload(), Math.max(0, pilotEnd - Date.now()));
    return () => window.clearTimeout(timer);
  }, [automatic]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key !== preferenceKey && event.key !== null) return;
      const next = readPreference();
      setPreference(next);
      if (started.current && next !== "allow") window.location.reload();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function choose(next: Exclude<Preference, null>) {
    try {
      if (next === "decline") sessionStorage.setItem(preferenceKey, "decline");
      localStorage.setItem(preferenceKey, next);
      if (next === "allow") sessionStorage.removeItem(preferenceKey);
    } catch {
      // If we cannot persist a refusal, leave the recording-eligible page.
      if (next === "decline") { window.location.replace("/privacy"); return; }
      return;
    }
    const saved = readPreference();
    setPreference(saved);
    if (started.current) {
      if (saved === "decline") {
        clarityWindow().clarity?.("consentv2", { ad_Storage: "denied", analytics_Storage: "denied" });
      }
      // A fresh document applies the saved setting rather than reusing a tag
      // initialized in a different consent mode.
      window.location.reload();
    }
  }

  if (leaving) return null;
  return <>
    {eligible && automatic && <aside aria-label="Analytics notice" className="border-b bg-background px-4 py-2 text-sm text-muted-foreground" data-clarity-mask="true">
      Microsoft Clarity collects optional cookieless page interaction analytics on this public page to improve usability. <button type="button" className="underline" onClick={() => choose("decline")}>Turn off analytics</button>. <a href="/privacy" className="underline">Privacy policy</a>.
    </aside>}
    {children}
    {eligible && <aside aria-label="Privacy and analytics settings" className="mx-auto max-w-5xl px-4 py-3 text-sm text-muted-foreground" data-clarity-mask="true">
      <h2 className="font-medium">Privacy &amp; Analytics Settings</h2>
      <p>Optional Microsoft Clarity session analytics help us improve public pages. <a href="/privacy" className="underline">Privacy policy</a>.</p>
      {automatic && <p>Cookieless analytics is enabled by default during our temporary pilot. You can turn it off below.</p>}
      <div className="mt-1 flex flex-wrap gap-3">
        {preference !== "allow" && <button type="button" className="underline" onClick={() => choose("allow")}>Allow session analytics with cookies</button>}
        {preference !== "decline" && <button type="button" className="underline" onClick={() => choose("decline")}>{preference === "allow" || automatic ? "Turn off session analytics" : "Decline optional session analytics"}</button>}
        {preference === "decline" && <span>Session analytics disabled.</span>}
      </div>
    </aside>}
  </>;
}
