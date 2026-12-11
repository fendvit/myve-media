import { useSyncExternalStore } from "react";
import { isAllowedSharedFile, isAllowedUpload, MAX_FILE_BYTES } from "./uploadRules";
import { notifyNewFile } from "./push";
import { setFileNote } from "./files";
import { UploadError, uploadFile, uploadSharedFile } from "./uploads";

/**
 * Where an upload goes: "footage" = the planner's videos and photos for our PC
 * (R2 in/…), "shared" = Soubory, a file shared with the client for good
 * (R2 files/… + a portal_files row). One queue, so a phone's uplink serves one
 * file at a time whichever screen started it.
 */
export type UploadDest = "footage" | "shared";

/**
 * The uploads running in this tab, outside any component: closing the card
 * dialog must not stop or hide an upload of a 1 GB video. The board shows a
 * bar with whatever is still going. One file at a time, so a phone's
 * connection goes to the parts of that one file.
 */
export type QueueItem = {
  id: string;
  file: File;
  clientId: string;
  cardId: string | null;
  dest: UploadDest;
  /** Soubory: the caption written next to the upload button, put on the file once it is in. */
  note?: string;
  sent: number;
  state: "queued" | "uploading" | "done" | "error";
  error?: string;
  controller: AbortController;
};

let items: QueueItem[] = [];
let running = false;
const listeners = new Set<() => void>();
const doneListeners = new Set<() => void>();
let wakeLock: { release: () => Promise<void> } | null = null;

function emit() {
  items = [...items];
  for (const listener of listeners) listener();
}

function patch(id: string, change: Partial<QueueItem>) {
  items = items.map((item) => (item.id === id ? { ...item, ...change } : item));
  emit();
}

const remove = (id: string) => {
  items = items.filter((entry) => entry.id !== id);
  emit();
};

export const isActive = (item: QueueItem) => item.state === "uploading" || item.state === "queued";
export const activeUploads = () => items.filter(isActive);

type WakeLockNav = Navigator & {
  wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
};

async function keepAwake() {
  // A phone that locks its screen pauses the page and with it the upload.
  const nav = navigator as WakeLockNav;
  if (wakeLock || !nav.wakeLock) return;
  try {
    wakeLock = await nav.wakeLock.request("screen");
  } catch {
    wakeLock = null;
  }
}

function releaseAwake() {
  if (activeUploads().length || !wakeLock) return;
  void wakeLock.release().catch(() => undefined);
  wakeLock = null;
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", (event) => {
    if (!activeUploads().length) return;
    event.preventDefault();
    event.returnValue = "";
  });
}

async function run(item: QueueItem) {
  try {
    const onProgress = ({ sent }: { sent: number }) => patch(item.id, { sent });
    if (item.dest === "shared") {
      const row = await uploadSharedFile<{ id: string }>(
        item.file,
        { clientId: item.clientId },
        onProgress,
        item.controller.signal,
      );
      // The caption written before the upload goes on before the push, so the
      // other side opens the file with its text already there.
      if (row?.id && item.note) await setFileNote(row.id, item.note).catch(() => undefined);
      // The other side hears about it even if this screen is gone by now.
      if (row?.id) void notifyNewFile(row.id);
    }
    else
      await uploadFile(item.file, { clientId: item.clientId, cardId: item.cardId }, onProgress, item.controller.signal);
    patch(item.id, { state: "done", sent: item.file.size });
    for (const listener of doneListeners) listener();
  } catch (err) {
    if (item.controller.signal.aborted) remove(item.id);
    else
      patch(item.id, {
        state: "error",
        error: err instanceof UploadError ? err.message : "Nahrání se nepodařilo. Zkuste to prosím znovu.",
      });
  }
}

async function pump() {
  if (running) return;
  const item = items.find((entry) => entry.state === "queued");
  if (!item) {
    releaseAwake();
    return;
  }
  running = true;
  void keepAwake();
  patch(item.id, { state: "uploading" });
  await run(item);
  running = false;
  void pump();
}

/** Why a picked file is refused before it starts (Czech, after the file name), or null. */
export function rejectReason(file: File, dest: UploadDest = "footage"): string | null {
  if (dest === "shared") {
    if (!isAllowedSharedFile(file.name)) return "tento typ souboru nahrát nejde";
  } else if (!isAllowedUpload(file.name, file.type)) return "není video ani fotka";
  if (file.size > MAX_FILE_BYTES) return "je větší než 4 GB";
  return null;
}

export function enqueue(
  files: File[],
  target: { clientId: string; cardId: string | null; dest?: UploadDest; note?: string },
) {
  const note = target.note?.trim() || undefined;
  const added: QueueItem[] = files.map((file) => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    file,
    clientId: target.clientId,
    cardId: target.cardId,
    dest: target.dest ?? "footage",
    note,
    sent: 0,
    state: "queued",
    controller: new AbortController(),
  }));
  items = [...items, ...added];
  emit();
  void pump();
}

export function cancel(id: string) {
  const item = items.find((entry) => entry.id === id);
  if (!item) return;
  if (item.state === "uploading") item.controller.abort();
  else remove(id);
}

export function retry(id: string) {
  const item = items.find((entry) => entry.id === id);
  if (!item || item.state !== "error") return;
  items = items.filter((entry) => entry.id !== id);
  enqueue([item.file], { clientId: item.clientId, cardId: item.cardId, dest: item.dest, note: item.note });
}

export function clearFinished() {
  items = items.filter(isActive);
  emit();
}

export function onUploadDone(listener: () => void) {
  doneListeners.add(listener);
  return () => {
    doneListeners.delete(listener);
  };
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useUploadQueue = () => useSyncExternalStore(subscribe, () => items);

/** Test hook: forget every item. */
export function __resetQueue() {
  items = [];
  running = false;
  emit();
}
