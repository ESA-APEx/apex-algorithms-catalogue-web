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
    ["staging", "https://catalogue.dev.example.org/api/forum/connect", true],
    ["local development", "http://localhost:4321/api/forum/connect", true],
    ["production", "https://catalogue.example.org/api/forum/connect", false],
    ["preview", "https://preview.example.org/apps/my_service", false],
  ])("is %s: %s → %s", (_name, requestUrl, expected) => {
    expect(isDiscussionEnabled(requestUrl)).toBe(expected);
  });
});
