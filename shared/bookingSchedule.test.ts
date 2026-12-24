import {describe,it,expect} from "vitest";
import {planBookingSchedule,localDateBounds,saskatoonDate,validBookingWindow} from "./bookingSchedule";
const now=new Date("2026-12-23T18:00:00Z");
const daily={start:"09:00",end:"13:00",duration:60,gap:30};
describe("instant booking schedule",()=>{
 it("splits selected dates into individually bookable windows with travel gaps, in Saskatchewan time",()=>{
  const result=planBookingSchedule({...daily,mode:"dates",dates:["2026-12-26","2026-12-24","2026-12-24"]},now);
  expect(result.map(w=>w.startAt.toISOString())).toEqual(["2026-12-24T15:00:00.000Z","2026-12-24T16:30:00.000Z","2026-12-24T18:00:00.000Z","2026-12-26T15:00:00.000Z","2026-12-26T16:30:00.000Z","2026-12-26T18:00:00.000Z"]);
  expect(result.every(w=>w.endAt.getTime()-w.startAt.getTime()===3600000)).toBe(true);
 });
 it("repeats only selected weekdays in an inclusive finite range",()=>{
  const result=planBookingSchedule({...daily,mode:"weekly",from:"2026-12-24",through:"2027-01-04",weekdays:[1,5]},now);
  expect([...new Set(result.map(w=>saskatoonDate(w.startAt)))]).toEqual(["2026-12-25","2026-12-28","2027-01-01","2027-01-04"]);
 });
 it("supports one exact appointment and back-to-back slots",()=>{
  expect(planBookingSchedule({mode:"dates",dates:["2026-12-24"],start:"09:00",end:"10:00",duration:60,gap:0},now)).toHaveLength(1);
  const slots=planBookingSchedule({...daily,gap:0,mode:"dates",dates:["2026-12-24"]},now);
  expect(slots).toHaveLength(4);expect(slots[0].endAt).toEqual(slots[1].startAt);
 });
 it("rejects invalid calendar dates, dates outside the horizon, stale starts and invalid daily hours",()=>{
  for(const date of ["2026-02-30","2027-02-31","2026-12-22","2027-04-01","2026-12-23"])expect(()=>planBookingSchedule({...daily,mode:"dates",dates:[date]},now)).toThrow();
  for(const patch of [{start:"24:00"},{end:"08:00"},{end:"09:45"},{duration:25},{gap:-15}])expect(()=>planBookingSchedule({...daily,...patch,mode:"dates",dates:["2026-12-24"]},now)).toThrow();
  expect(()=>planBookingSchedule({...daily,mode:"weekly",from:"2026-12-24",through:"2026-12-25",weekdays:[1]},now)).toThrow();
  expect(()=>planBookingSchedule({...daily,mode:"weekly",from:"2026-12-25",through:"2026-12-24",weekdays:[5]},now)).toThrow();
  expect(()=>planBookingSchedule({...daily,mode:"dates",dates:[]},now)).toThrow();
 });
 it("caps large schedules and accepts the exact 60-day start boundary",()=>{
  expect(()=>planBookingSchedule({mode:"weekly",from:"2026-12-24",through:"2027-02-01",weekdays:[0,1,2,3,4,5,6],start:"09:00",end:"17:00",duration:30,gap:0},now)).toThrow(/200/);
  const limit=new Date(now.getTime()+60*86400000);
  expect(validBookingWindow(limit,new Date(limit.getTime()+3600000),now)).toBe(true);
  expect(validBookingWindow(new Date(limit.getTime()+1),new Date(limit.getTime()+3600000),now)).toBe(false);
 });
 it("uses Saskatchewan date boundaries even when UTC is on the next day",()=>{
  expect(saskatoonDate(new Date("2026-12-24T02:00:00Z"))).toBe("2026-12-23");
  expect(localDateBounds("2026-12-24").startAt.toISOString()).toBe("2026-12-24T06:00:00.000Z");
  expect(localDateBounds("2026-12-24").endAt.toISOString()).toBe("2026-12-25T06:00:00.000Z");
 });
});
