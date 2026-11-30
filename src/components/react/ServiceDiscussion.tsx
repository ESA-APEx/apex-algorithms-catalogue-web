import { useCallback, useEffect, useState, type FormEvent } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  Lock,
  MessageSquare,
  MessageSquarePlus,
  Send,
  SquareArrowOutUpRight,
  TriangleAlert,
} from "lucide-react";
import { Spinner } from "./Spinner";
import { toast } from "@/lib/toast";
import { withBase } from "@/lib/forum/config";
import { isFeatureEnabled } from "@/lib/featureflag";
import type { DiscussionTopic } from "@/lib/forum/discussion";

const MIN_MESSAGE_LENGTH = 20;

interface DiscussionResponse {
  forumUrl: string;
  categoryId: number | null;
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

/**
 * The service page is prerendered by a production build that runs on every
 * environment, so the feature flag is checked in the browser.
 */
export const ServiceDiscussion = (props: ServiceDiscussionProps) =>
  isFeatureEnabled(window.location.href, "serviceDiscussion") ? (
    <ServiceDiscussionPanel {...props} />
  ) : null;

const ServiceDiscussionPanel = ({ serviceId, serviceTitle }: ServiceDiscussionProps) => {
  const [data, setData] = useState<DiscussionResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState("");
  const [posting, setPosting] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  // True when the message can't be posted from the catalogue but can on the forum itself.
  const [offerForum, setOfferForum] = useState(false);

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
    setOfferForum(false);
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
            : ["The APEx User Forum could not be reached. Your message was not posted; please try again later."],
        );
        setOfferForum(["topic_unavailable", "not_configured"].includes(body.error));
        return;
      }
      setData((current) => current && { ...current, topic: body.topic });
      setMessage("");
      toast.success("Your message was posted to the APEx User Forum.");
    } catch {
      setErrors(["Your message could not be sent. Check your connection and try again."]);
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
  const newTopicUrl = (text = "") =>
    data &&
    `${data.forumUrl}/new-topic?${new URLSearchParams({
      title: `${serviceTitle} - APEx Service Feedback`,
      body: `${window.location.origin}${window.location.pathname}\n\n${text}`,
      // Preselects the configured category in the forum's composer.
      ...(data.categoryId ? { category_id: String(data.categoryId) } : {}),
    })}`;

  const hasMessages = Boolean(topic && topic.messageCount > 0);
  const remaining = Math.max(MIN_MESSAGE_LENGTH - message.trim().length, 0);
  // The site-wide .btn:disabled style falls back to Bootstrap blue; keep the teal and dim it.
  const primaryButton =
    "btn btn-primary !inline-flex items-center justify-center gap-2 font-bold disabled:!bg-brand-teal-50 disabled:!opacity-40 disabled:cursor-not-allowed";
  const errorList = errors.length > 0 && (
    <div
      className="flex gap-3 rounded-lg border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-100"
      role="alert"
    >
      <TriangleAlert className="w-4 h-4 mt-0.5 shrink-0 text-red-300" />
      <div className="flex flex-col gap-2">
        {errors.map((error) => (
          <p key={error}>{error}</p>
        ))}
        {offerForum && data && (
          <a
            className="inline-flex items-center gap-1 self-start font-medium text-white underline hover:no-underline"
            href={newTopicUrl(message) || data.forumUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Start a topic on the forum with your message
            <SquareArrowOutUpRight className="w-3 h-3" />
          </a>
        )}
      </div>
    </div>
  );

  const composer = !data ? null : closed ? (
    <p className="flex items-center gap-2 text-sm text-brand-gray-50">
      <Lock className="w-4 h-4" />
      This discussion is closed.
    </p>
  ) : !topic && !data.canStart ? (
    <a className={primaryButton} href={newTopicUrl() || data.forumUrl} target="_blank" rel="noopener noreferrer">
      Start a discussion on the forum
      <SquareArrowOutUpRight className="w-4 h-4" />
    </a>
  ) : data.viewer.connected ? (
    <form onSubmit={submit} className="flex w-full flex-col gap-2">
      <label htmlFor="discussion-message" className="text-sm text-white">
        {hasMessages ? "Your reply" : "Your message"}
      </label>
      <textarea
        id="discussion-message"
        className="block w-full min-h-32 resize-y rounded-lg border border-white/15 bg-black/20 px-4 py-3 text-sm leading-relaxed text-white placeholder:text-brand-gray-50 transition-colors focus-visible:outline-none focus-visible:border-brand-teal-50 focus-visible:ring-1 focus-visible:ring-brand-teal-50 disabled:opacity-60"
        placeholder={hasMessages ? "Write a reply…" : "Ask a question or share your feedback…"}
        value={message}
        onChange={(event) => setMessage(event.target.value)}
        disabled={posting}
        aria-describedby="discussion-message-hint"
      />
      <p id="discussion-message-hint" className="text-xs text-brand-gray-50">
        {remaining > 0
          ? `${remaining} more character${remaining === 1 ? "" : "s"} needed`
          : "Markdown is supported. Your message is posted publicly on the APEx User Forum."}
      </p>
      {errorList}
      <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-sm text-brand-gray-50">
          Posting as <span className="text-white">@{data.viewer.username}</span>
          <span className="mx-2">·</span>
          <button type="button" className="underline hover:text-white" onClick={disconnect}>
            Disconnect
          </button>
        </span>
        <button
          type="submit"
          className={`${primaryButton} self-start sm:self-auto`}
          disabled={posting || remaining > 0}
        >
          <Send className="w-4 h-4" />
          {posting ? "Posting…" : hasMessages ? "Post reply" : "Start discussion"}
        </button>
      </div>
    </form>
  ) : (
    <div className={`flex flex-col gap-3 ${hasMessages ? "items-start" : "items-center text-center"}`}>
      {errorList}
      <a className={primaryButton} href={connectUrl()}>
        <MessageSquarePlus className="w-4 h-4" />
        {hasMessages ? "Join the discussion" : "Start the discussion"}
      </a>
      <p className="text-xs text-brand-gray-50 max-w-md">
        Sign in with your APEx account. The first time, you allow the catalogue
        to post on the APEx User Forum on your behalf.
      </p>
    </div>
  );

  return (
    <section className="text-white mb-10" data-testid="service-discussion">
      <h2 className="text-xl md:text-2xl mb-2 relative inline-flex" id="discussion">
        Discussion
      </h2>
      <p className="text-brand-gray-50 mb-6">
        Questions, feedback or ideas about this service? Discuss them with the
        community and the service provider on the APEx User Forum.
      </p>

      <div className="bg-white/5 rounded-lg border border-white/10">
        <div className="flex items-center justify-between gap-4 px-5 py-3 border-b border-white/10 text-sm text-brand-gray-50">
          <span className="flex items-center gap-2">
            <MessageSquare className="w-4 h-4" />
            {!data
              ? "Loading discussion…"
              : hasMessages
                ? `${topic!.messageCount} message${topic!.messageCount === 1 ? "" : "s"}`
                : "No messages yet"}
          </span>
          {forumUrl && (
            <a
              className="flex items-center gap-1 hover:text-white"
              href={forumUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              View on forum
              <SquareArrowOutUpRight className="w-3 h-3" />
            </a>
          )}
        </div>

        <div className="p-5">
          {!data && !failed && (
            <div className="flex justify-center py-6">
              <Spinner />
            </div>
          )}

          {failed && (
            <p className="text-brand-gray-50 text-center py-6">
              The discussion could not be loaded right now.{" "}
              <a className="underline hover:text-white" href="https://forum.apex.esa.int" target="_blank" rel="noopener noreferrer">
                Visit the APEx User Forum
              </a>
              .
            </p>
          )}

          {data && !hasMessages && (
            <div className="flex flex-col items-center text-center pt-4 pb-6">
              <div className="flex items-center justify-center w-12 h-12 rounded-full bg-brand-teal-50/15 text-brand-teal-50 mb-3">
                <MessageSquare className="w-6 h-6" />
              </div>
              <p className="text-white font-medium">Be the first to start a discussion</p>
              <p className="text-sm text-brand-gray-50">
                Ask a question, report an issue or share how you use this service.
              </p>
            </div>
          )}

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
            <ol className="flex flex-col divide-y divide-white/10 mb-6">
              {topic.posts.map((post) => (
                <li key={post.id} className="flex gap-3 py-4 first:pt-0">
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
                      <span className="text-white font-medium">{post.name || post.username}</span>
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
                      className="prose prose-sm prose-invert max-w-full break-words prose-img:inline prose-img:my-0 prose-a:text-brand-teal-50"
                      dangerouslySetInnerHTML={{ __html: post.html }}
                    />
                  </div>
                </li>
              ))}
            </ol>
          )}

          {composer && (
            // The form and closed notice span the card below a divider; the sign-in
            // call to action stays centred under the empty state.
            <div
              className={
                hasMessages || data?.viewer.connected || closed
                  ? "w-full pt-5 border-t border-white/10"
                  : "w-full"
              }
            >
              {composer}
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
