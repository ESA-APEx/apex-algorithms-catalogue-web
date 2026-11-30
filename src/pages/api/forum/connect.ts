import type { APIRoute } from "astro";
import { getForumConfig, getSafeReturnPath, withBase } from "@/lib/forum/config";
import {
  discussionDisabled,
  getCredentials,
  getSiteOrigin,
  isDiscussionEnabled,
} from "@/lib/forum/http";
import {
  PENDING_COOKIE,
  PENDING_MAX_AGE_SECONDS,
  buildAuthorisationUrl,
  cookieOptions,
  createPendingAuthorisation,
  seal,
} from "@/lib/forum/user-api-key";

/**
 * Starts the Discourse User API Key flow: the visitor is sent to the forum
 * (which signs them in through the shared Keycloak realm) to authorise the
 * catalogue to post on their behalf.
 */
export const GET: APIRoute = ({ request, cookies, url, redirect }) => {
  if (!isDiscussionEnabled(request.url)) {
    return discussionDisabled();
  }
  const config = getForumConfig();
  const returnTo = getSafeReturnPath(url.searchParams.get("return_to"));
  // Reusing the client ID makes Discourse replace the visitor's previous key.
  const { pending, publicKey } = createPendingAuthorisation(
    returnTo,
    getCredentials(cookies)?.clientId,
  );

  cookies.set(
    PENDING_COOKIE,
    seal(pending),
    cookieOptions(request, PENDING_MAX_AGE_SECONDS, withBase("/api/forum")),
  );

  return redirect(
    buildAuthorisationUrl({
      forumOrigin: config.origin,
      callbackUrl: new URL(withBase("/api/forum/callback"), getSiteOrigin(request)).href,
      pending,
      publicKey,
    }),
    302,
  );
};
