/**
 * MYVE upload Worker: client videos and photos from the portal → R2 → our PC.
 *
 * Built 2026-12-07 at Vít's ask (Ondřej Tupý: „nahrávání videí přímo v
 * portálu“). The portal's Supabase free plan takes 50 MB per file; R2 takes
 * any size, in parts, with no egress fees. The bucket is only a waiting room:
 * our PC (`C:\AI-OS\systems\client-footage\footage_sync.py`) pulls each file,
 * checks its size, saves it and calls /admin/stored, which deletes it here and
 * leaves a tiny "done/" marker so the portal can show „Uloženo u nás“.
 *
 * Who may upload: anyone signed in to the portal, into a client and card that
 * Supabase's own row-level security lets them see (checked with their token,
 * so this Worker never holds a Supabase secret). Each multipart upload then
 * carries a short HMAC token, so its parts don't re-check Supabase.
 *
 * Secrets (wrangler secret put): TOKEN_SECRET (only here), ADMIN_TOKEN (also
 * on our PC, %USERPROFILE%\.aios-client-footage\r2.json). Vars in wrangler.toml.
 */
import {
  MAX_FILE_BYTES,
  MAX_PENDING_BYTES,
  MAX_SHARED_TOTAL_BYTES,
  PART_SIZE,
  PENDING_KEY,
  SHARED_KEY,
  attachmentDisposition,
  doneKey,
  isAllowedSharedFile,
  isAllowedUpload,
  isUuid,
  sharedFileKey,
  uploadKey,
} from "../../../src/portal/lib/uploadRules";
// R2 types for tsc only (no @cloudflare/workers-types in this repo); erased by the bundler.
import type {} from "./r2-types";

/*
 * Soubory (Vít, 2026-12-11: „nahrávání souborů a automatické stahování úplně
 * pro všechny klienty“). Files shared both ways between MYVE and a client live
 * under "files/<client>/" for good; the Supabase table portal_files is their
 * index and its RLS decides who sees what. Routes:
 *   POST /f/start   (session)  start a multipart upload into the client's folder
 *   PUT  /u/part, POST /u/complete, POST /u/abort — shared with the footage
 *        upload; /u/complete on a files/ key also needs the session and writes
 *        the portal_files row with the uploader's own token (RLS + trigger)
 *   POST /f/link    (session)  a signed download link for a row the caller may see
 *   GET  /f/get     (signed)   the file itself, as an attachment, Range-aware
 *   POST /f/delete  (session)  delete the row (RLS decides) and then the object
 */

export interface Env {
  BUCKET: R2Bucket;
  SUPABASE_URL: string;
  SUPABASE_KEY: string;
  TOKEN_SECRET: string;
  ADMIN_TOKEN: string;
}

const ORIGINS = [
  /^https:\/\/([a-z0-9-]+\.)?myve\.media$/,
  /^https:\/\/[a-z0-9-]+-myve\.vercel\.app$/,
  /^capacitor:\/\/localhost$/,
  /^https?:\/\/localhost(:\d+)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/,
];

function cors(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin") ?? "";
  if (!ORIGINS.some((re) => re.test(origin))) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Upload-Token, Range",
    "Access-Control-Expose-Headers": "ETag, Content-Disposition, Content-Length, Content-Range",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });

// ---------------------------------------------------------------- auth

type Caller = { userId: string; jwt: string };

async function caller(request: Request, env: Env): Promise<Caller> {
  const jwt = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1];
  if (!jwt) throw new HttpError(401, "no_session");
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${jwt}`, apikey: env.SUPABASE_KEY },
  });
  if (!res.ok) throw new HttpError(401, "bad_session");
  const user = (await res.json()) as { id?: string };
  if (!isUuid(user.id)) throw new HttpError(401, "bad_session");
  return { userId: user.id, jwt };
}

/** A row the caller may see, through Supabase RLS with the caller's own token. */
async function visible<T>(env: Env, who: Caller, path: string): Promise<T | null> {
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    headers: { Authorization: `Bearer ${who.jwt}`, apikey: env.SUPABASE_KEY, Accept: "application/json" },
  });
  if (!res.ok) throw new HttpError(502, "supabase");
  const rows = (await res.json()) as T[];
  return rows[0] ?? null;
}

async function checkClient(env: Env, who: Caller, clientId: unknown, cardId: unknown) {
  if (!isUuid(clientId)) throw new HttpError(400, "bad_client");
  const client = await visible<{ id: string; name: string }>(
    env,
    who,
    `portal_clients?id=eq.${clientId}&select=id,name`,
  );
  if (!client) throw new HttpError(403, "not_your_client");
  if (cardId == null) return { client, card: null };
  if (!isUuid(cardId)) throw new HttpError(400, "bad_card");
  const card = await visible<{ id: string; title: string }>(
    env,
    who,
    `portal_board_cards?id=eq.${cardId}&client_id=eq.${clientId}&select=id,title`,
  );
  if (!card) throw new HttpError(403, "not_your_card");
  return { client, card };
}

const enc = new TextEncoder();
const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(message)));
}

function sameString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const TOKEN_TTL = 24 * 3600;

async function uploadToken(env: Env, key: string, uploadId: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL;
  return `${exp}.${await hmac(env.TOKEN_SECRET, `${key}\n${uploadId}\n${exp}`)}`;
}

async function checkUploadToken(env: Env, token: string | null, key: string, uploadId: string) {
  const [expRaw, sig] = (token ?? "").split(".");
  const exp = Number(expRaw);
  if (!sig || !Number.isFinite(exp) || exp < Date.now() / 1000) throw new HttpError(401, "upload_expired");
  const expected = await hmac(env.TOKEN_SECRET, `${key}\n${uploadId}\n${exp}`);
  if (!sameString(sig, expected)) throw new HttpError(401, "bad_upload_token");
}

const bearerOf = (request: Request) => /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";

// Service-role keys this isolate has already seen Supabase accept (by SHA-256), so a
// share of 40 parts does not ask Supabase 40 times.
const serviceSeen = new Map<string, number>();

/**
 * The portal MCP edge function proves it is MYVE with its own built-in
 * SUPABASE_SERVICE_ROLE_KEY: only that key may list auth users, so one call to
 * Supabase answers „is this the service role?“ without this Worker holding any
 * Supabase secret, and without a second admin token to keep in step.
 */
async function isServiceRole(request: Request, env: Env): Promise<boolean> {
  const token = bearerOf(request);
  if (token.length < 40) return false;
  const digest = b64url(await crypto.subtle.digest("SHA-256", enc.encode(token)));
  if ((serviceSeen.get(digest) ?? 0) > Date.now()) return true;
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users?per_page=1`, {
    headers: { Authorization: `Bearer ${token}`, apikey: token },
  });
  if (!res.ok) return false;
  serviceSeen.set(digest, Date.now() + 10 * 60_000);
  return true;
}

/** MYVE's side of Soubory: our PC's admin token or the portal MCP's service role. */
async function isMyve(request: Request, env: Env): Promise<boolean> {
  const token = bearerOf(request);
  if (env.ADMIN_TOKEN && sameString(token, env.ADMIN_TOKEN)) return true;
  return isServiceRole(request, env);
}

async function checkMyve(request: Request, env: Env) {
  if (!(await isMyve(request, env))) throw new HttpError(401, "admin_only");
}

function checkAdmin(request: Request, env: Env) {
  const token = /^Bearer (.+)$/.exec(request.headers.get("Authorization") ?? "")?.[1] ?? "";
  if (!env.ADMIN_TOKEN || !sameString(token, env.ADMIN_TOKEN)) throw new HttpError(401, "admin_only");
}

// ---------------------------------------------------------------- helpers

async function listAll(env: Env, prefix: string): Promise<R2Object[]> {
  const out: R2Object[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.BUCKET.list({ prefix, cursor, include: ["customMetadata", "httpMetadata"] });
    out.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return out;
}

/** A pending footage key only: what our PC may fetch, mark stored and delete. */
const keyParam = (url: URL) => {
  const key = url.searchParams.get("key") ?? "";
  if (!PENDING_KEY.test(key)) throw new HttpError(400, "bad_key");
  return key;
};

/** A key a running upload may write to: pending footage or a shared file. */
const uploadKeyParam = (url: URL) => {
  const key = url.searchParams.get("key") ?? "";
  if (!PENDING_KEY.test(key) && !SHARED_KEY.test(key)) throw new HttpError(400, "bad_key");
  return key;
};

const keyFromBody = (key: unknown) => uploadKeyParam(new URL(`https://x/?key=${encodeURIComponent(String(key ?? ""))}`));

/** PostgREST with the caller's own token, so RLS and the table trigger decide. */
async function rest(env: Env, who: Caller, path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${who.jwt}`,
      apikey: env.SUPABASE_KEY,
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

type SharedRow = {
  id: string;
  client_id: string;
  project_id: string | null;
  storage_key: string;
  name: string;
  content_type: string;
  size_bytes: number;
  sender_role: "admin" | "client";
  created_at: string;
  stored_at: string | null;
};

const SHARED_COLUMNS = "id,client_id,project_id,storage_key,name,content_type,size_bytes,sender_role,created_at,stored_at";

/** Download links live this long; the portal re-asks before they run out. */
const LINK_TTL = 3600;

async function linkSignature(env: Env, key: string, exp: number): Promise<string> {
  return hmac(env.TOKEN_SECRET, `get\n${key}\n${exp}`);
}

function describe(obj: R2Object, status: "prijato" | "ulozeno") {
  const m = obj.customMetadata ?? {};
  return {
    key: obj.key,
    name: m.name ? decodeURIComponent(m.name) : obj.key.split("/").pop(),
    size: Number(m.size ?? obj.size),
    cardId: m.cardId || null,
    uploadedAt: m.uploadedAt ?? obj.uploaded.toISOString(),
    storedAt: m.storedAt ?? null,
    status,
  };
}

// ---------------------------------------------------------------- routes

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === "/health") return json({ ok: true });

  // Start an upload: who, where, what. Returns the key, the R2 upload id and its token.
  if (path === "/u/start" && request.method === "POST") {
    const who = await caller(request, env);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const name = String(body.name ?? "").slice(0, 300);
    const size = Number(body.size);
    const type = String(body.type ?? "").slice(0, 100);
    if (!name || !Number.isFinite(size) || size < 0) throw new HttpError(400, "bad_file");
    if (!isAllowedUpload(name, type)) throw new HttpError(415, "not_video_or_photo");
    if (size > MAX_FILE_BYTES) throw new HttpError(413, "file_too_big");
    const { card } = await checkClient(env, who, body.clientId, body.cardId ?? null);

    const pending = (await listAll(env, "in/")).reduce((sum, o) => sum + o.size, 0);
    if (pending + size > MAX_PENDING_BYTES) throw new HttpError(507, "storage_full");

    const rand = b64url(crypto.getRandomValues(new Uint8Array(6)).buffer).slice(0, 8).toLowerCase();
    const key = uploadKey(String(body.clientId), card?.id ?? null, name, new Date(), rand.replace(/[^a-z0-9]/g, "x"));
    const upload = await env.BUCKET.createMultipartUpload(key, {
      httpMetadata: { contentType: type || "application/octet-stream" },
      customMetadata: {
        name: encodeURIComponent(name),
        size: String(size),
        clientId: String(body.clientId),
        cardId: card?.id ?? "",
        cardTitle: card ? encodeURIComponent(card.title) : "",
        uploadedBy: who.userId,
        uploadedAt: new Date().toISOString(),
      },
    });
    return json({ key, uploadId: upload.uploadId, partSize: PART_SIZE, token: await uploadToken(env, key, upload.uploadId) });
  }

  // One part of the file. Retried by the browser on failure; R2 keeps the last copy of a part number.
  if (path === "/u/part" && request.method === "PUT") {
    const key = uploadKeyParam(url);
    const uploadId = url.searchParams.get("uploadId") ?? "";
    const n = Number(url.searchParams.get("n"));
    await checkUploadToken(env, request.headers.get("X-Upload-Token"), key, uploadId);
    if (!Number.isInteger(n) || n < 1 || n > 10000) throw new HttpError(400, "bad_part");
    if (!request.body) throw new HttpError(400, "empty_part");
    const part = await env.BUCKET.resumeMultipartUpload(key, uploadId).uploadPart(n, request.body);
    return json({ partNumber: part.partNumber, etag: part.etag });
  }

  if (path === "/u/complete" && request.method === "POST") {
    const body = (await request.json().catch(() => ({}))) as {
      key?: string;
      uploadId?: string;
      parts?: R2UploadedPart[];
    };
    const key = keyFromBody(body.key);
    const uploadId = body.uploadId ?? "";
    await checkUploadToken(env, request.headers.get("X-Upload-Token"), key, uploadId);
    const shared = SHARED_KEY.test(key);
    // A shared file becomes a portal_files row. From the portal it is written
    // with the uploader's own token, so ask for the session before R2 assembles
    // anything; the portal MCP (admin token) writes the row itself afterwards.
    const asAdmin = shared && (await isMyve(request, env));
    const who = shared && !asAdmin ? await caller(request, env) : null;
    const parts = (body.parts ?? [])
      .filter((p) => Number.isInteger(p?.partNumber) && typeof p?.etag === "string")
      .sort((a, b) => a.partNumber - b.partNumber);
    if (!parts.length) throw new HttpError(400, "no_parts");
    const completed = await env.BUCKET.resumeMultipartUpload(key, uploadId).complete(parts);
    // R2 hands back the completed object WITHOUT its custom / HTTP metadata
    // (seen live 2026-12-11: every shared file failed with client_id = null).
    // head() returns the stored object with everything set at createMultipartUpload.
    const obj = (await env.BUCKET.head(key)) ?? completed;
    const declared = Number(obj.customMetadata?.size);
    if (Number.isFinite(declared) && declared !== obj.size) {
      await env.BUCKET.delete(key);
      throw new HttpError(422, "size_mismatch");
    }
    if (!shared) return json(describe(obj, "prijato"));
    if (asAdmin) {
      const meta = obj.customMetadata ?? {};
      return json({
        size: obj.size,
        clientId: meta.clientId,
        projectId: meta.projectId || null,
        name: meta.name ? decodeURIComponent(meta.name) : key.split("/").pop(),
        contentType: obj.httpMetadata?.contentType || "application/octet-stream",
      });
    }
    if (!who) throw new HttpError(401, "no_session");

    const m = obj.customMetadata ?? {};
    const res = await rest(env, who, `portal_files?select=${SHARED_COLUMNS}`, {
      method: "POST",
      headers: { Prefer: "return=representation" },
      body: JSON.stringify({
        client_id: m.clientId,
        project_id: m.projectId || null,
        storage_key: key,
        name: m.name ? decodeURIComponent(m.name) : key.split("/").pop(),
        content_type: obj.httpMetadata?.contentType || "application/octet-stream",
        size_bytes: obj.size,
        // Overwritten by the table's trigger from the caller; sent only because the column is required.
        sender_role: "client",
      }),
    });
    if (!res.ok) {
      // No row, no file: an object nobody can see would only cost storage.
      await env.BUCKET.delete(key);
      throw new HttpError(res.status === 401 || res.status === 403 ? 403 : 502, "not_saved");
    }
    const [row] = (await res.json()) as SharedRow[];
    return json({ file: row });
  }

  if (path === "/u/abort" && request.method === "POST") {
    const body = (await request.json().catch(() => ({}))) as { key?: string; uploadId?: string };
    const key = keyFromBody(body.key);
    await checkUploadToken(env, request.headers.get("X-Upload-Token"), key, body.uploadId ?? "");
    await env.BUCKET.resumeMultipartUpload(key, body.uploadId ?? "").abort();
    return json({ ok: true });
  }

  // What this client uploaded: waiting in R2 ("prijato") or already saved on our PC ("ulozeno").
  if (path === "/files" && request.method === "GET") {
    const who = await caller(request, env);
    const clientId = url.searchParams.get("clientId");
    await checkClient(env, who, clientId, null);
    const [waiting, saved] = await Promise.all([
      listAll(env, `in/${clientId}/`),
      listAll(env, `done/${clientId}/`),
    ]);
    const files = [...waiting.map((o) => describe(o, "prijato")), ...saved.map((o) => describe(o, "ulozeno"))].sort(
      (a, b) => b.uploadedAt.localeCompare(a.uploadedAt),
    );
    return json({ files });
  }

  // ---- Soubory: shared files

  if (path === "/f/start" && request.method === "POST") {
    const who = await caller(request, env);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const name = String(body.name ?? "").trim().slice(0, 300);
    const size = Number(body.size);
    const type = String(body.type ?? "").slice(0, 100);
    if (!name || !Number.isFinite(size) || size < 0) throw new HttpError(400, "bad_file");
    if (!isAllowedSharedFile(name)) throw new HttpError(415, "file_type_not_allowed");
    if (size > MAX_FILE_BYTES) throw new HttpError(413, "file_too_big");
    const { client } = await checkClient(env, who, body.clientId, null);
    let projectId = "";
    if (body.projectId != null) {
      if (!isUuid(body.projectId)) throw new HttpError(400, "bad_project");
      const project = await visible<{ id: string }>(
        env,
        who,
        `portal_projects?id=eq.${body.projectId}&client_id=eq.${client.id}&select=id`,
      );
      if (!project) throw new HttpError(403, "not_your_project");
      projectId = project.id;
    }

    const stored = (await listAll(env, "files/")).reduce((sum, o) => sum + o.size, 0);
    if (stored + size > MAX_SHARED_TOTAL_BYTES) throw new HttpError(507, "storage_full");

    const rand = b64url(crypto.getRandomValues(new Uint8Array(6)).buffer).slice(0, 8).toLowerCase();
    const key = sharedFileKey(client.id, name, new Date(), rand.replace(/[^a-z0-9]/g, "x"));
    const upload = await env.BUCKET.createMultipartUpload(key, {
      httpMetadata: { contentType: type || "application/octet-stream" },
      customMetadata: {
        name: encodeURIComponent(name),
        size: String(size),
        clientId: client.id,
        projectId,
        uploadedBy: who.userId,
        uploadedAt: new Date().toISOString(),
      },
    });
    return json({ key, uploadId: upload.uploadId, partSize: PART_SIZE, token: await uploadToken(env, key, upload.uploadId) });
  }

  if (path === "/f/link" && request.method === "POST") {
    const who = await caller(request, env);
    const body = (await request.json().catch(() => ({}))) as { fileId?: unknown };
    if (!isUuid(body.fileId)) throw new HttpError(400, "bad_file");
    // Through RLS with the caller's token: another client's file is simply not there.
    const row = await visible<SharedRow>(env, who, `portal_files?id=eq.${body.fileId}&select=${SHARED_COLUMNS}`);
    if (!row || !SHARED_KEY.test(row.storage_key)) throw new HttpError(404, "file_gone");
    if (row.stored_at) throw new HttpError(410, "saved_by_myve");
    const exp = Math.floor(Date.now() / 1000) + LINK_TTL;
    const sig = await linkSignature(env, row.storage_key, exp);
    const link = new URL("/f/get", url.origin);
    link.searchParams.set("key", row.storage_key);
    link.searchParams.set("exp", String(exp));
    link.searchParams.set("sig", sig);
    return json({ url: link.toString(), expiresAt: exp * 1000 });
  }

  if (path === "/f/get" && (request.method === "GET" || request.method === "HEAD")) {
    const key = url.searchParams.get("key") ?? "";
    const exp = Number(url.searchParams.get("exp"));
    const sig = url.searchParams.get("sig") ?? "";
    if (!SHARED_KEY.test(key)) throw new HttpError(400, "bad_key");
    if (!Number.isFinite(exp) || exp < Date.now() / 1000) throw new HttpError(403, "link_expired");
    if (!sameString(sig, await linkSignature(env, key, exp))) throw new HttpError(403, "bad_link");

    const obj = await env.BUCKET.get(key, { range: request.headers });
    if (!obj) throw new HttpError(404, "file_gone");
    const name = obj.customMetadata?.name ? decodeURIComponent(obj.customMetadata.name) : key.split("/").pop() ?? "soubor";
    const headers = new Headers({
      "Content-Type": obj.httpMetadata?.contentType || "application/octet-stream",
      "Content-Disposition": attachmentDisposition(name),
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      // Never rendered as a page from this origin, whatever the file claims to be.
      "Content-Security-Policy": "sandbox; default-src 'none'",
      ETag: obj.httpEtag,
    });
    const range = (obj as R2ObjectBody & { range?: { offset?: number; length?: number } }).range;
    if (range && request.headers.has("Range")) {
      const offset = range.offset ?? 0;
      const length = range.length ?? obj.size - offset;
      headers.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${obj.size}`);
      headers.set("Content-Length", String(length));
      return new Response(request.method === "HEAD" ? null : obj.body, { status: 206, headers });
    }
    headers.set("Content-Length", String(obj.size));
    return new Response(request.method === "HEAD" ? null : obj.body, { headers });
  }

  if (path === "/f/delete" && request.method === "POST") {
    const who = await caller(request, env);
    const body = (await request.json().catch(() => ({}))) as { fileId?: unknown };
    if (!isUuid(body.fileId)) throw new HttpError(400, "bad_file");
    // RLS decides: MYVE deletes any file, a client only its own uploads.
    const res = await rest(env, who, `portal_files?id=eq.${body.fileId}&select=storage_key`, {
      method: "DELETE",
      headers: { Prefer: "return=representation" },
    });
    if (!res.ok) throw new HttpError(502, "supabase");
    const rows = (await res.json()) as { storage_key: string }[];
    if (!rows.length) throw new HttpError(403, "cannot_delete");
    if (SHARED_KEY.test(rows[0].storage_key)) await env.BUCKET.delete(rows[0].storage_key);
    return json({ ok: true });
  }

  // ---- Soubory, MYVE side (portal MCP and our PC, admin token)

  // MYVE shares a file with a client (portal MCP share_file).
  if (path === "/admin/f/start" && request.method === "POST") {
    await checkMyve(request, env);
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const name = String(body.name ?? "").trim().slice(0, 300);
    const size = Number(body.size);
    const type = String(body.type ?? "").slice(0, 100);
    if (!isUuid(body.clientId)) throw new HttpError(400, "bad_client");
    if (body.projectId != null && !isUuid(body.projectId)) throw new HttpError(400, "bad_project");
    if (!name || !Number.isFinite(size) || size < 0) throw new HttpError(400, "bad_file");
    if (!isAllowedSharedFile(name)) throw new HttpError(415, "file_type_not_allowed");
    if (size > MAX_FILE_BYTES) throw new HttpError(413, "file_too_big");
    const stored = (await listAll(env, "files/")).reduce((sum, o) => sum + o.size, 0);
    if (stored + size > MAX_SHARED_TOTAL_BYTES) throw new HttpError(507, "storage_full");
    const rand = b64url(crypto.getRandomValues(new Uint8Array(6)).buffer).slice(0, 8).toLowerCase();
    const key = sharedFileKey(String(body.clientId), name, new Date(), rand.replace(/[^a-z0-9]/g, "x"));
    const upload = await env.BUCKET.createMultipartUpload(key, {
      httpMetadata: { contentType: type || "application/octet-stream" },
      customMetadata: {
        name: encodeURIComponent(name),
        size: String(size),
        clientId: String(body.clientId),
        projectId: body.projectId ? String(body.projectId) : "",
        uploadedBy: "myve",
        uploadedAt: new Date().toISOString(),
      },
    });
    return json({ key, uploadId: upload.uploadId, partSize: PART_SIZE, token: await uploadToken(env, key, upload.uploadId) });
  }

  // The bytes of a shared file go: our PC saved a client upload, or the file was deleted.
  if (path === "/admin/shared-delete" && request.method === "POST") {
    await checkMyve(request, env);
    const body = (await request.json().catch(() => ({}))) as { key?: unknown; size?: unknown };
    const key = String(body.key ?? "");
    if (!SHARED_KEY.test(key)) throw new HttpError(400, "bad_key");
    const head = await env.BUCKET.head(key);
    if (!head) return json({ ok: true, already: true });
    if (body.size != null && Number(body.size) !== head.size) throw new HttpError(409, "size_differs");
    await env.BUCKET.delete(key);
    return json({ ok: true });
  }

  // ---- our PC only
  if (path === "/admin/pending" && request.method === "GET") {
    checkAdmin(request, env);
    const objects = await listAll(env, "in/");
    return json({
      files: objects.map((o) => ({
        ...describe(o, "prijato"),
        r2Size: o.size,
        clientId: o.customMetadata?.clientId ?? null,
        cardTitle: o.customMetadata?.cardTitle ? decodeURIComponent(o.customMetadata.cardTitle) : null,
      })),
    });
  }

  if (path === "/admin/object" && request.method === "GET") {
    checkAdmin(request, env);
    // Pending footage, or a client's shared upload our PC pulls (Soubory).
    const obj = await env.BUCKET.get(uploadKeyParam(url));
    if (!obj) throw new HttpError(404, "gone");
    return new Response(obj.body, {
      headers: { "Content-Length": String(obj.size), "Content-Type": "application/octet-stream" },
    });
  }

  if (path === "/admin/stored" && request.method === "POST") {
    checkAdmin(request, env);
    const body = (await request.json().catch(() => ({}))) as { key?: string; sha256?: string; size?: number };
    const key = keyParam(new URL(`https://x/?key=${encodeURIComponent(body.key ?? "")}`));
    const head = await env.BUCKET.head(key);
    if (!head) return json({ ok: true, already: true });
    if (body.size !== head.size) throw new HttpError(409, "size_differs");
    await env.BUCKET.put(doneKey(key), "", {
      customMetadata: {
        ...head.customMetadata,
        storedAt: new Date().toISOString(),
        sha256: String(body.sha256 ?? "").slice(0, 64),
      },
    });
    await env.BUCKET.delete(key);
    return json({ ok: true });
  }

  throw new HttpError(404, "not_found");
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const headers = cors(request);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    try {
      const res = await route(request, env);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.code }, err.status, headers);
      console.error("upload worker", err);
      return json({ error: "server" }, 500, headers);
    }
  },
};
