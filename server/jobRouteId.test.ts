import {describe,it,expect} from "vitest";
import {parseJobRouteId,professionalJobHref} from "../shared/jobRouteId";
describe("job routes",()=>{it("rejects malformed, partial and unsafe identifiers",()=>{for(const value of ["NaN","undefined","12abc","0","-2","1.5",null,undefined,NaN,"9007199254740992"])expect(parseJobRouteId(value)).toBe(0);});it("links valid numeric IDs only",()=>{expect(professionalJobHref(42)).toBe("/handyman/jobs/42");expect(professionalJobHref("NaN")).toBe("/handyman/browse");});});
