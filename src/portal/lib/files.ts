import { Capacitor, registerPlugin } from "@capacitor/core";
import { db, supabase } from "./db";
import { UPLOAD_BASE, UploadError, bearer, call } from "./uploads";
import type { PortalFile } from "./types";

/**
 * Soubory — files shared between MYVE and a client, both ways, for every client
 * (Vít, 2026-12-11: „nahrávání souborů a automatické stahování úplně pro
 * všechny klienty“).
 *
 * "Automatic" means two things here:
 *  1. a file either side shares appears on the other side by itself — realtime
 *     on `portal_files`, an unread badge on the Soubory tab and a push;
 *  2. it downloads from the portal in one tap: the Worker signs a link to our
 *     own R2 object and the browser saves it (Content-Disposition: attachment).
 *     No third-party service, no "open in Drive".
 */

export const FILE_COLUMNS =
  "id, client_id, project_id, storage_key, name, content_type, size_bytes, sender_role, created_at, stored_at";

// Last known list per client, so Soubory paints at once on a revisit and after
// the idle prefetch (/instant-loading).
const listCache = new Map<string, PortalFile[]>();
export const cachedSharedFiles = (clientId: string) => listCache.get(clientId);
export const __clearFilesCache = () => listCache.clear();

const inflight = new Map<string, Promise<PortalFile[]>>();

/** Newest first. Rejects when Supabase does; the cache keeps the last good list. */
export function loadSharedFiles(clientId: string): Promise<PortalFile[]> {
  const running = inflight.get(clientId);
  if (running) return running;
  const request = Promise.resolve(
    db
      .from("portal_files")
      .select(FILE_COLUMNS)
      .eq("client_id", clientId)
      .order("created_at", { ascending: false }),
  )
    .then(({ data, error }) => {
      if (error) throw new Error(error.message);
      const files = (data as PortalFile[]) ?? [];
      listCache.set(clientId, files);
      return files;
    })
    .finally(() => inflight.delete(clientId));
  inflight.set(clientId, request);
  return request;
}

/** Fills the cache in the background (idle time / hover on the tab). Never throws. */
export function prefetchSharedFiles(clientId: string): void {
  if (listCache.has(clientId)) return;
  void loadSharedFiles(clientId).catch(() => undefined);
}

/** Puts a just-uploaded or just-arrived row into the cached list, newest first, once. */
export function mergeFile(list: PortalFile[], file: PortalFile): PortalFile[] {
  if (list.some((entry) => entry.id === file.id)) return list;
  return [file, ...list].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function rememberList(clientId: string, files: PortalFile[]) {
  listCache.set(clientId, files);
}

/**
 * Live changes for one client's files. RLS filters the stream, so a client only
 * ever hears about their own folder.
 */
export function watchSharedFiles(
  clientId: string,
  onChange: (change: { type: "insert"; file: PortalFile } | { type: "delete"; id: string }) => void,
): () => void {
  const channel = supabase
    .channel(`portal-files-${clientId}`)
    .on(
      "postgres_changes",
      { event: "INSERT", schema: "public", table: "portal_files", filter: `client_id=eq.${clientId}` },
      (payload) => onChange({ type: "insert", file: payload.new as PortalFile }),
    )
    .on(
      "postgres_changes",
      { event: "DELETE", schema: "public", table: "portal_files" },
      (payload) => {
        const id = (payload.old as { id?: string } | null)?.id;
        if (id) onChange({ type: "delete", id });
      },
    )
    .subscribe();
  return () => void supabase.removeChannel(channel);
}

// ---------------------------------------------------------------- download

type Link = { url: string; expiresAt: number };
const links = new Map<string, Link>();
export const __clearLinks = () => links.clear();

/** A signed link from the Worker, reused while it has at least 5 minutes left. */
export async function downloadLink(fileId: string): Promise<string> {
  const cached = links.get(fileId);
  if (cached && cached.expiresAt - Date.now() > 5 * 60_000) return cached.url;
  const link = await call<Link>("/f/link", {
    method: "POST",
    headers: { Authorization: `Bearer ${await bearer()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fileId }),
  });
  links.set(fileId, link);
  return link.url;
}

/** Warm the link on hover / touch start, so the tap itself only starts the download. */
export function prefetchLink(fileId: string): void {
  void downloadLink(fileId).catch(() => undefined);
}

/**
 * Native app with the Filesystem plugin: saved straight into the phone's
 * Documents/MYVE folder (Android) or the app's Files folder (iOS), with a native
 * progress, then offered to open or share. Without the plugin (the app build
 * before the next store release) Capacitor hands the https link to the system
 * browser, which saves it to Downloads — still one tap, still our own link.
 */
type FilesystemPlugin = {
  downloadFile: (options: {
    url: string;
    path: string;
    directory: string;
    recursive?: boolean;
    progress?: boolean;
  }) => Promise<{ path?: string }>;
};
type SharePlugin = { share: (options: { title?: string; url?: string; files?: string[] }) => Promise<unknown> };

// Proxies by name, no npm package needed: they only reach native code when the
// app build carries @capacitor/filesystem / @capacitor/share (isPluginAvailable).
const Filesystem = registerPlugin<FilesystemPlugin>("Filesystem");
const Share = registerPlugin<SharePlugin>("Share");

export type DownloadOutcome = "browser" | "saved" | "opened-externally";

/** Leaves nothing but a file on the device; resolves when the download has been handed over. */
export async function downloadSharedFile(file: Pick<PortalFile, "id" | "name">): Promise<DownloadOutcome> {
  const url = await downloadLink(file.id);

  if (Capacitor.isNativePlatform()) {
    if (Capacitor.isPluginAvailable("Filesystem")) {
      const saved = await Filesystem.downloadFile({
        url,
        path: `MYVE/${file.name.replace(/[\\/:*?"<>|]/g, "_")}`,
        directory: "DOCUMENTS",
        recursive: true,
      });
      if (Capacitor.isPluginAvailable("Share") && saved.path)
        await Share.share({ title: file.name, files: [saved.path] }).catch(() => undefined);
      return "saved";
    }
    // Capacitor opens a link to another host in the system browser.
    window.location.href = url;
    return "opened-externally";
  }

  // Web: an anchor click keeps the portal where it is; the Worker answers with
  // Content-Disposition: attachment, so the browser saves instead of navigating.
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.rel = "noopener";
  anchor.download = file.name; // ignored cross-origin, the header decides; harmless
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  return "browser";
}

/** MYVE removes any file, a client its own uploads; the Worker deletes the bytes after the row. */
export async function deleteSharedFile(fileId: string): Promise<void> {
  await call<{ ok: true }>("/f/delete", {
    method: "POST",
    headers: { Authorization: `Bearer ${await bearer()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ fileId }),
  });
  links.delete(fileId);
}

export { UPLOAD_BASE, UploadError };
