const DEFAULT_FORUM_URL = "https://forum.apex.esa.int";

export interface ForumConfig {
  /** Origin of the Discourse forum, e.g. https://forum.apex.esa.int */
  origin: string;
  /** Bot credentials used only to create a topic (with external_id) on the first message. */
  bot?: {
    apiKey: string;
    apiUsername: string;
    categoryId: number;
  };
}

export const getForumOrigin = (forumUrl?: string): string => {
  const url = new URL(forumUrl || DEFAULT_FORUM_URL);
  if (url.protocol !== "https:") {
    throw new Error("FORUM_URL must use HTTPS");
  }
  return url.origin;
};

export const getForumConfig = (env = process.env): ForumConfig => {
  const origin = getForumOrigin(env.FORUM_URL);
  const apiKey = env.DISCOURSE_API_KEY;
  const apiUsername = env.DISCOURSE_API_USERNAME;
  const categoryId = Number(env.DISCOURSE_CATEGORY_ID);

  if (!apiKey || !apiUsername || !Number.isInteger(categoryId) || categoryId <= 0) {
    return { origin };
  }
  return { origin, bot: { apiKey, apiUsername, categoryId } };
};

/** Prefixes `path` with the Astro base path (which may or may not end with a slash). */
export const withBase = (path: string, base = import.meta.env.BASE_URL || "/") =>
  `${base.replace(/\/$/, "")}/${path.replace(/^\//, "")}`;

/**
 * Only allow redirects back to a path on this site, never to another origin.
 */
export const getSafeReturnPath = (value: string | null | undefined): string => {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\u0000-\u001f]/.test(value)
  ) {
    return withBase("/");
  }
  return value;
};
