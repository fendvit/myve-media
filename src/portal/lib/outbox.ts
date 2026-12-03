import type { PortalMessage, SenderRole } from "./types";

/**
 * The chat's outbox, WhatsApp-style: a message is on screen the moment it is
 * sent, with its state next to the time — sending (clock), sent (tick), or not
 * sent (tap to retry). Before this, the text stayed in the box with a spinner
 * on the button until the server answered, and a failed send showed only a
 * line of error text above the composer.
 *
 * Pure helpers live here so they can be tested without a browser or a server.
 */

export type DeliveryStatus = "sending" | "failed";

export type ChatMessage = PortalMessage & {
  /** Absent once the server has the message. */
  status?: DeliveryStatus;
  /** A file picked but not uploaded yet (only while sending or failed). */
  pendingFile?: File;
  /** Object URL of a picked image, shown until the real attachment exists. */
  localPreview?: string;
};

/** Builds the bubble that goes on screen before the server has answered. */
export function makeOutgoing(
  clientId: string,
  as: SenderRole,
  body: string,
  file: File | null,
  id: string = crypto.randomUUID(),
  now: Date = new Date(),
): ChatMessage {
  const isImage = !!file && /^image\//.test(file.type);
  return {
    // The id is chosen here and sent with the insert. A retry after a lost
    // response then hits the primary key instead of posting the message twice.
    id,
    client_id: clientId,
    sender_role: as,
    sender_user_id: null,
    body: body.trim() || null,
    attachment_url: null,
    attachment_name: file?.name ?? null,
    created_at: now.toISOString(),
    read_at: null,
    status: "sending",
    pendingFile: file ?? undefined,
    localPreview:
      isImage && typeof URL !== "undefined" && URL.createObjectURL
        ? URL.createObjectURL(file)
        : undefined,
  };
}

/** Postgres unique violation: the insert already landed on an earlier try. */
export function isAlreadySaved(error: { code?: string } | null | undefined): boolean {
  return error?.code === "23505";
}

/**
 * Merges a fresh fetch of the thread with what is on screen. The server copy
 * wins for every message it knows. Kept from the screen: messages still being
 * sent or that failed (whatever their time — another message may have arrived
 * while a photo was uploading), and anything newer than the fetch.
 */
export function mergeFetched(current: ChatMessage[], fetched: PortalMessage[]): ChatMessage[] {
  const known = new Set(fetched.map((message) => message.id));
  const newest = fetched[fetched.length - 1]?.created_at ?? "";
  const kept = current.filter(
    (message) => !known.has(message.id) && (message.status || message.created_at > newest),
  );
  return kept.length ? [...fetched, ...kept] : fetched;
}

/** Puts the server's row in place of the local one (or appends it). */
export function settle(current: ChatMessage[], saved: PortalMessage): ChatMessage[] {
  const index = current.findIndex((message) => message.id === saved.id);
  if (index === -1) return [...current, saved];
  const next = current.slice();
  next[index] = saved;
  return next;
}

export function setStatus(
  current: ChatMessage[],
  id: string,
  patch: Partial<ChatMessage>,
): ChatMessage[] {
  return current.map((message) => (message.id === id ? { ...message, ...patch } : message));
}

/** Messages from one side within this gap stack together as one group. */
export const GROUP_GAP_MS = 5 * 60_000;

/**
 * Whether a bubble continues the previous one (same side, same day, a few
 * minutes apart) and whether the next one continues it. A group gets tight
 * spacing and only its last bubble carries the tail, like WhatsApp.
 */
export function groupPosition(
  messages: Pick<PortalMessage, "sender_role" | "created_at">[],
  index: number,
): { joinsPrevious: boolean; joinsNext: boolean } {
  const joins = (a?: (typeof messages)[number], b?: (typeof messages)[number]) => {
    if (!a || !b || a.sender_role !== b.sender_role) return false;
    const ta = new Date(a.created_at);
    const tb = new Date(b.created_at);
    if (ta.toDateString() !== tb.toDateString()) return false;
    return Math.abs(tb.getTime() - ta.getTime()) <= GROUP_GAP_MS;
  };
  return {
    joinsPrevious: joins(messages[index - 1], messages[index]),
    joinsNext: joins(messages[index], messages[index + 1]),
  };
}

/**
 * Text that never reached the server survives leaving the chat or closing the
 * app, as an unsent bubble to retry. Files are not kept: a File cannot be
 * stored, and a bubble promising a photo that is gone would be a lie.
 */
export function outboxKey(clientId: string, as: SenderRole) {
  return `myve-portal-outbox:${as}:${clientId}`;
}

type StoredUnsent = Pick<PortalMessage, "id" | "client_id" | "sender_role" | "body" | "created_at">;

export function readUnsent(key: string): ChatMessage[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredUnsent[];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.id === "string" && item.body)
      .map((item) => ({
        ...item,
        sender_user_id: null,
        attachment_url: null,
        attachment_name: null,
        read_at: null,
        status: "failed" as const,
      }));
  } catch {
    return [];
  }
}

export function writeUnsent(key: string, messages: ChatMessage[]) {
  const unsent: StoredUnsent[] = messages
    .filter((message) => message.status && message.body && !message.pendingFile)
    .map(({ id, client_id, sender_role, body, created_at }) => ({
      id,
      client_id,
      sender_role,
      body,
      created_at,
    }));
  try {
    if (unsent.length) localStorage.setItem(key, JSON.stringify(unsent));
    else localStorage.removeItem(key);
  } catch {
    // Storage unavailable: unsent text is simply not remembered on this device.
  }
}
