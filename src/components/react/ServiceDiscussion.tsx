import { useCallback, useEffect, useState, type FormEvent } from "react";
import { formatDistanceToNow } from "date-fns";
import { MessageSquare, SquareArrowOutUpRight } from "lucide-react";
import { Spinner } from "./Spinner";
import { toast } from "@/lib/toast";
import { withBase } from "@/lib/forum/config";
import type { DiscussionTopic } from "@/lib/forum/discussion";

const MIN_MESSAGE_LENGTH = 20;

interface DiscussionResponse {
  forumUrl: string;
  canStart: boolean;
  viewer: { connected: boolean; username: string | null };
  topic: DiscussionTopic | null;
}

interface ServiceDiscussionProps {
  serviceId: string;
  serviceTitle: string;
}

const discussionUrl = (serviceId: string) =>
  withBase(`/api/services/${encodeURIComponent(serviceId)}/discussion.json`);

export const ServiceDiscussion = ({ serviceId, serviceTitle }: ServiceDiscussionProps) => {
  const [data, setData] = useState<DiscussionResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("");
  const [posting, setPosting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const load = useCallback(async () => {
    try {
      const response = await fetch(discussionUrl(serviceId));
      if (!response.ok) {
        throw new Error(`Status ${response.status}`);
      }
      setData(await response.json());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [serviceId]);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPosting(true);
    setErrors([]);
    try {
      const response = await fetch(discussionUrl(serviceId), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ raw: message }),
      });
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) {
        setData((current) =>
          current && { ...current, viewer: { connected: false, username: null } },
        );
        setErrors(["Your forum connection expired. Please connect your account again."]);
        return;
      }
      if (!response.ok) {
        setErrors(
          body.errors?.length
            ? body.errors
            : ["The forum could not be reached. Please try again later."],
        );
        return;
      }
      setData((current) => current && { ...current, topic: body.topic });
      setMessage("");
      toast.success("Your message was posted to the APEx User Forum.");
    } finally {
      setPosting(false);
    }
  };

  const disconnect = async () => {
    await fetch(withBase("/api/forum/disconnect"), { method: "POST" });
    setData((current) =>
      current && { ...current, viewer: { connected: false, username: null } },
    );
  };

  const connectUrl = () =>
    withBase(
      `/api/forum/connect?return_to=${encodeURIComponent(
        `${window.location.pathname}#discussion`,
      )}`,
    );

  const topic = data?.topic;
  const forumUrl = topic?.url ?? data?.forumUrl;
  const closed = topic && (topic.closed || topic.archived);
  const newTopicUrl =
    data &&
    `${data.forumUrl}/new-topic?${new URLSearchParams({
      title: `${serviceTitle} - APEx Service Feedback`,
      body: `${window.location.href}\n\n`,
    })}`;

  return (
    <section className="text-white mb-10" data-testid="service-discussion">
      <h2 className="text-xl md:text-2xl mb-2 relative inline-flex" id="discussion">
        Discussion
      </h2>
      <p className="text-brand-gray-50 mb-6">
        Questions, feedback or ideas about this service? Discuss them with the
        community and the service provider on the APEx User Forum.
      </p>

      {!data && !failed && <Spinner />}

      {failed && (
        <p className="text-brand-gray-50">
          The discussion could not be loaded right now.{" "}
          <a className="underline hover:text-white" href={data?.forumUrl ?? "https://forum.apex.esa.int"} target="_blank" rel="noopener noreferrer">
            Visit the APEx User Forum
          </a>
          .
        </p>
      )}

      {data && (
        <>
          <div className="flex items-center justify-between gap-4 mb-4 text-sm text-brand-gray-50">
            <span className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4" />
              {topic && topic.messageCount > 0
                ? `${topic.messageCount} message${topic.messageCount === 1 ? "" : "s"}`
                : "No messages yet"}
            </span>
            {forumUrl && (
              <a
                className="flex items-center gap-1 hover:text-white"
                href={forumUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                View on APEx User Forum
                <SquareArrowOutUpRight className="w-3 h-3" />
              </a>
            )}
          </div>

          {topic && topic.earlierMessageCount > 0 && (
            <a
              className="block text-sm text-brand-teal-50 hover:underline mb-4"
              href={topic.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {topic.earlierMessageCount} earlier message
              {topic.earlierMessageCount === 1 ? "" : "s"} on the forum
            </a>
          )}

          {topic && topic.posts.length > 0 && (
            <ol className="flex flex-col gap-4 mb-6">
              {topic.posts.map((post) => (
                <li
                  key={post.id}
                  className="flex gap-3 border border-brand-teal-70 rounded-lg p-4"
                >
                  <img
                    src={post.avatarUrl}
                    alt=""
                    width={40}
                    height={40}
                    className="w-10 h-10 rounded-full shrink-0"
                    loading="lazy"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 text-sm mb-1">
                      <span className="text-white font-medium">
                        {post.name || post.username}
                      </span>
                      <span className="text-brand-gray-50">@{post.username}</span>
                      <a
                        className="text-brand-gray-50 hover:text-white ml-auto"
                        href={post.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={new Date(post.createdAt).toLocaleString()}
                      >
                        {formatDistanceToNow(new Date(post.createdAt), { addSuffix: true })}
                      </a>
                    </div>
                    <div
                      className="prose prose-sm prose-invert max-w-full break-words prose-img:inline prose-img:my-0"
                      dangerouslySetInnerHTML={{ __html: post.html }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}

          {closed ? (
            <p className="text-brand-gray-50">This discussion is closed.</p>
          ) : !topic && !data.canStart ? (
            <a
              className="btn btn-secondary inline-flex items-center gap-2"
              href={newTopicUrl || data.forumUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              Start a discussion on the forum
              <SquareArrowOutUpRight className="w-4 h-4" />
            </a>
          ) : data.viewer.connected ? (
            <form onSubmit={submit} className="flex flex-col gap-3">
              <label htmlFor="discussion-message" className="sr-only">
                Your message
              </label>
              <textarea
                id="discussion-message"
                className="w-full min-h-28 rounded-md border border-brand-teal-70 bg-brand-teal-80 p-3 text-sm text-white placeholder:text-brand-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-teal-50"
                placeholder={
                  topic && topic.messageCount > 0
                    ? "Write a reply…"
                    : "Start the discussion: ask a question or share feedback…"
                }
                value={message}
                onChange={(event) => setMessage(event.target.value)}
                disabled={posting}
              />
              {errors.length > 0 && (
                <ul className="text-sm text-red-400" role="alert">
                  {errors.map((error) => (
                    <li key={error}>{error}</li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-brand-gray-50">
                <span>
                  Posting as <span className="text-white">@{data.viewer.username}</span> ·{" "}
                  <button type="button" className="underline hover:text-white" onClick={disconnect}>
                    Disconnect
                  </button>
                </span>
                <button
                  type="submit"
                  className="btn btn-secondary"
                  disabled={posting || message.trim().length < MIN_MESSAGE_LENGTH}
                  title={`At least ${MIN_MESSAGE_LENGTH} characters`}
                >
                  {posting ? "Posting…" : "Post to forum"}
                </button>
              </div>
            </form>
          ) : (
            <div className="flex flex-col gap-2 items-start">
              {errors.length > 0 && (
                <p className="text-sm text-red-400" role="alert">{errors[0]}</p>
              )}
              <a className="btn btn-secondary" href={connectUrl()}>
                {topic && topic.messageCount > 0 ? "Join the discussion" : "Start the discussion"}
              </a>
              <p className="text-sm text-brand-gray-50">
                You sign in with your APEx account and, the first time, allow the
                catalogue to post on the forum on your behalf.
              </p>
            </div>
          )}
        </>
      )}
    </section>
  );
};
