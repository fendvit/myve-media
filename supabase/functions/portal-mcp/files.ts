// Soubory over MCP (Vít, 2026-12-11): share a file with a client, list a
// client's files, let our PC mark a client upload as saved, delete a file.
//
// The bytes live in R2 behind the upload Worker (workers/upload). This server
// talks to the Worker's Soubory admin routes with its own built-in
// SUPABASE_SERVICE_ROLE_KEY, which the Worker checks against Supabase (no
// extra secret to set or rotate), and writes portal_files with the service role. A local file goes up with
// C:\AI-OS\systems\client-footage\share_file.py, which calls share_file →
// uploads the parts → finish_file_share.

export const UPLOAD_URL = Deno.env.get("UPLOAD_URL") ?? "https://myve-upload.myve.workers.dev";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

export const FILE_COLUMNS =
  "id, client_id, project_id, storage_key, name, content_type, size_bytes, sender_role, created_at, stored_at, note, download_count, first_downloaded_at, last_downloaded_at";

export class WorkerError extends Error {}

/** One call to the upload Worker's admin side. Throws WorkerError with its code. */
export async function worker<T>(path: string, body: unknown, extraHeaders: Record<string, string> = {}): Promise<T> {
  if (!SERVICE_KEY) throw new WorkerError("SUPABASE_SERVICE_ROLE_KEY is missing in the function's environment.");
  const response = await fetch(`${UPLOAD_URL}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new WorkerError(`Upload Worker ${path}: ${payload?.error ?? `HTTP ${response.status}`}`);
  return payload as T;
}

/** A file row as the tools return it: sizes in MB too, and who has to act. */
export function describeFile(row: Record<string, unknown>) {
  const size = Number(row.size_bytes ?? 0);
  return {
    ...row,
    size_mb: Math.round((size / 1024 / 1024) * 10) / 10,
    waiting_for_pc: row.sender_role === "client" && !row.stored_at,
  };
}

export const FILE_TOOLS = [
  {
    name: "list_files",
    description:
      "Files in Soubory (shared between MYVE and a client). Pass `client` for one client's folder, or `waiting_for_pc: true` (no client needed) for every client upload our PC has not saved yet. Each file says who sent it (admin = MYVE, client), its size and whether it is still in R2.",
    inputSchema: {
      type: "object",
      properties: {
        client: { type: "string", description: "Client id, access code, or name. Optional with waiting_for_pc." },
        waiting_for_pc: { type: "boolean", description: "Only client uploads not yet saved on our PC." },
      },
    },
  },
  {
    name: "share_file",
    description:
      "Start sharing a file from MYVE with a client (it appears in their Soubory and they download it in one tap). For a file on this computer just run: python C:\\AI-OS\\systems\\client-footage\\share_file.py \"<client>\" \"<path>\" — it calls this tool, uploads the parts and calls finish_file_share. Called directly, this returns the R2 multipart upload (key, upload_id, upload_token, part_size, part_url); PUT each part with header X-Upload-Token, then call finish_file_share. Allowed: documents, pictures, video, sound, ZIP; at most 4 GB.",
    inputSchema: {
      type: "object",
      properties: {
        client: { type: "string", description: "Client id, access code, or name." },
        name: { type: "string", description: "File name as the client will see it, with its extension." },
        size_bytes: { type: "number", description: "Exact size in bytes." },
        content_type: { type: "string", description: "MIME type. Optional." },
        project: { type: "string", description: "Project id or name to attach it to. Optional." },
      },
      required: ["client", "name", "size_bytes"],
    },
  },
  {
    name: "finish_file_share",
    description:
      "Second half of share_file: completes the upload in R2, adds the file to the client's Soubory as sent by MYVE and sends the client a push („Máte nový soubor“).",
    inputSchema: {
      type: "object",
      properties: {
        key: { type: "string" },
        upload_id: { type: "string" },
        upload_token: { type: "string" },
        parts: {
          type: "array",
          description: "Every uploaded part: { partNumber, etag } as the part PUTs returned them.",
          items: { type: "object" },
        },
        note: {
          type: "string",
          description: "Caption shown under the file in the client's Soubory, with a copy button (e.g. the Instagram caption for a video). Optional, max 4000 characters.",
        },
      },
      required: ["key", "upload_id", "upload_token", "parts"],
    },
  },
  {
    name: "set_file_note",
    description:
      "Write, change or clear (empty string) the caption of a file in Soubory. The client sees it under the file with a copy button. Each file also reports download_count = how many times the client downloaded it.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string", description: "File id." },
        note: { type: "string", description: "The caption; empty clears it. Max 4000 characters." },
      },
      required: ["file", "note"],
    },
  },
  {
    name: "mark_file_stored",
    description:
      "For our PC's sync only: a client upload has been downloaded and verified on our disk. Marks it saved (the portal then shows „Uloženo u MYVE“) and deletes the copy in R2.",
    inputSchema: {
      type: "object",
      properties: {
        file: { type: "string", description: "File id." },
        size_bytes: { type: "number", description: "Size of our verified copy; must match R2." },
      },
      required: ["file", "size_bytes"],
    },
  },
  {
    name: "delete_file",
    description:
      "Delete a file from a client's Soubory for good (row and the bytes in R2). The client stops seeing it at once; no undo.",
    inputSchema: {
      type: "object",
      properties: { file: { type: "string", description: "File id." } },
      required: ["file"],
    },
  },
] as const;
