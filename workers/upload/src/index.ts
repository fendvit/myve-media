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
  PART_SIZE,
  doneKey,
  isAllowedUpload,
  isUuid,
  uploadKey,
} from "../../../src/portal/lib/uploadRules";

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
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Upload-Token",
    "Access-Control-Expose-Headers": "ETag",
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

const keyParam = (url: URL) => {
  const key = url.searchParams.get("key") ?? "";
  if (!/^in\/[0-9a-f-]{36}\/[0-9a-z-]+\/[^/]+$/.test(key)) throw new HttpError(400, "bad_key");
  return key;
};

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
    const key = keyParam(url);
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
    const key = keyParam(new URL(`https://x/?key=${encodeURIComponent(body.key ?? "")}`));
    const uploadId = body.uploadId ?? "";
    await checkUploadToken(env, request.headers.get("X-Upload-Token"), key, uploadId);
    const parts = (body.parts ?? [])
      .filter((p) => Number.isInteger(p?.partNumber) && typeof p?.etag === "string")
      .sort((a, b) => a.partNumber - b.partNumber);
    if (!parts.length) throw new HttpError(400, "no_parts");
    const obj = await env.BUCKET.resumeMultipartUpload(key, uploadId).complete(parts);
    const declared = Number(obj.customMetadata?.size);
    if (Number.isFinite(declared) && declared !== obj.size) {
      await env.BUCKET.delete(key);
      throw new HttpError(422, "size_mismatch");
    }
    return json(describe(obj, "prijato"));
  }

  if (path === "/u/abort" && request.method === "POST") {
    const body = (await request.json().catch(() => ({}))) as { key?: string; uploadId?: string };
    const key = keyParam(new URL(`https://x/?key=${encodeURIComponent(body.key ?? "")}`));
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
    const obj = await env.BUCKET.get(keyParam(url));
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
