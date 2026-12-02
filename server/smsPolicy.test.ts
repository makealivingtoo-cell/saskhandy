import {describe,it,expect} from "vitest";
import {createHmac} from "node:crypto";
import {normalizePhoneNumber,isStopMessage,smsQuietHours,shouldUpdateSmsStatus} from "../shared/smsPolicy";
import {validateTwilioSignature} from "./smsLedger";
describe("SMS safeguards",()=>{
 it("normalizes Canada numbers",()=>{expect(normalizePhoneNumber("(306) 555-1234")).toBe("+13065551234");expect(normalizePhoneNumber("123")).toBeNull();});
 it("recognizes opt out and avoids substring matches",()=>{expect(isStopMessage(" STOP ")).toBe(true);expect(isStopMessage("please stop by")).toBe(false);expect(isStopMessage("anything","STOP")).toBe(true);});
 it("uses Saskatchewan quiet hours",()=>{expect(smsQuietHours(new Date("2026-12-02T05:30:00Z"))).toBe(true);expect(smsQuietHours(new Date("2026-12-02T13:00:00Z"))).toBe(false);});
 it("rejects stale status transitions",()=>{expect(shouldUpdateSmsStatus("delivered","sent")).toBe(false);expect(shouldUpdateSmsStatus("queued","delivered")).toBe(true);});
 it("verifies exact callback URL and sorted fields",()=>{const url="https://example.com/api/webhooks/twilio/inbound",fields={To:"+13065551234",Body:"Hello"};const sig=createHmac("sha1","test").update(url+"BodyHelloTo+13065551234").digest("base64");expect(validateTwilioSignature(url,fields,sig,"test")).toBe(true);expect(validateTwilioSignature(url,{...fields,Body:"Changed"},sig,"test")).toBe(false);expect(validateTwilioSignature(url+"?x=1",fields,sig,"test")).toBe(false);});
});
