/**
 * Rules for client uploads (videos and photos straight from the portal into
 * Cloudflare R2), shared by the portal and the upload Worker
 * (`workers/upload`), so both sides refuse the same things.
 *
 * Why R2 and not Supabase storage: the portal's Supabase is on the free plan
 * (50 MB per file, 1 GB total) and a client's phone videos are hundreds of MB.
 * Our PC pulls every upload, verifies it and deletes it from R2, so R2 stays
 * near empty (Vít, 2026-12-07, Ondřej Tupý).
 */

/** Every part except the last has exactly this size (R2 needs equal parts, ≥ 5 MiB). */
export const PART_SIZE = 16 * 1024 * 1024;
/** One file at most. A 4K phone clip of a few minutes is ~1–2 GB. */
export const MAX_FILE_BYTES = 4 * 1024 ** 3;
/** Everything waiting in R2 for our PC at once; the free tier is 10 GB. */
export const MAX_PENDING_BYTES = 8 * 1024 ** 3;
/** Parts in flight at once from one browser. */
export const PARALLEL_PARTS = 3;

const EXTENSIONS = ["mov", "mp4", "m4v", "jpg", "jpeg", "png", "heic", "heif", "webp"];

/** Lower-case extension without the dot, "" when there is none. */
export function extensionOf(name: string): string {
  const match = /\.([a-z0-9]{1,8})$/i.exec(name.trim());
  return match ? match[1].toLowerCase() : "";
}

/** Videos and photos only: what a client films for us. */
export function isAllowedUpload(name: string, type: string): boolean {
  if (EXTENSIONS.includes(extensionOf(name))) return true;
  return /^(video|image)\//.test(type) && !/svg/.test(type);
}

/** Number of parts for a file of `size` bytes (an empty file is still one part). */
export function partCount(size: number, partSize = PART_SIZE): number {
  return Math.max(1, Math.ceil(size / partSize));
}

/** Byte range [start, end) of part `n` (1-based). */
export function partRange(n: number, size: number, partSize = PART_SIZE): [number, number] {
  const start = (n - 1) * partSize;
  return [start, Math.min(size, start + partSize)];
}

/**
 * A file name safe for an object key and a Windows folder: ASCII letters,
 * digits, dot, dash, underscore; diacritics dropped, the rest becomes "-".
 * The original name is kept separately in the object's metadata.
 */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const ascii = base.normalize("NFKD").replace(/[̀-ͯ]/g, "");
  const cleaned = ascii
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(-120);
  return cleaned || "soubor";
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

/** "in/<client>/<card or obecne>/<stamp>-<rand>-<name>": pending uploads our PC pulls. */
export function uploadKey(clientId: string, cardId: string | null, name: string, now: Date, rand: string): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "").replace("T", "-");
  return `in/${clientId}/${cardId ?? "obecne"}/${stamp}-${rand}-${safeFileName(name)}`;
}

// ---------------------------------------------------------------- Soubory
//
// Files shared between MYVE and a client, both ways (Vít, 2026-12-11). Same
// Worker and bucket as the footage above, a different prefix: "files/" stays
// in R2 for good (our PC never pulls or deletes it), "in/" is only a waiting
// room. The row in Supabase `portal_files` decides who may see a file.

/** Everything shared under "files/" at once, all clients together. R2 bills past 10 GB. */
export const MAX_SHARED_TOTAL_BYTES = 20 * 1024 ** 3;

/**
 * What can be shared: documents, pictures, video and sound a small business
 * actually sends. An allowlist rather than a blocklist, so nothing that runs
 * (exe, apk, html, svg, js) can ever be handed to a client as "a file from
 * MYVE". Downloads are served as attachments with nosniff on top of this.
 */
export const SHARED_EXTENSIONS = [
  // documents
  "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "odt", "ods", "odp", "rtf", "txt", "csv",
  "pages", "numbers", "key",
  // pictures
  "jpg", "jpeg", "png", "gif", "webp", "avif", "heic", "heif", "tif", "tiff",
  // video and sound
  "mp4", "mov", "m4v", "webm", "avi", "mkv", "mp3", "m4a", "wav", "aac",
  // design and packages
  "psd", "ai", "eps", "zip",
] as const;

/** Allowed for Soubory: decided by the extension, the only thing every picker reports. */
export function isAllowedSharedFile(name: string): boolean {
  return (SHARED_EXTENSIONS as readonly string[]).includes(extensionOf(name));
}

/** For the file input's `accept`. */
export const SHARED_ACCEPT = SHARED_EXTENSIONS.map((ext) => `.${ext}`).join(",");

/**
 * "files/<client>/<stamp>-<rand>-<name>". The database checks the same shape
 * (`portal_files.storage_key`) and that the folder is the row's own client.
 */
export function sharedFileKey(clientId: string, name: string, now: Date, rand: string): string {
  const stamp = now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "").replace("T", "-");
  return `files/${clientId}/${stamp}-${rand}-${safeFileName(name)}`;
}

/** A pending footage key (in/…) or a shared file key (files/…): what the part routes accept. */
export const PENDING_KEY = /^in\/[0-9a-f-]{36}\/[0-9a-z-]+\/[^/]+$/;
export const SHARED_KEY = /^files\/[0-9a-f-]{36}\/[^/]{1,200}$/;

/** Which kind of file a name is, for its icon. */
export function sharedFileKind(name: string): "image" | "video" | "audio" | "sheet" | "doc" | "other" {
  const ext = extensionOf(name);
  if (["jpg", "jpeg", "png", "gif", "webp", "avif", "heic", "heif", "tif", "tiff", "psd", "ai", "eps"].includes(ext))
    return "image";
  if (["mp4", "mov", "m4v", "webm", "avi", "mkv"].includes(ext)) return "video";
  if (["mp3", "m4a", "wav", "aac"].includes(ext)) return "audio";
  if (["xls", "xlsx", "ods", "csv", "numbers"].includes(ext)) return "sheet";
  if (["pdf", "doc", "docx", "odt", "rtf", "txt", "pages", "ppt", "pptx", "odp", "key"].includes(ext)) return "doc";
  return "other";
}

/**
 * The download's Content-Disposition: an ASCII fallback for old clients plus
 * the real (Czech) name in RFC 5987 form, so „Smlouva – Tupý.pdf“ saves as
 * exactly that.
 */
export function attachmentDisposition(name: string): string {
  const ascii = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\x20-\x7e]/g, "_")
    .replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

/** The marker our PC leaves after saving: same path under "done/". */
export const doneKey = (key: string) => key.replace(/^in\//, "done/");

/** "1,2 GB" / "350 MB" / "80 kB", the way the portal shows sizes. */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} GB`;
  if (bytes >= 1024 ** 2) return `${Math.round(bytes / 1024 ** 2)} MB`;
  if (bytes <= 0) return "0 MB";
  return `${Math.max(1, Math.round(bytes / 1024))} kB`;
}
