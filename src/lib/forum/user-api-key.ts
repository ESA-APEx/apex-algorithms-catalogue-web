import crypto from "node:crypto";

/**
 * Helpers for Discourse's User API Key flow
 * (https://meta.discourse.org/t/user-api-keys-specification/48536).
 *
 * The visitor authorises the catalogue on the forum, Discourse redirects back with
 * an RSA-encrypted payload containing a key that is limited to that one user. The
 * catalogue keeps the key in an encrypted, HTTP-only cookie: nothing is stored
 * server side and the key never reaches browser JavaScript.
 */

export const USER_API_SCOPES = ["read", "write", "session_info"];
export const APPLICATION_NAME = "APEx Algorithm Catalogue";

export const PENDING_COOKIE = "apex_forum_pending";
export const KEY_COOKIE = "apex_forum_key";
export const PENDING_MAX_AGE_SECONDS = 10 * 60;
// Discourse revokes user API keys that are unused for 180 days by default.
export const KEY_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

export interface PendingAuthorisation {
  nonce: string;
  clientId: string;
  privateKey: string;
  returnTo: string;
  createdAt: number;
}

export interface ForumCredentials {
  key: string;
  clientId: string;
  username: string;
}

const getCookieKey = (secret: string | undefined) => {
  if (!secret) {
    throw new Error("AUTH_SECRET is required to store forum credentials");
  }
  return Buffer.from(
    crypto.hkdfSync("sha256", secret, "", "apex-forum-user-api-key", 32),
  );
};

/** Encrypts and authenticates a value for storage in a cookie (AES-256-GCM). */
export const seal = (value: unknown, secret = process.env.AUTH_SECRET): string => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getCookieKey(secret), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(value), "utf-8"),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
};

/** Reverses {@link seal}; returns undefined for missing, tampered or foreign values. */
export const unseal = <T>(
  value: string | undefined,
  secret = process.env.AUTH_SECRET,
): T | undefined => {
  if (!value) {
    return undefined;
  }
  try {
    const data = Buffer.from(value, "base64url");
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getCookieKey(secret),
      data.subarray(0, 12),
    );
    decipher.setAuthTag(data.subarray(12, 28));
    const plaintext = Buffer.concat([
      decipher.update(data.subarray(28)),
      decipher.final(),
    ]);
    return JSON.parse(plaintext.toString("utf-8")) as T;
  } catch {
    return undefined;
  }
};

export const createPendingAuthorisation = (
  returnTo: string,
  clientId: string = crypto.randomUUID(),
): { pending: PendingAuthorisation; publicKey: string } => {
  // A fresh key pair per authorisation means no long-lived private key to manage.
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  return {
    publicKey,
    pending: {
      nonce: crypto.randomBytes(16).toString("hex"),
      clientId,
      privateKey,
      returnTo,
      createdAt: Date.now(),
    },
  };
};

export const buildAuthorisationUrl = ({
  forumOrigin,
  callbackUrl,
  pending,
  publicKey,
}: {
  forumOrigin: string;
  callbackUrl: string;
  pending: PendingAuthorisation;
  publicKey: string;
}): string => {
  const url = new URL("/user-api-key/new", forumOrigin);
  url.search = new URLSearchParams({
    application_name: APPLICATION_NAME,
    client_id: pending.clientId,
    scopes: USER_API_SCOPES.join(","),
    public_key: publicKey,
    nonce: pending.nonce,
    auth_redirect: callbackUrl,
  }).toString();
  return url.href;
};

/**
 * Discourse encrypts the payload with RSA PKCS#1 v1.5 padding. Node 20 refuses
 * to decrypt that padding (CVE-2023-46809), so decrypt without padding and strip
 * it here. The key pair is single use and bound to the visitor's own cookie, so
 * this endpoint cannot be used as a padding oracle against anyone else.
 */
const decryptPkcs1v15 = (privateKey: string, ciphertext: Buffer): Buffer => {
  const block = crypto.privateDecrypt(
    { key: privateKey, padding: crypto.constants.RSA_NO_PADDING },
    ciphertext,
  );
  if (block[0] !== 0x00 || block[1] !== 0x02) {
    throw new Error("Invalid payload padding");
  }
  const separator = block.indexOf(0x00, 2);
  // PKCS#1 v1.5 requires at least 8 bytes of non-zero padding.
  if (separator < 10) {
    throw new Error("Invalid payload padding");
  }
  return block.subarray(separator + 1);
};

export const decryptAuthorisationPayload = (
  payload: string,
  pending: PendingAuthorisation,
): string => {
  const plaintext = decryptPkcs1v15(
    pending.privateKey,
    Buffer.from(payload.replace(/\s/g, ""), "base64"),
  );
  const data = JSON.parse(plaintext.toString("utf-8"));
  const expected = Buffer.from(pending.nonce);
  const received = Buffer.from(String(data.nonce ?? ""));
  if (
    expected.length !== received.length ||
    !crypto.timingSafeEqual(expected, received)
  ) {
    throw new Error("Nonce mismatch");
  }
  if (typeof data.key !== "string" || data.key.length === 0) {
    throw new Error("Payload does not contain a key");
  }
  return data.key;
};

export const cookieOptions = (request: Request, maxAge: number, path = "/") => ({
  httpOnly: true,
  // Lax, because the callback is a top-level navigation coming from the forum.
  sameSite: "lax" as const,
  // The app runs behind a TLS-terminating proxy, so also look at the public site URL.
  secure:
    new URL(request.url).protocol === "https:" ||
    request.headers.get("x-forwarded-proto") === "https" ||
    String(import.meta.env.SITE || "").startsWith("https:"),
  path,
  maxAge,
});
