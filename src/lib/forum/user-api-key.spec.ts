import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildAuthorisationUrl,
  createPendingAuthorisation,
  decryptAuthorisationPayload,
  seal,
  unseal,
} from "./user-api-key";

const SECRET = "test-secret";

// Mirrors Discourse: Base64.encode64(public_key.public_encrypt(payload)) uses PKCS#1 v1.5.
const discourseEncrypt = (publicKey: string, payload: object) =>
  crypto
    .publicEncrypt(
      { key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING },
      Buffer.from(JSON.stringify(payload)),
    )
    .toString("base64")
    .replace(/(.{60})/g, "$1\n");

describe("seal / unseal", () => {
  it("round-trips a value", () => {
    const value = { key: "abc", clientId: "id", username: "jane" };
    expect(unseal(seal(value, SECRET), SECRET)).toEqual(value);
  });

  it("rejects tampered values and other secrets", () => {
    const sealed = seal({ key: "abc" }, SECRET);
    const tampered = `${sealed.slice(0, -2)}${sealed.endsWith("A") ? "B" : "A"}A`;
    expect(unseal(tampered, SECRET)).toBeUndefined();
    expect(unseal(sealed, "other-secret")).toBeUndefined();
    expect(unseal(undefined, SECRET)).toBeUndefined();
    expect(unseal("not-a-cookie", SECRET)).toBeUndefined();
  });

  it("requires a secret", () => {
    expect(() => seal({}, "")).toThrow("AUTH_SECRET");
  });
});

describe("user API key authorisation", () => {
  it("decrypts the payload Discourse sends back", () => {
    const { pending, publicKey } = createPendingAuthorisation("/apps/x");
    const payload = discourseEncrypt(publicKey, {
      key: "user-key",
      nonce: pending.nonce,
      push: false,
      api: 4,
    });
    expect(decryptAuthorisationPayload(payload, pending)).toBe("user-key");
  });

  it("rejects a payload with another nonce", () => {
    const { pending, publicKey } = createPendingAuthorisation("/apps/x");
    const payload = discourseEncrypt(publicKey, { key: "user-key", nonce: "other" });
    expect(() => decryptAuthorisationPayload(payload, pending)).toThrow("Nonce mismatch");
  });

  it("rejects a payload encrypted for another key pair", () => {
    const { pending } = createPendingAuthorisation("/apps/x");
    const other = createPendingAuthorisation("/apps/x");
    const payload = discourseEncrypt(other.publicKey, { key: "k", nonce: pending.nonce });
    expect(() => decryptAuthorisationPayload(payload, pending)).toThrow();
  });

  it("reuses an existing client ID", () => {
    expect(createPendingAuthorisation("/", "client-1").pending.clientId).toBe("client-1");
  });

  it("builds the forum authorisation URL", () => {
    const { pending, publicKey } = createPendingAuthorisation("/apps/x");
    const url = new URL(
      buildAuthorisationUrl({
        forumOrigin: "https://forum.example.org",
        callbackUrl: "https://catalogue.example.org/api/forum/callback",
        pending,
        publicKey,
      }),
    );
    expect(url.origin + url.pathname).toBe("https://forum.example.org/user-api-key/new");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      application_name: "APEx Algorithm Catalogue",
      client_id: pending.clientId,
      scopes: "read,write,session_info",
      public_key: publicKey,
      nonce: pending.nonce,
      auth_redirect: "https://catalogue.example.org/api/forum/callback",
    });
  });
});
