import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {saveRequestStart,readRequestStart,bindRequestStart,clearRequestStart,REQUEST_DRAFT_TTL} from "../client/src/lib/requestDraft";
function storage(){
 const data=new Map<string,string>();
 return {getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value)},removeItem:(key:string)=>{data.delete(key)}};
}
beforeEach(()=>{vi.useFakeTimers();vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));vi.stubGlobal("sessionStorage",storage());vi.stubGlobal("localStorage",storage());});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});
it("retains a same-tab draft for up to 24 hours",()=>{saveRequestStart("Fix my sink");vi.advanceTimersByTime(REQUEST_DRAFT_TTL-1);expect(readRequestStart(1)).toBe("Fix my sink");vi.advanceTimersByTime(1);expect(readRequestStart(1)).toBeNull();});
it("retains a newly registered account's draft across tabs, not for another account",()=>{saveRequestStart("Mount a TV");bindRequestStart(12);vi.stubGlobal("sessionStorage",storage());expect(readRequestStart(12)).toBe("Mount a TV");expect(readRequestStart(13)).toBeNull();expect(readRequestStart()).toBeNull();clearRequestStart(13);expect(readRequestStart(12)).toBe("Mount a TV");clearRequestStart(12);expect(readRequestStart(12)).toBeNull();});
it("preserves original expiry when binding",()=>{saveRequestStart("Repair fence");vi.advanceTimersByTime(REQUEST_DRAFT_TTL-1);bindRequestStart(12);vi.stubGlobal("sessionStorage",storage());vi.advanceTimersByTime(1);expect(readRequestStart(12)).toBeNull();});
it("falls back to same-tab storage if localStorage is unavailable",()=>{saveRequestStart("Repair gate");vi.stubGlobal("localStorage",{getItem:()=>{throw Error("blocked")},setItem:()=>{throw Error("blocked")},removeItem:()=>{throw Error("blocked")}});bindRequestStart(12);expect(readRequestStart(12)).toBe("Repair gate");expect(readRequestStart(13)).toBeNull();});
