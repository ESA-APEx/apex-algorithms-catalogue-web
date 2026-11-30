import type { APIRoute } from "astro";
import serviceIndex from "@/service-index.json";
import { getForumConfig, withBase } from "@/lib/forum/config";
import {
  ForumError,
  MAX_MESSAGE_LENGTH,
  MIN_MESSAGE_LENGTH,
  getDiscussion,
  getForumUser,
  postMessage,
  type ServiceInfo,
} from "@/lib/forum/discussion";
import {
  getCredentials,
  getSiteOrigin,
  isSameOriginRequest,
  json,
} from "@/lib/forum/http";
import { KEY_COOKIE } from "@/lib/forum/user-api-key";

const services = serviceIndex as Record<string, Omit<ServiceInfo, "id">>;

const getService = (id: string | undefined): ServiceInfo | undefined =>
  id && Object.hasOwn(services, id) ? { id, ...services[id] } : undefined;

/**
 * @openapi
 * /api/services/{id}/discussion.json:
 *   get:
 *     summary: Retrieve the APEx User Forum discussion for a service
 *     description: Returns the latest messages of the service's forum topic, or `topic: null` when no discussion was started yet, and whether the visitor connected their forum account.
 *   post:
 *     summary: Post a message to the service's discussion as the visitor
 *     description: Requires a connected forum account. Creates the forum topic when this is the first message.
 */
export const GET: APIRoute = async ({ params, cookies }) => {
  const service = getService(params.id);
  if (!service) {
    return json({ error: "not_found" }, 404);
  }

  const config = getForumConfig();
  const credentials = getCredentials(cookies);
  const viewer = {
    connected: Boolean(credentials),
    username: credentials?.username ?? null,
  };

  try {
    const topic = await getDiscussion(service.id, config);
    return json({
      forumUrl: config.origin,
      canStart: Boolean(config.bot),
      viewer,
      topic,
    });
  } catch (error) {
    console.error(`Loading forum discussion for ${service.id} failed:`, error);
    return json({ error: "forum_unavailable", forumUrl: config.origin, viewer }, 502);
  }
};

export const POST: APIRoute = async ({ params, request, cookies }) => {
  if (
    !isSameOriginRequest(request) ||
    !request.headers.get("content-type")?.startsWith("application/json")
  ) {
    return json({ error: "forbidden" }, 403);
  }

  const service = getService(params.id);
  if (!service) {
    return json({ error: "not_found" }, 404);
  }

  const credentials = getCredentials(cookies);
  if (!credentials) {
    return json({ error: "not_connected" }, 401);
  }

  const body = await request.json().catch(() => ({}));
  const raw = typeof body.raw === "string" ? body.raw.trim() : "";
  if (raw.length < MIN_MESSAGE_LENGTH || raw.length > MAX_MESSAGE_LENGTH) {
    return json(
      {
        error: "invalid_message",
        errors: [
          `Messages must be between ${MIN_MESSAGE_LENGTH} and ${MAX_MESSAGE_LENGTH} characters.`,
        ],
      },
      422,
    );
  }

  const config = getForumConfig();
  const disconnect = () => {
    cookies.delete(KEY_COOKIE, { path: "/" });
    return json({ error: "not_connected" }, 401);
  };

  try {
    // Check the key before the bot creates a topic on the visitor's behalf.
    if (!(await getForumUser(config, credentials.key, credentials.clientId))) {
      return disconnect();
    }
    const topic = await postMessage({
      service,
      raw,
      key: credentials.key,
      clientId: credentials.clientId,
      config,
      catalogueUrl: new URL(
        withBase(`/apps/${encodeURIComponent(service.id)}`),
        getSiteOrigin(request),
      ).href,
    });
    return json({ topic }, 201);
  } catch (error) {
    if (error instanceof ForumError) {
      if (error.status === 403) {
        // The key was revoked on the forum, or the topic is closed for this user.
        return json(
          { error: "forbidden", errors: error.errors.length ? error.errors : ["The forum did not allow this message."] },
          403,
        );
      }
      if (error.status === 422 || error.status === 429) {
        return json({ error: "rejected", errors: error.errors }, error.status);
      }
      if (error.status === 503) {
        return json({ error: "not_configured" }, 503);
      }
    }
    console.error(`Posting to the forum discussion for ${service.id} failed:`, error);
    return json({ error: "forum_unavailable" }, 502);
  }
};
