import type { APIRoute } from "astro";
import { getForumConfig } from "@/lib/forum/config";
import { revokeUserApiKey } from "@/lib/forum/discussion";
import { getCredentials, isSameOriginRequest, json } from "@/lib/forum/http";
import { KEY_COOKIE } from "@/lib/forum/user-api-key";

/** Revokes the visitor's forum key and forgets it. */
export const POST: APIRoute = async ({ request, cookies }) => {
  if (!isSameOriginRequest(request)) {
    return json({ error: "forbidden" }, 403);
  }

  const credentials = getCredentials(cookies);
  cookies.delete(KEY_COOKIE, { path: "/" });
  if (credentials) {
    await revokeUserApiKey(getForumConfig(), credentials.key, credentials.clientId).catch(
      (error) => console.error("Revoking forum user API key failed:", error),
    );
  }
  return json({ connected: false });
};
