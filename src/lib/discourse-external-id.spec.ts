import { describe, expect, it } from "vitest";
import { getDiscourseExternalId } from "./discourse-external-id.mjs";

// Characters accepted by Discourse's /t/external_id/:external_id route.
const ROUTE_SAFE = /^[\w-]+$/;

describe("getDiscourseExternalId", () => {
  it("prefixes the service ID", () => {
    // The bare IDs are still held by topics deleted on the dev forum.
    expect(getDiscourseExternalId("agriculture_growth_stage")).toBe(
      "catalogue-agriculture_growth_stage",
    );
  });

  it("shortens long IDs with a hash and keeps them unique", () => {
    const a = getDiscourseExternalId("a".repeat(60));
    const b = getDiscourseExternalId(`${"a".repeat(59)}b`);
    expect(a).toHaveLength(50);
    expect(a).toMatch(ROUTE_SAFE);
    expect(a.startsWith("catalogue-aaaa")).toBe(true);
    expect(a).not.toBe(b);
  });

  it("replaces characters the forum route doesn't accept", () => {
    const id = getDiscourseExternalId("my.service/v1");
    expect(id).toMatch(ROUTE_SAFE);
    expect(id.startsWith("catalogue-my-service-v1-")).toBe(true);
    expect(id).not.toBe(getDiscourseExternalId("my-service-v1"));
  });
});
