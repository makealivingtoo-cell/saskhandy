import {describe,it,expect} from "vitest";
import {adminMatches,adminPage,ADMIN_PAGE_SIZE} from "../shared/adminDirectory";
describe("admin directories",()=>{
 it("matches case-insensitive terms across directory fields",()=>{
  expect(adminMatches("  carpenter SASKATOON ",["Jane Doe","Carpenter","Saskatoon"])).toBe(true);
  expect(adminMatches("missing",["Jane Doe"])).toBe(false);
  expect(adminMatches("",[null,undefined])).toBe(true);
 });
 it("finds formatted or unformatted phone numbers without joining unrelated numeric fields",()=>{
  expect(adminMatches("(306) 555-0123",["Jane Doe","+13065550123"])).toBe(true);
  expect(adminMatches("3065550123",["Jane Doe","+1 306 555 0123"])).toBe(true);
  expect(adminMatches("12345",[123,45])).toBe(false);
 });
 it("paginates and clamps when a filtered or deleted result disappears",()=>{
  const items=Array.from({length:32},(_,i)=>i);
  expect(adminPage(items,0).rows).toHaveLength(ADMIN_PAGE_SIZE);
  expect(adminPage(items,2)).toEqual({rows:[30,31],page:2,pages:3,total:32});
  expect(adminPage(items.slice(0,4),3)).toEqual({rows:[0,1,2,3],page:0,pages:1,total:4});
  expect(adminPage([],4)).toEqual({rows:[],page:0,pages:1,total:0});
 });
});
