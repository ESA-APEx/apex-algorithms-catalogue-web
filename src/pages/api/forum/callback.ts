import type { APIRoute } from "astro";
import { getForumConfig, withBase } from "@/lib/forum/config";
import { getForumUser } from "@/lib/forum/discussion";
import { discussionDisabled, isDiscussionEnabled } from "@/lib/forum/http";
import {
  KEY_COOKIE,
  KEY_MAX_AGE_SECONDS,
  PENDING_COOKIE,
  PENDING_MAX_AGE_SECONDS,
  cookieOptions,
  decryptAuthorisationPayload,
  seal,
  unseal,
  type ForumCredentials,
  type PendingAuthorisation,
} from "@/lib/forum/user-api-key";

/** Discourse redirects here with the encrypted user API key after the visitor authorised the catalogue. */
export const GET: APIRoute = async ({ request, cookies, url, redirect }) => {
  if (!isDiscussionEnabled(request.url)) {
    return discussionDisabled();
  }
  const pending = unseal<PendingAuthorisation>(cookies.get(PENDING_COOKIE)?.value);
  cookies.delete(PENDING_COOKIE, { path: withBase("/api/forum") });

  const payload = url.searchParams.get("payload");
  if (
    !pending ||
    !payload ||
    Date.now() - pending.createdAt > PENDING_MAX_AGE_SECONDS * 1000
  ) {
    return new Response("The forum authorisation expired or is invalid. Please try again.", {
      status: 400,
    });
  }

  try {
    const config = getForumConfig();
    const key = decryptAuthorisationPayload(payload, pending);
    const user = await getForumUser(config, key, pending.clientId);
    if (!user) {
      throw new Error("The forum did not accept the new user API key");
    }
    const credentials: ForumCredentials = {
      key,
      clientId: pending.clientId,
      username: user.username,
    };
    cookies.set(KEY_COOKIE, seal(credentials), cookieOptions(request, KEY_MAX_AGE_SECONDS));
  } catch (error) {
    console.error("Forum authorisation failed:", error);
    return new Response("Connecting your forum account failed. Please try again.", {
      status: 400,
    });
  }

  return redirect(pending.returnTo, 302);
};
