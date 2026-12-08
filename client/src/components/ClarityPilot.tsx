import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";

// Opt-in pilot. Do not enable in production until masking, consent and
// route-isolation checks have passed in staging.
// Fail closed on unknown hosts; staging and production never share a project.
const projectId = typeof window === "undefined" ? undefined : ({
  "saskhandy.com": "zq1ty501h0",
  "www.saskhandy.com": "zq1ty501h0",
  "saskhandy-v2.onrender.com": "zq29w45eqn",
} as Record<string, string>)[window.location.hostname];
export const clarityPilotEnabled = import.meta.env.VITE_CLARITY_ENABLED === "true" && Boolean(projectId);
const pilotPath = "/snow-removal-saskatoon";
const preferenceKey = "saskhandy:clarity-consent:v2:" + projectId;
const allowedParams = new Set(["utm_source","utm_medium","utm_campaign","utm_content","utm_term","utm_id","fbclid"]);
type Preference = "allow" | "decline" | null;
type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[][] };
const clarityWindow = () => window as Window & { clarity?: ClarityFn };

function readPreference(): Preference {
  try {
    const value = localStorage.getItem(preferenceKey);
    return value === "allow" || value === "decline" ? value : null;
  } catch { return null; }
}

function eligibleEntry() {
  if (window.location.pathname !== pilotPath || window.location.hash) return false;
  for (const [key, value] of new URLSearchParams(window.location.search)) {
    if (!allowedParams.has(key) || value.includes("@") || value.length > 300) return false;
  }
  if (document.referrer) {
    try {
      const ref = new URL(document.referrer);
      if (ref.origin === window.location.origin &&
          (ref.pathname !== pilotPath && ref.pathname !== "/" || ref.search || ref.hash)) return false;
    } catch { return false; }
  }
  return true;
}

function loadClarity() {
  const w = clarityWindow();
  if (w.clarity || !projectId) return;
  const stub: ClarityFn = (...args) => { (stub.q ??= []).push(args); };
  w.clarity = stub;
  stub("consentv2", { ad_Storage: "denied", analytics_Storage: "granted" });
  const script = document.createElement("script");
  script.async = true;
  script.src = "https://www.clarity.ms/tag/" + projectId;
  document.head.appendChild(script);
}

export function ClarityPilotBoundary({ children }: { children: ReactNode }) {
  const [location] = useLocation();
  const entry = useRef(clarityPilotEnabled && eligibleEntry());
  const started = useRef(false);
  const [preference, setPreference] = useState<Preference>(readPreference);
  const auth = trpc.auth.me.useQuery(undefined, {
    enabled: entry.current && location === pilotPath,
    retry: false, refetchOnWindowFocus: false,
  });
  const eligible = entry.current && location === pilotPath && auth.isSuccess && auth.data === null;
  const leaving = started.current && (!eligible || !eligibleEntry());

  // Defense in depth: prevent rendering another route in a recorded document.
  // Normal pilot-page links use full document navigation rather than SPA links.
  useLayoutEffect(() => {
    if (leaving) window.location.reload();
  }, [leaving]);

  useEffect(() => {
    if (!eligible || preference !== "allow" || started.current || !eligibleEntry()) return;
    started.current = true;
    loadClarity();
  }, [eligible, preference]);

  function choose(next: Exclude<Preference, null>) {
    try { localStorage.setItem(preferenceKey, next); } catch { /* no persistent consent */ }
    setPreference(next);
    if (next === "decline" && started.current) {
      clarityWindow().clarity?.("consentv2", { ad_Storage: "denied", analytics_Storage: "denied" });
      window.location.reload();
    }
  }

  if (leaving) return null;
  return <>
    {children}
    {eligible && <aside aria-label="Optional website analytics" className="fixed bottom-3 left-3 right-3 z-50 mx-auto max-w-lg rounded-lg border bg-background p-3 text-sm shadow-lg" data-clarity-mask="true">
      {preference === null ? <>
        <p>Help us improve this page by allowing Microsoft Clarity to record clicks, scrolling and page interactions. This is optional. <a href="/privacy" className="underline">Privacy policy</a>.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="rounded border px-3 py-2" onClick={() => choose("decline")}>Decline</button>
          <button type="button" className="rounded border px-3 py-2" onClick={() => choose("allow")}>Allow analytics</button>
        </div>
      </> : <button type="button" className="underline" onClick={() => choose(preference === "allow" ? "decline" : "allow")}>{preference === "allow" ? "Disable optional session analytics" : "Enable optional session analytics"}</button>}
    </aside>}
  </>;
}
