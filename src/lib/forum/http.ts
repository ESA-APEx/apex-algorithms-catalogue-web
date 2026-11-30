import type { AstroCookies } from "astro";
import { KEY_COOKIE, unseal, type ForumCredentials } from "./user-api-key";

export const json = (body: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "private, no-store",
      ...headers,
    },
  });

/**
 * Rejects cross-site state-changing requests. The credentials cookie is already
 * SameSite=Lax; this additionally checks the Origin header against the host the
 * request was sent to (which may be forwarded by the reverse proxy).
 */
export const isSameOriginRequest = (request: Request): boolean => {
  const origin = request.headers.get("origin");
  if (!origin) {
    return false;
  }
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0].trim() ||
    request.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
};

export const getCredentials = (cookies: AstroCookies) =>
  unseal<ForumCredentials>(cookies.get(KEY_COOKIE)?.value);

export const getSiteOrigin = (request: Request) =>
  import.meta.env.SITE ? new URL(import.meta.env.SITE).origin : new URL(request.url).origin;
