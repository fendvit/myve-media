import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AlertCircle, ArrowDown, Check, Clock, Loader2, Paperclip, Send, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ATTACHMENT_ACCEPT,
  checkAttachment,
  db,
  signAttachment,
  supabase,
  uploadAttachment,
} from "../lib/db";
import { notifyNewMessage } from "../lib/push";
import { formatDayLabel, formatTime } from "../lib/format";
import { usePortalUnread } from "../lib/unread";
import type { PortalMessage, SenderRole } from "../lib/types";
import {
  groupPosition,
  isAlreadySaved,
  makeOutgoing,
  mergeFetched,
  outboxKey,
  readUnsent,
  setStatus,
  settle,
  writeUnsent,
  type ChatMessage,
} from "../lib/outbox";

interface ChatProps {
  clientId: string;
  /** Which side of the conversation the current user is on. */
  as: SenderRole;
  /** Shown above the thread when the admin is viewing a specific client. */
  heading?: string;
}

/** How close to the bottom still counts as "reading the latest". */
const STICK_THRESHOLD_PX = 80;

/** A picked file shown in its bubble before (or instead of) the upload. */
function LocalAttachment({ preview, name }: { preview?: string; name: string | null }) {
  const label = name ?? "Příloha";
  if (preview) {
    return <img src={preview} alt={label} className="rounded-xl max-h-64 w-auto opacity-80" />;
  }
  return (
    <div className="flex items-center gap-2 text-sm opacity-80 break-all">
      <Paperclip className="h-3.5 w-3.5 shrink-0" />
      {label}
    </div>
  );
}

/** The bucket is private, so each attachment needs a short-lived signed URL. */
function Attachment({ path, name }: { path: string; name: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setFailed(false);
    signAttachment(path).then((signed) => {
      if (!active) return;
      setUrl(signed);
      // A null here used to leave the spinner turning forever, with no way to
      // get the file short of reopening the app.
      setFailed(signed === null);
    });
    return () => {
      active = false;
    };
  }, [path, attempt]);

  const label = name ?? "Příloha";
  const isImage = /\.(png|jpe?g|gif|webp|avif)$/i.test(path);

  if (failed) {
    return (
      <button
        type="button"
        onClick={() => setAttempt((count) => count + 1)}
        className="flex items-center gap-2 text-xs underline underline-offset-2 opacity-80"
      >
        <Paperclip className="h-3 w-3 shrink-0" /> {label} — načíst znovu
      </button>
    );
  }

  if (!url) {
    return (
      <div className="flex items-center gap-2 text-xs opacity-70">
        <Loader2 className="h-3 w-3 animate-spin" /> {label}
      </div>
    );
  }

  if (isImage) {
    return (
      <a href={url} target="_blank" rel="noreferrer" className="block">
        <img src={url} alt={label} className="rounded-xl max-h-64 w-auto" loading="lazy" />
      </a>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-2 text-sm underline underline-offset-2 break-all"
    >
      <Paperclip className="h-3.5 w-3.5 shrink-0" />
      {label}
    </a>
  );
}

/** Clock while sending, a tick once the server has it — next to the time. */
function DeliveryMark({ message }: { message: ChatMessage }) {
  if (message.status === "sending") {
    return <Clock className="h-3 w-3" aria-label="Odesílá se" />;
  }
  if (message.status === "failed") return null;
  return <Check className="h-3 w-3" aria-label="Odesláno" />;
}

/**
 * The thread, memoised on its messages. The draft lives in the composer, so a
 * keystroke re-renders the text box and nothing else — before the split, every
 * letter typed re-rendered every bubble in the conversation.
 */
const MessageList = memo(function MessageList({
  messages,
  as,
  onRetry,
}: {
  messages: ChatMessage[];
  as: SenderRole;
  onRetry: (id: string) => void;
}) {
  let lastDay = "";

  return (
    <>
      {messages.map((message, index) => {
        const mine = message.sender_role === as;
        const day = formatDayLabel(message.created_at);
        const showDay = day !== lastDay;
        lastDay = day;
        // Bubbles from one side a few minutes apart stack as one group: tight
        // spacing, and only the last one carries the tail.
        const { joinsNext } = groupPosition(messages, index);
        const failed = message.status === "failed";

        return (
          <div key={message.id}>
            {showDay && (
              <div className="flex justify-center my-4">
                <span className="text-[11px] uppercase tracking-wider text-muted-foreground bg-secondary px-3 py-1 rounded-full">
                  {day}
                </span>
              </div>
            )}

            <div
              className={`flex flex-col ${mine ? "items-end" : "items-start"} ${
                joinsNext ? "mb-0.5" : "mb-2"
              }`}
            >
              <div
                className={[
                  "max-w-[85%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 space-y-2",
                  mine
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-secondary-foreground",
                  joinsNext ? "" : mine ? "rounded-br-md" : "rounded-bl-md",
                  failed ? "opacity-60" : "",
                ].join(" ")}
              >
                {message.attachment_url ? (
                  <Attachment path={message.attachment_url} name={message.attachment_name} />
                ) : message.pendingFile || message.localPreview ? (
                  <LocalAttachment preview={message.localPreview} name={message.attachment_name} />
                ) : null}

                {message.body && (
                  <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                    {message.body}
                  </p>
                )}

                <p
                  className={`flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                    mine ? "text-primary-foreground/60" : "text-muted-foreground"
                  }`}
                >
                  {formatTime(message.created_at)}
                  {mine && <DeliveryMark message={message} />}
                </p>
              </div>

              {failed && (
                <button
                  type="button"
                  onClick={() => onRetry(message.id)}
                  className="mt-1 mb-1 inline-flex items-center gap-1 text-xs text-destructive min-h-[32px] px-1"
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                  Neodesláno · klepněte pro nový pokus
                </button>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
});

/**
 * Unsent text, per conversation and per side. Leaving the chat unmounts it, so
 * a half-written message used to vanish the moment you checked the project tab
 * for the detail you were about to quote. Stored per device; storage that is
 * unavailable (private mode, blocked site data) just means no draft is kept.
 */
function draftKey(clientId: string, as: SenderRole) {
  return `myve-portal-draft:${as}:${clientId}`;
}

function readDraft(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function writeDraft(key: string, value: string) {
  try {
    if (value) localStorage.setItem(key, value);
    else localStorage.removeItem(key);
  } catch {
    // Nothing to do — the draft simply is not remembered on this device.
  }
}

/** "1 nová zpráva", "3 nové zprávy", "5 nových zpráv". */
function newMessagesLabel(count: number): string {
  if (count === 1) return "1 nová zpráva";
  if (count >= 2 && count <= 4) return `${count} nové zprávy`;
  return `${count} nových zpráv`;
}

/** On a touch keyboard Return is a new line; only a real keyboard sends with it. */
function enterSends(): boolean {
  return !window.matchMedia("(pointer: coarse)").matches;
}

function Composer({
  clientId,
  as,
  onSend,
}: {
  clientId: string;
  as: SenderRole;
  /** Puts the message in the thread at once; delivery runs behind it. */
  onSend: (body: string, file: File | null) => void;
}) {
  const storageKey = draftKey(clientId, as);
  const [draft, setDraft] = useState(() => readDraft(storageKey));
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    writeDraft(storageKey, draft);
  }, [storageKey, draft]);

  // Opening the chat means you came to write: the cursor waits in the box, so
  // nobody has to find and tap it first. preventScroll keeps the thread put.
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus({ preventScroll: true });
    // Cursor after a restored draft, not before it.
    const end = textarea.value.length;
    textarea.setSelectionRange(end, end);
  }, []);

  // Grows with the text up to max-h, then scrolls inside. A fixed one-row box
  // made anything longer than a line impossible to read back before sending.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${textarea.scrollHeight}px`;
  }, [draft]);

  function pickFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setPendingFile(null);
      return;
    }

    // `accept` only filters the picker's default view — it is still possible to
    // choose "all files", so the check has to run on what actually came back.
    const checked = checkAttachment(file);
    if (checked.error) {
      setPendingFile(null);
      // Without the reset, picking the same file again fires no change event
      // and the paperclip looks dead.
      event.target.value = "";
      setError(checked.error);
      return;
    }

    setError(null);
    setPendingFile(file);
  }

  function handleSend(event?: React.FormEvent) {
    event?.preventDefault();
    if (!draft.trim() && !pendingFile) return;

    // Like WhatsApp: the box empties at once and the message is already in the
    // thread with a clock. Waiting for the server here is what made sending
    // feel slow, and it blocked the next message until the first had landed.
    onSend(draft, pendingFile);
    setError(null);
    setDraft("");
    setPendingFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  return (
    <form onSubmit={handleSend} className="shrink-0 border-t border-border bg-card px-3 py-2.5 w-full">
      {/* No safe-area padding here: on a phone the tab bar sits below and
          carries it, and with the keyboard up there is no home indicator to
          clear — the inset only opened a gap above the keys. */}
      <div className="w-full max-w-3xl mx-auto space-y-2">
        {error && <p className="text-xs text-destructive px-1">{error}</p>}

        {pendingFile && (
          <div className="flex items-center gap-2 text-xs bg-secondary rounded-lg px-3 py-2">
            <Paperclip className="h-3 w-3 shrink-0" />
            <span className="truncate flex-1">{pendingFile.name}</span>
            <button
              type="button"
              onClick={() => {
                setPendingFile(null);
                if (fileInputRef.current) fileInputRef.current.value = "";
              }}
              className="text-muted-foreground hover:text-foreground"
              aria-label="Odebrat přílohu"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept={ATTACHMENT_ACCEPT}
            className="hidden"
            onChange={pickFile}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => fileInputRef.current?.click()}
            className="rounded-xl shrink-0 h-11 w-11"
            aria-label="Přiložit soubor"
          >
            <Paperclip className="h-5 w-5" />
          </Button>

          {/* 16px, not 15: iOS zooms the whole page into any field set smaller. */}
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              // Enter sends, Shift+Enter makes a new line — on a desktop. The
              // IME check keeps Enter from sending a half-composed word.
              if (
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing &&
                enterSends()
              ) {
                event.preventDefault();
                handleSend();
              }
            }}
            rows={1}
            placeholder="Napište zprávu…"
            className="flex-1 resize-none bg-secondary rounded-xl px-4 py-2.5 text-base leading-6 outline-none focus:ring-2 focus:ring-ring max-h-32 min-h-[44px] overflow-y-auto"
          />

          <Button
            type="submit"
            size="icon"
            disabled={!draft.trim() && !pendingFile}
            // Taking focus would blur the text box, and on a phone that drops
            // the keyboard after every single message.
            onMouseDown={(event) => event.preventDefault()}
            className="rounded-xl shrink-0 h-11 w-11"
            style={{ background: "var(--gradient-primary)" }}
            aria-label="Odeslat"
          >
            <Send className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </form>
  );
}

export default function Chat({ clientId, as, heading }: ChatProps) {
  const unsentKey = outboxKey(clientId, as);
  const [messages, setMessages] = useState<ChatMessage[]>(() => readUnsent(unsentKey));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const { markMessagesSeen } = usePortalUnread();

  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Whether the reader is at the latest message. Kept in a ref: it changes on
  // every scroll event and nothing on screen renders from it.
  const stuckRef = useRef(true);
  // Messages from the other side that arrived while the reader was scrolled
  // up. Without a marker they landed silently below the fold.
  const [unseenBelow, setUnseenBelow] = useState(0);
  // The latest list, for delivery code that runs outside a render.
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  // Deliveries run one after another, so two quick messages reach the server
  // (and get their created_at) in the order they were sent.
  const queueRef = useRef<Promise<void>>(Promise.resolve());

  // Unsent text survives leaving the chat or closing the app.
  useEffect(() => {
    writeUnsent(unsentKey, messages);
  }, [unsentKey, messages]);

  const snapToBottom = useCallback(() => {
    const scroller = scrollRef.current;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
  }, []);

  // Stay on the latest message whenever something changes size underneath:
  // photos arriving after their signed URL, a new bubble, or the keyboard
  // opening and shrinking the thread. One scroll after the first render was
  // not enough — every image that loaded later pushed the reader up the thread.
  // Someone who has scrolled up to read history is left where they are.
  useEffect(() => {
    const scroller = scrollRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;

    const observer = new ResizeObserver(() => {
      if (stuckRef.current) snapToBottom();
    });
    observer.observe(scroller);
    observer.observe(content);
    return () => observer.disconnect();
  }, [snapToBottom]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    stuckRef.current = true;
    setUnseenBelow(0);
    let loaded = false;

    const fetchThread = () =>
      db
        .from("portal_messages")
        .select("*")
        .eq("client_id", clientId)
        .order("created_at", { ascending: true })
        .then(({ data, error }) => {
          if (!active) return;
          if (error) {
            // A failed refresh keeps the thread already on screen.
            if (!loaded) setLoadError("Zprávy se nepodařilo načíst.");
            setLoading(false);
            return;
          }
          loaded = true;
          setLoadError(null);
          const fetched = (data as PortalMessage[]) ?? [];
          // Keep anything that landed (sent, or via realtime) while this
          // request was in flight, and every message still being sent.
          setMessages((current) => mergeFetched(current, fetched));
          setLoading(false);
          // The thread is on screen, so it counts as read.
          void markMessagesSeen(clientId);
        });

    void fetchThread();

    // Realtime does not replay what it missed. A phone that put the app in the
    // background (or lost signal) came back to a thread without the messages
    // sent meanwhile, and showed them only after leaving the chat and coming
    // back. So the thread is fetched again whenever the screen returns, and
    // whenever the channel reconnects after a drop.
    const onVisible = () => {
      if (document.visibilityState === "visible") void fetchThread();
    };
    document.addEventListener("visibilitychange", onVisible);
    let subscribedOnce = false;

    const channel = supabase
      .channel(`portal-messages-${clientId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "portal_messages",
          filter: `client_id=eq.${clientId}`,
        },
        (payload) => {
          const incoming = payload.new as PortalMessage;
          // Our own message echoed back replaces its local bubble (clock → tick).
          setMessages((current) => settle(current, incoming));
          if (incoming.sender_role !== as && !stuckRef.current) {
            setUnseenBelow((count) => count + 1);
          }
          // Arriving while the thread is open means it was read on arrival —
          // otherwise the badge would appear on the screen you are looking at.
          if (incoming.sender_role !== as) void markMessagesSeen(clientId);
        },
      )
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        if (subscribedOnce) void fetchThread();
        subscribedOnce = true;
      });

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [clientId, as, markMessagesSeen]);

  /** Uploads (if needed) and inserts one local message; marks it failed on error. */
  const deliver = useCallback(
    async (id: string) => {
      const message = messagesRef.current.find((item) => item.id === id);
      if (!message || !message.status) return;

      try {
        let attachmentUrl = message.attachment_url;
        if (message.pendingFile && !attachmentUrl) {
          const checked = checkAttachment(message.pendingFile);
          if (checked.error) throw new Error(checked.error);
          const uploaded = await uploadAttachment(
            message.client_id,
            message.pendingFile,
            checked.contentType,
          );
          attachmentUrl = uploaded.path;
          // Remembered on the bubble, so a retry does not upload the file twice.
          setMessages((current) => setStatus(current, id, { attachment_url: uploaded.path }));
          messagesRef.current = setStatus(messagesRef.current, id, { attachment_url: uploaded.path });
        }

        const { data, error } = await db
          .from("portal_messages")
          .insert({
            id,
            client_id: message.client_id,
            sender_role: message.sender_role,
            body: message.body,
            attachment_url: attachmentUrl,
            attachment_name: message.attachment_name,
          })
          .select()
          .single();

        let saved = data as PortalMessage | null;
        if (error) {
          if (!isAlreadySaved(error)) throw new Error(error.message);
          // An earlier try landed but its answer got lost: take the saved row.
          const existing = await db.from("portal_messages").select("*").eq("id", id).single();
          saved = (existing.data as PortalMessage | null) ?? null;
          if (!saved) throw new Error(existing.error?.message ?? "missing");
        } else {
          // Fire-and-forget: the message is saved, so a push failure must not
          // be reported as a send failure. Only on the first save, never twice.
          void notifyNewMessage(id);
        }

        if (message.localPreview) URL.revokeObjectURL(message.localPreview);
        setMessages((current) => settle(current, saved as PortalMessage));
      } catch {
        setMessages((current) => setStatus(current, id, { status: "failed" }));
      }
    },
    [],
  );

  const enqueue = useCallback(
    (id: string) => {
      queueRef.current = queueRef.current.then(() => deliver(id));
    },
    [deliver],
  );

  const handleSend = useCallback(
    (body: string, file: File | null) => {
      const outgoing = makeOutgoing(clientId, as, body, file);
      // Your own message always brings you back down, even from deep in history.
      stuckRef.current = true;
      setUnseenBelow(0);
      messagesRef.current = [...messagesRef.current, outgoing];
      setMessages((current) => [...current, outgoing]);
      enqueue(outgoing.id);
    },
    [clientId, as, enqueue],
  );

  const handleRetry = useCallback(
    (id: string) => {
      messagesRef.current = setStatus(messagesRef.current, id, { status: "sending" });
      setMessages((current) => setStatus(current, id, { status: "sending" }));
      enqueue(id);
    },
    [enqueue],
  );

  const jumpToLatest = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    stuckRef.current = true;
    setUnseenBelow(0);
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
  }, []);

  return (
    <div className="flex flex-col h-full min-h-0">
      {heading && (
        <div className="px-4 py-3 border-b border-border shrink-0">
          <p className="font-display font-semibold">{heading}</p>
        </div>
      )}

      {/* The thread keeps a readable column on a wide monitor instead of
          throwing bubbles at the far edges of the screen. */}
      <div className="relative flex-1 min-h-0 flex flex-col">
        <div
          ref={scrollRef}
          onScroll={(event) => {
            const el = event.currentTarget;
            const stuck = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_THRESHOLD_PX;
            stuckRef.current = stuck;
            // Same value is a no-op render, so this is cheap on every scroll.
            if (stuck) setUnseenBelow(0);
          }}
          className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 py-4 w-full max-w-3xl mx-auto"
        >
          <div ref={contentRef} className="min-h-full flex flex-col justify-end">
            {loading && messages.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
            ) : loadError && messages.length === 0 ? (
              <p className="flex-1 flex items-center justify-center text-sm text-destructive">
                {loadError}
              </p>
            ) : messages.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center px-6">
                <p className="font-display text-lg font-semibold mb-1">Zatím tu nic není</p>
                <p className="text-sm text-muted-foreground">
                  {as === "client"
                    ? "Napište nám cokoliv — jsme tu pro vás."
                    : "Napište klientovi první zprávu."}
                </p>
              </div>
            ) : (
              <MessageList messages={messages} as={as} onRetry={handleRetry} />
            )}
          </div>
        </div>

        {unseenBelow > 0 && (
          <button
            type="button"
            onClick={jumpToLatest}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full bg-primary text-primary-foreground px-4 py-2 text-sm font-medium shadow-lg"
          >
            <ArrowDown className="h-4 w-4" />
            {newMessagesLabel(unseenBelow)}
          </button>
        )}
      </div>

      {/* Keyed by conversation: the admin screen keeps this component mounted
          while switching clients, and one client's draft must not follow you
          into another's thread. */}
      <Composer key={clientId} clientId={clientId} as={as} onSend={handleSend} />
    </div>
  );
}
