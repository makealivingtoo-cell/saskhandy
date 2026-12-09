// Guest text stays in the initiating tab until a successful account creation.
// Only an account-bound draft is shared across tabs, never via URLs or analytics.
const KEY = "saskhandy-request-start-v2";
const PREFIX = "saskhandy-request-start-account-v1:";
export const REQUEST_DRAFT_TTL = 24 * 60 * 60 * 1000;
type Pending = { idea: string; at: number; owner?: number };
function read(store: Storage, key: string): Pending | null {
  try {
    const v = JSON.parse(store.getItem(key) ?? "null");
    if (v && typeof v.idea === "string" && typeof v.at === "number" &&
        Date.now() >= v.at && Date.now() - v.at < REQUEST_DRAFT_TTL) return v;
    store.removeItem(key);
  } catch { try { store.removeItem(key); } catch {} }
  return null;
}
export function saveRequestStart(idea: string): void {
  try { sessionStorage.setItem(KEY, JSON.stringify({idea:idea.trim().slice(0,2000),at:Date.now()})); } catch {}
}
export function readRequestStart(owner?: number): string | null {
  try {
    if (owner !== undefined) {
      try {
        const shared = read(localStorage, PREFIX+owner);
        if (shared?.owner === owner) return shared.idea;
      } catch {}
    }
    const tab = read(sessionStorage, KEY);
    return tab && (tab.owner === undefined || tab.owner === owner) ? tab.idea : null;
  } catch { return null; }
}
// Called only with the server-returned ID of a successfully created homeowner.
export function bindRequestStart(owner: number): void {
  if (!Number.isSafeInteger(owner) || owner <= 0) return;
  try {
    const draft = read(sessionStorage, KEY);
    if (!draft || (draft.owner !== undefined && draft.owner !== owner)) return;
    const bound = JSON.stringify({...draft,owner});
    sessionStorage.setItem(KEY,bound);
    try {
      localStorage.setItem(PREFIX+owner,bound);
      sessionStorage.removeItem(KEY);
    } catch { /* same-tab fallback if persistent storage is unavailable */ }
  } catch {}
}
export function clearRequestStart(owner?: number): void {
  try {
    const draft = read(sessionStorage, KEY);
    if (draft && (draft.owner === undefined || draft.owner === owner || owner === undefined)) sessionStorage.removeItem(KEY);
  } catch {}
  if (owner !== undefined) { try { localStorage.removeItem(PREFIX+owner); } catch {} }
}

const BOOK_KEY="saskhandy-book-return";
export function rememberBookingReturn(){try{sessionStorage.setItem(BOOK_KEY,String(Date.now()));}catch{}}
export function consumeBookingReturn(){try{const value=sessionStorage.getItem(BOOK_KEY);sessionStorage.removeItem(BOOK_KEY);return !!value&&Date.now()-Number(value)>=0&&Date.now()-Number(value)<3600000;}catch{return false;}}
