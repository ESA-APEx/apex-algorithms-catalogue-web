import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { isDiscussionEnabled } from "./http";

// Uses the real feature flag configuration.
describe("serviceDiscussion feature flag", () => {
  const original = {
    staging: import.meta.env.PUBLIC_STAGING_BASE_URL,
    production: import.meta.env.PUBLIC_PRODUCTION_BASE_URL,
    preview: import.meta.env.PUBLIC_PREVIEW_BASE_URL,
  };

  beforeAll(() => {
    import.meta.env.PUBLIC_STAGING_BASE_URL = "https://catalogue.dev.example.org";
    import.meta.env.PUBLIC_PRODUCTION_BASE_URL = "https://catalogue.example.org";
    import.meta.env.PUBLIC_PREVIEW_BASE_URL = "https://preview.example.org";
  });

  afterAll(() => {
    import.meta.env.PUBLIC_STAGING_BASE_URL = original.staging;
    import.meta.env.PUBLIC_PRODUCTION_BASE_URL = original.production;
    import.meta.env.PUBLIC_PREVIEW_BASE_URL = original.preview;
  });

  it.each([
    ["staging", "https://catalogue.dev.example.org", true],
    ["local development", "http://localhost:4321", true],
    ["production", "https://catalogue.example.org", false],
    ["preview", "https://preview.example.org", false],
  ])("is %s: %s → %s", (_name, siteUrl, expected) => {
    expect(isDiscussionEnabled(siteUrl)).toBe(expected);
  });
});
