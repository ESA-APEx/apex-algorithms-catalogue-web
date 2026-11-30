import sanitizeHtml from "sanitize-html";
import { getDiscourseExternalId } from "../discourse-external-id.mjs";
import type { ForumConfig } from "./config";

export interface DiscussionPost {
  id: number;
  postNumber: number;
  username: string;
  name: string | null;
  avatarUrl: string;
  createdAt: string;
  html: string;
  url: string;
}

export interface DiscussionTopic {
  id: number;
  title: string;
  url: string;
  /** Number of messages written by people (the bot's opening post is not counted). */
  messageCount: number;
  closed: boolean;
  archived: boolean;
  /** Number of messages that exist on the forum but are not included in `posts`. */
  earlierMessageCount: number;
  posts: DiscussionPost[];
}

export interface ServiceInfo {
  id: string;
  title: string;
  description: string;
}

export class ForumError extends Error {
  constructor(
    message: string,
    public status: number,
    public errors: string[] = [],
    /** Set when the error happened while the bot created the service's topic. */
    public code?: "topic_reserved" | "topic_creation_failed",
  ) {
    super(message);
  }
}

const isExternalIdTaken = (error: unknown) =>
  error instanceof ForumError &&
  error.status === 422 &&
  error.errors.some((message) => /external.*(taken|exists)/i.test(message));

export const MIN_MESSAGE_LENGTH = 20; // Discourse's default min_post_length
export const MAX_MESSAGE_LENGTH = 32000; // Discourse's default max_post_length

const CACHE_TTL_MS = 60 * 1000;

/**
 * Discourse caches anonymous GET responses for a while, so a thread read right after
 * a post can miss it. The catalogue already caches reads itself (at most one request
 * per service per minute), so it skips Discourse's anonymous cache. The request stays
 * anonymous: this cookie only disables the cache.
 */
const BYPASS_ANON_CACHE = { Cookie: "_bypass_cache=true" };
const MAX_POSTS = 30;
const AVATAR_SIZE = 48;

// The suffix also keeps short service titles above Discourse's minimum title length.
export const getTopicTitle = (title: string) => `${title} - APEx Service Feedback`;

const absolute = (value: string, origin: string) => {
  try {
    return new URL(value.startsWith("//") ? `https:${value}` : value, origin).href;
  } catch {
    return "";
  }
};

/**
 * Discourse already sanitises cooked HTML for its own pages; we sanitise again
 * because it is rendered inside the catalogue, and make forum-relative links absolute.
 */
export const sanitizeCooked = (html: string, origin: string): string =>
  sanitizeHtml(html, {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(["img", "del", "ins", "details", "summary"]),
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "title", "width", "height", "loading"],
      code: ["class"],
      "*": ["lang"],
    },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: {
          ...attribs,
          href: absolute(attribs.href || "", origin),
          target: "_blank",
          rel: "noopener noreferrer nofollow",
        },
      }),
      img: (tagName, attribs) => ({
        tagName,
        attribs: { ...attribs, src: absolute(attribs.src || "", origin), loading: "lazy" },
      }),
    },
  });

const toPost = (post: any, topicUrl: string, origin: string): DiscussionPost => ({
  id: post.id,
  postNumber: post.post_number,
  username: post.username,
  name: post.name || null,
  avatarUrl: absolute(
    String(post.avatar_template || "").replace("{size}", String(AVATAR_SIZE)),
    origin,
  ),
  createdAt: post.created_at,
  html: sanitizeCooked(post.cooked || "", origin),
  url: `${topicUrl}/${post.post_number}`,
});

const forumFetch = async (
  config: ForumConfig,
  path: string,
  init: RequestInit & { allowNotFound?: boolean } = {},
  fetcher: typeof fetch = fetch,
) => {
  const { allowNotFound, ...requestInit } = init;
  const url = new URL(path, config.origin);
  const response = await fetcher(url, {
    ...requestInit,
    headers: {
      Accept: "application/json",
      ...(requestInit.body ? { "Content-Type": "application/json" } : {}),
      ...requestInit.headers,
    },
    signal: requestInit.signal ?? AbortSignal.timeout(10_000),
  });
  if (response.status === 404 && allowNotFound) {
    return null;
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ForumError(
      `Forum request ${requestInit.method || "GET"} ${url.pathname} failed (${response.status})`,
      response.status,
      Array.isArray(body.errors) ? body.errors : [],
    );
  }
  return response.json();
};

const cache = new Map<string, { expires: number; value: DiscussionTopic | null }>();

export const clearDiscussionCache = (serviceId?: string) =>
  serviceId ? cache.delete(serviceId) : cache.clear();

/**
 * Reads the forum topic for a service, using the forum's public API.
 * Returns null when nobody has started a discussion yet.
 */
export const getDiscussion = async (
  serviceId: string,
  config: ForumConfig,
  fetcher: typeof fetch = fetch,
): Promise<DiscussionTopic | null> => {
  const cached = cache.get(serviceId);
  if (cached && cached.expires > Date.now()) {
    return cached.value;
  }

  const externalId = getDiscourseExternalId(serviceId);
  const topic = await forumFetch(
    config,
    `/t/external_id/${encodeURIComponent(externalId)}.json`,
    { allowNotFound: true, headers: BYPASS_ANON_CACHE },
    fetcher,
  );

  let value: DiscussionTopic | null = null;
  if (topic) {
    const topicUrl = `${config.origin}/t/${encodeURIComponent(topic.slug)}/${topic.id}`;
    const loaded: any[] = topic.post_stream?.posts || [];
    const stream: number[] = topic.post_stream?.stream || loaded.map((p) => p.id);
    // The opening post written by the catalogue bot only repeats the service
    // description, so it is not shown inline.
    const firstPost = loaded.find((p) => p.post_number === 1);
    const hideFirst = Boolean(
      config.bot && firstPost && firstPost.username === config.bot.apiUsername,
    );
    const messageIds = hideFirst ? stream.filter((id) => id !== firstPost.id) : stream;
    const wantedIds = messageIds.slice(-MAX_POSTS);
    const loadedIds = new Set(loaded.map((p) => p.id));
    const missingIds = wantedIds.filter((id) => !loadedIds.has(id));

    let posts = loaded;
    if (missingIds.length > 0) {
      const query = missingIds.map((id) => `post_ids[]=${id}`).join("&");
      const extra = await forumFetch(
        config,
        `/t/${topic.id}/posts.json?${query}`,
        { headers: BYPASS_ANON_CACHE },
        fetcher,
      );
      posts = posts.concat(extra.post_stream?.posts || []);
    }

    const wanted = new Set(wantedIds);
    value = {
      id: topic.id,
      title: topic.title,
      url: topicUrl,
      messageCount: messageIds.length,
      closed: Boolean(topic.closed),
      archived: Boolean(topic.archived),
      earlierMessageCount: messageIds.length - wantedIds.length,
      posts: posts
        .filter((p) => wanted.has(p.id))
        .sort((a, b) => a.post_number - b.post_number)
        .map((p) => toPost(p, topicUrl, config.origin)),
    };
  }

  cache.set(serviceId, { expires: Date.now() + CACHE_TTL_MS, value });
  return value;
};

export const userApiHeaders = (key: string, clientId: string) => ({
  "User-Api-Key": key,
  "User-Api-Client-Id": clientId,
});

/** Returns the forum user a user API key belongs to, or null if the key is no longer valid. */
export const getForumUser = async (
  config: ForumConfig,
  key: string,
  clientId: string,
  fetcher: typeof fetch = fetch,
): Promise<{ username: string } | null> => {
  try {
    const session = await forumFetch(
      config,
      "/session/current.json",
      { headers: userApiHeaders(key, clientId) },
      fetcher,
    );
    const username = session?.current_user?.username;
    return typeof username === "string" ? { username } : null;
  } catch (error) {
    if (error instanceof ForumError && [403, 404].includes(error.status)) {
      return null;
    }
    throw error;
  }
};

export const revokeUserApiKey = (
  config: ForumConfig,
  key: string,
  clientId: string,
  fetcher: typeof fetch = fetch,
) =>
  forumFetch(
    config,
    "/user-api-key/revoke",
    { method: "POST", headers: userApiHeaders(key, clientId) },
    fetcher,
  );

const pendingTopics = new Map<string, Promise<number>>();

/**
 * Creates the forum topic for a service with the catalogue bot. Only the bot can
 * set `external_id` (Discourse ignores it for user API keys), which is what links
 * the topic to the service. Concurrent first messages share one creation.
 */
const ensureTopic = async (
  service: ServiceInfo,
  config: ForumConfig,
  catalogueUrl: string,
  fetcher: typeof fetch,
): Promise<number> => {
  const existing = await getDiscussion(service.id, config, fetcher);
  if (existing) {
    return existing.id;
  }
  if (!config.bot) {
    throw new ForumError("Starting discussions is not configured", 503);
  }

  const inFlight = pendingTopics.get(service.id);
  if (inFlight) {
    return inFlight;
  }

  const { bot } = config;
  const creation = (async () => {
    try {
      const post = await forumFetch(
        config,
        "/posts.json",
        {
          method: "POST",
          headers: { "Api-Key": bot.apiKey, "Api-Username": bot.apiUsername },
          body: JSON.stringify({
            title: getTopicTitle(service.title),
            raw: `${service.description}\n\n[Open ${service.title} in the APEx Algorithm Catalogue](${catalogueUrl})`,
            category: bot.categoryId,
            external_id: getDiscourseExternalId(service.id),
          }),
        },
        fetcher,
      );
      return post.topic_id as number;
    } catch (error) {
      // Another catalogue instance may have created it in the meantime.
      clearDiscussionCache(service.id);
      const topic = await getDiscussion(service.id, config, fetcher);
      if (topic) {
        return topic.id;
      }
      const details = error instanceof ForumError ? error.errors.join("; ") || error.message : String(error);
      if (isExternalIdTaken(error)) {
        // A deleted topic keeps its external_id: Discourse hides it from lookups but
        // still enforces uniqueness. It must be recovered or permanently deleted.
        console.error(
          `Forum topic for ${service.id} cannot be created: external_id "${getDiscourseExternalId(service.id)}" belongs to a deleted topic (${details})`,
        );
        throw new ForumError(details, 409, [], "topic_reserved");
      }
      console.error(`Creating the forum topic for ${service.id} failed: ${details}`);
      throw new ForumError(details, 502, [], "topic_creation_failed");
    } finally {
      pendingTopics.delete(service.id);
    }
  })();
  pendingTopics.set(service.id, creation);
  return creation;
};

/**
 * Posts a message as the visitor. Creates the service's topic first if this is
 * the first message, so topics only exist for services people discuss.
 */
export const postMessage = async ({
  service,
  raw,
  key,
  clientId,
  config,
  catalogueUrl,
  fetcher = fetch,
}: {
  service: ServiceInfo;
  raw: string;
  key: string;
  clientId: string;
  config: ForumConfig;
  catalogueUrl: string;
  fetcher?: typeof fetch;
}): Promise<DiscussionTopic | null> => {
  const topicId = await ensureTopic(service, config, catalogueUrl, fetcher);
  let created: any;
  try {
    created = await forumFetch(
      config,
      "/posts.json",
      {
        method: "POST",
        headers: userApiHeaders(key, clientId),
        body: JSON.stringify({ topic_id: topicId, raw }),
      },
      fetcher,
    );
  } finally {
    clearDiscussionCache(service.id);
  }

  const topic = await getDiscussion(service.id, config, fetcher);
  // Make sure the visitor sees their own message even if the forum's response
  // was not up to date yet; the post returned by Discourse has everything needed.
  if (topic && created?.id && !topic.posts.some((post) => post.id === created.id)) {
    const merged: DiscussionTopic = {
      ...topic,
      messageCount: topic.messageCount + 1,
      posts: [...topic.posts, toPost(created, topic.url, config.origin)].slice(-MAX_POSTS),
    };
    merged.earlierMessageCount = merged.messageCount - merged.posts.length;
    // Don't cache the merged copy: the next read fetches the forum's real state.
    clearDiscussionCache(service.id);
    return merged;
  }
  return topic;
};
