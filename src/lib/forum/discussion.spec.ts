import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearDiscussionCache,
  getDiscussion,
  postMessage,
  sanitizeCooked,
} from "./discussion";
import type { ForumConfig } from "./config";

const ORIGIN = "https://forum.example.org";
const config: ForumConfig = {
  origin: ORIGIN,
  bot: { apiKey: "bot-key", apiUsername: "apex-catalogue", categoryId: 5 },
};
const service = { id: "my_service", title: "My Service", description: "Does things." };

const post = (id: number, postNumber: number, username = "jane") => ({
  id,
  post_number: postNumber,
  username,
  name: username === "jane" ? "Jane" : "",
  avatar_template: "/user_avatar/forum/{size}/1.png",
  created_at: "2026-11-01T10:00:00Z",
  cooked: `<p>Message ${id}</p>`,
});

const topic = (posts: any[], stream = posts.map((p) => p.id), extra = {}) => ({
  id: 42,
  slug: "my-service-apex-service-feedback",
  title: "My Service - APEx Service Feedback",
  closed: false,
  archived: false,
  post_stream: { posts, stream },
  ...extra,
});

const respond = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

type Route = (url: URL, init: RequestInit) => Promise<Response> | undefined;

const mockForum = (...routes: Route[]) =>
  vi.fn((input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    for (const route of routes) {
      const response = route(url, init);
      if (response) return response;
    }
    throw new Error(`Unexpected request ${init.method || "GET"} ${url.pathname}`);
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;

const getTopic = (body: unknown, status = 200): Route => (url, init) =>
  !init.method && url.pathname === "/t/external_id/catalogue-my_service.json"
    ? respond(body, status)
    : undefined;

beforeEach(() => clearDiscussionCache());

describe("sanitizeCooked", () => {
  it("removes scripts and makes forum links absolute", () => {
    const html = sanitizeCooked(
      '<p onclick="x()">Hi <a href="/u/jane">@jane</a> <img src="/images/emoji/smile.png" alt=":smile:"><script>alert(1)</script></p>',
      ORIGIN,
    );
    expect(html).not.toContain("script");
    expect(html).not.toContain("onclick");
    expect(html).toContain(`href="${ORIGIN}/u/jane"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain(`src="${ORIGIN}/images/emoji/smile.png"`);
  });

  it("drops javascript: links", () => {
    expect(sanitizeCooked('<a href="javascript:alert(1)">x</a>', ORIGIN)).not.toContain("javascript");
  });
});

describe("getDiscussion", () => {
  it("returns null when no discussion was started", async () => {
    const fetcher = mockForum(getTopic({}, 404));
    await expect(getDiscussion("my_service", config, fetcher)).resolves.toBeNull();
  });

  it("hides the bot's opening post and maps the messages", async () => {
    const fetcher = mockForum(getTopic(topic([post(1, 1, "apex-catalogue"), post(2, 2)])));
    const discussion = await getDiscussion("my_service", config, fetcher);

    expect(discussion).toMatchObject({
      id: 42,
      url: `${ORIGIN}/t/my-service-apex-service-feedback/42`,
      messageCount: 1,
      earlierMessageCount: 0,
      posts: [
        {
          id: 2,
          username: "jane",
          name: "Jane",
          avatarUrl: `${ORIGIN}/user_avatar/forum/48/1.png`,
          html: "<p>Message 2</p>",
          url: `${ORIGIN}/t/my-service-apex-service-feedback/42/2`,
        },
      ],
    });
  });

  it("keeps the opening post when a person wrote it", async () => {
    const fetcher = mockForum(getTopic(topic([post(1, 1), post(2, 2)])));
    const discussion = await getDiscussion("my_service", config, fetcher);
    expect(discussion?.messageCount).toBe(2);
    expect(discussion?.posts.map((p) => p.id)).toEqual([1, 2]);
  });

  it("loads the latest messages that are not in the first page", async () => {
    const stream = Array.from({ length: 40 }, (_, i) => i + 1);
    const firstPage = stream.slice(0, 20).map((id) => post(id, id, id === 1 ? "apex-catalogue" : "jane"));
    const fetcher = mockForum(getTopic(topic(firstPage, stream)), (url) =>
      url.pathname === "/t/42/posts.json"
        ? respond({
            post_stream: {
              posts: url.searchParams.getAll("post_ids[]").map((id) => post(Number(id), Number(id))),
            },
          })
        : undefined,
    );

    const discussion = await getDiscussion("my_service", config, fetcher);
    expect(discussion?.messageCount).toBe(39);
    expect(discussion?.earlierMessageCount).toBe(9);
    expect(discussion?.posts.map((p) => p.id)).toEqual(stream.slice(10));
  });

  it("bypasses the forum's anonymous cache", async () => {
    const fetcher = mockForum(getTopic({}, 404));
    await getDiscussion("my_service", config, fetcher);
    expect(fetcher.mock.calls[0][1].headers).toMatchObject({ Cookie: "_bypass_cache=true" });
  });

  it("caches results", async () => {
    const fetcher = mockForum(getTopic({}, 404));
    await getDiscussion("my_service", config, fetcher);
    await getDiscussion("my_service", config, fetcher);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("throws when the forum is unavailable", async () => {
    const fetcher = mockForum(getTopic({}, 500));
    await expect(getDiscussion("my_service", config, fetcher)).rejects.toThrow("failed (500)");
  });
});

describe("postMessage", () => {
  const args = {
    service,
    raw: "A question about this service",
    key: "user-key",
    clientId: "client-1",
    config,
    catalogueUrl: "https://catalogue.example.org/apps/my_service",
  };

  it("creates the topic with the bot on the first message, then replies as the user", async () => {
    let created = false;
    const fetcher = mockForum(
      (url, init) =>
        !init.method && url.pathname === "/t/external_id/catalogue-my_service.json"
          ? created
            ? respond(topic([post(1, 1, "apex-catalogue"), post(2, 2)]))
            : respond({}, 404)
          : undefined,
      (url, init) => {
        if (init.method !== "POST" || url.pathname !== "/posts.json") return undefined;
        const body = JSON.parse(String(init.body));
        if (!body.topic_id) {
          created = true;
          return respond({ id: 1, topic_id: 42 });
        }
        return respond({ id: 2, topic_id: 42 });
      },
    );

    const discussion = await postMessage({ ...args, fetcher });

    const posts = fetcher.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(posts).toHaveLength(2);
    const [, botInit] = posts[0];
    expect(botInit.headers).toMatchObject({ "Api-Key": "bot-key", "Api-Username": "apex-catalogue" });
    expect(JSON.parse(botInit.body)).toEqual({
      title: "My Service - APEx Service Feedback",
      raw: "Does things.\n\n[Open My Service in the APEx Algorithm Catalogue](https://catalogue.example.org/apps/my_service)",
      category: 5,
      external_id: "catalogue-my_service",
    });
    const [, userInit] = posts[1];
    expect(userInit.headers).toMatchObject({ "User-Api-Key": "user-key", "User-Api-Client-Id": "client-1" });
    expect(userInit.headers).not.toHaveProperty("Api-Key");
    expect(JSON.parse(userInit.body)).toEqual({ topic_id: 42, raw: args.raw });
    expect(discussion?.messageCount).toBe(1);
  });

  it("replies to an existing topic without the bot", async () => {
    const fetcher = mockForum(getTopic(topic([post(1, 1, "apex-catalogue")])), (url, init) =>
      init.method === "POST" && url.pathname === "/posts.json" ? respond({ id: 2 }) : undefined,
    );

    await postMessage({ ...args, fetcher });

    const posts = fetcher.mock.calls.filter(([, init]) => init?.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0][1].headers).toMatchObject({ "User-Api-Key": "user-key" });
  });

  it("shows the new message even when the forum returns an outdated thread", async () => {
    // The re-read after posting still returns the thread without the new reply.
    const fetcher = mockForum(getTopic(topic([post(1, 1, "apex-catalogue"), post(2, 2)])), (url, init) =>
      init.method === "POST" && url.pathname === "/posts.json"
        ? respond({ ...post(3, 3), cooked: "<p>My <code>markdown</code> reply</p>" })
        : undefined,
    );

    const discussion = await postMessage({ ...args, fetcher });

    expect(discussion?.messageCount).toBe(2);
    expect(discussion?.posts.map((p) => p.id)).toEqual([2, 3]);
    expect(discussion?.posts[1].html).toBe("<p>My <code>markdown</code> reply</p>");
    // The merged copy is not cached: the next read asks the forum again.
    await getDiscussion("my_service", config, fetcher);
    expect(fetcher.mock.calls.filter(([, init]) => !init?.method)).toHaveLength(3);
  });

  it("uses a topic created concurrently by another instance", async () => {
    let lookups = 0;
    const fetcher = mockForum(
      (url, init) =>
        !init.method && url.pathname === "/t/external_id/catalogue-my_service.json"
          ? ++lookups === 1
            ? respond({}, 404)
            : respond(topic([post(1, 1, "apex-catalogue")]))
          : undefined,
      (_url, init) => {
        if (init.method !== "POST") return undefined;
        const body = JSON.parse(String(init.body));
        return body.topic_id
          ? respond({ id: 3 })
          : respond({ errors: ["External ID has already been taken"] }, 422);
      },
    );

    await postMessage({ ...args, fetcher });
    const userPost = fetcher.mock.calls.find(
      ([, init]) => init?.method === "POST" && JSON.parse(init.body).topic_id,
    );
    expect(JSON.parse(userPost![1].body).topic_id).toBe(42);
  });

  it("reports a service whose external_id belongs to a deleted topic", async () => {
    // Deleted topics are hidden from lookups but keep their external_id.
    const fetcher = mockForum(getTopic({}, 404), (url, init) =>
      init.method === "POST" && url.pathname === "/posts.json"
        ? respond({ errors: ["External has already been taken"] }, 422)
        : undefined,
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(postMessage({ ...args, fetcher })).rejects.toMatchObject({
      status: 409,
      code: "topic_reserved",
    });
    expect(error).toHaveBeenCalledWith(expect.stringContaining("belongs to a deleted topic"));
    // The visitor's message is not posted when the topic could not be created.
    expect(fetcher.mock.calls.filter(([, init]) => init?.method === "POST")).toHaveLength(1);
    error.mockRestore();
  });

  it("reports other topic creation failures", async () => {
    const fetcher = mockForum(getTopic({}, 404), (url, init) =>
      init.method === "POST" && url.pathname === "/posts.json"
        ? respond({ errors: ["You are not permitted to create a topic in this category"] }, 403)
        : undefined,
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    await expect(postMessage({ ...args, fetcher })).rejects.toMatchObject({
      status: 502,
      code: "topic_creation_failed",
    });
    error.mockRestore();
  });

  it("does not create topics without bot credentials", async () => {
    const fetcher = mockForum(getTopic({}, 404));
    await expect(
      postMessage({ ...args, config: { origin: ORIGIN }, fetcher }),
    ).rejects.toMatchObject({ status: 503 });
  });
});
