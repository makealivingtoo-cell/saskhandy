import { describe, expect, it } from "vitest";
import {
  homeRelationships,
  homeRequestDraftKey,
  positiveId,
  canReceiveHomeRequest,
} from "./homeRetention";

describe("home retention", () => {
  it("lists previously hired professionals without saving them and deduplicates favourites", () => {
    const now = new Date("2026-12-23T12:00:00Z");
    const latest = { id: 3, title: "Repair", handymanId: 2, updatedAt: now };
    const previous = {
      id: 1,
      title: "Assembly",
      handymanId: 2,
      updatedAt: new Date(0),
    };
    const result = homeRelationships(
      [2, 8],
      [
        latest,
        previous,
        { id: 4, title: "Painting", handymanId: 7, updatedAt: now },
      ]
    );
    expect([...result.keys()]).toEqual([2, 7, 8]);
    expect(result.get(2)).toEqual({ saved: true, lastProject: latest });
    expect(result.get(7)?.saved).toBe(false);
    expect(result.get(8)).toEqual({ saved: true, lastProject: null });
    expect(homeRelationships([], [{ ...latest, handymanId: null }]).size).toBe(
      0
    );
  });
  it("isolates public, private, account and maintenance drafts", () => {
    expect(homeRequestDraftKey(1, null, null)).toBe(
      "saskhandy-post-job-draft-v2:1"
    );
    expect(
      new Set([
        homeRequestDraftKey(1, 2, null),
        homeRequestDraftKey(1, 3, null),
        homeRequestDraftKey(2, 2, null),
        homeRequestDraftKey(1, null, 2),
        homeRequestDraftKey(1, null, null),
      ]).size
    ).toBe(5);
    for (const value of [
      null,
      "",
      "0",
      "-1",
      "1.5",
      "foo",
      "9999999999999999999999",
    ])
      expect(positiveId(value)).toBeNull();
    expect(positiveId("42")).toBe(42);
  });
  it("does not offer new work to unverified, restricted, unavailable or incomplete profiles", () => {
    const p = {
      emailVerified: true,
      identityStatus: "approved",
      bio: "A complete professional bio here.",
      profileImageUrl: "https://example.invalid/photo",
      restricted: false,
    };
    expect(canReceiveHomeRequest(p)).toBe(true);
    for (const change of [
      { emailVerified: false },
      { identityStatus: "pending" },
      { bio: "short" },
      { profileImageUrl: null },
      { restricted: true },
      { acceptingJobs: false },
    ]) {
      expect(canReceiveHomeRequest({ ...p, ...change })).toBe(false);
    }
  });
});
