import { describe, expect, it } from "vitest";
import { getForumConfig, getSafeReturnPath, withBase } from "./config";
import { isSameOriginRequest } from "./http";

describe("getForumConfig", () => {
  it("defaults to the production forum without bot credentials", () => {
    expect(getForumConfig({})).toEqual({ origin: "https://forum.apex.esa.int" });
  });

  it("reads the category without bot credentials", () => {
    expect(getForumConfig({ DISCOURSE_CATEGORY_ID: "5" })).toEqual({
      origin: "https://forum.apex.esa.int",
      categoryId: 5,
    });
    expect(getForumConfig({ DISCOURSE_CATEGORY_ID: "abc" }).categoryId).toBeUndefined();
  });

  it("reads the bot credentials", () => {
    expect(
      getForumConfig({
        FORUM_URL: "https://forum.dev.apex.esa.int/",
        DISCOURSE_API_KEY: "key",
        DISCOURSE_API_USERNAME: "apex-catalogue",
        DISCOURSE_CATEGORY_ID: "5",
      }),
    ).toEqual({
      origin: "https://forum.dev.apex.esa.int",
      categoryId: 5,
      bot: { apiKey: "key", apiUsername: "apex-catalogue", categoryId: 5 },
    });
  });

  it("requires HTTPS", () => {
    expect(() => getForumConfig({ FORUM_URL: "http://forum.example.org" })).toThrow("HTTPS");
  });
});

describe("withBase", () => {
  it("joins the base path", () => {
    expect(withBase("/api/x", "/")).toBe("/api/x");
    expect(withBase("/api/x", "/pr-preview/pr-1/")).toBe("/pr-preview/pr-1/api/x");
    expect(withBase("api/x", "/base")).toBe("/base/api/x");
  });
});

describe("getSafeReturnPath", () => {
  it("keeps paths on this site", () => {
    expect(getSafeReturnPath("/apps/service#discussion")).toBe("/apps/service#discussion");
  });

  it.each([null, "", "https://evil.example", "//evil.example", "/\\evil.example", "/a\nb"])(
    "rejects %j",
    (value) => {
      expect(getSafeReturnPath(value)).toBe(withBase("/"));
    },
  );
});

describe("isSameOriginRequest", () => {
  const request = (headers: Record<string, string>) =>
    new Request("http://0.0.0.0:4321/api/forum/disconnect", { method: "POST", headers });

  it("accepts requests from the host they were sent to", () => {
    expect(isSameOriginRequest(request({ origin: "https://cat.example", host: "cat.example" }))).toBe(true);
    expect(
      isSameOriginRequest(
        request({ origin: "https://cat.example", host: "internal:4321", "x-forwarded-host": "cat.example" }),
      ),
    ).toBe(true);
  });

  it("rejects cross-site or origin-less requests", () => {
    expect(isSameOriginRequest(request({ origin: "https://evil.example", host: "cat.example" }))).toBe(false);
    expect(isSameOriginRequest(request({ host: "cat.example" }))).toBe(false);
  });
});
