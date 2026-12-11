/**
 * Soubory (2026-12-11): the upload Worker's shared-file routes against a fake
 * R2 bucket and a fake Supabase. Every one of these fails on the Worker before
 * Soubory (no /f/* routes, files/ keys refused by /u/part).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import worker, { type Env } from "../../workers/upload/src/index";
import { MAX_FILE_BYTES } from "@/portal/lib/uploadRules";

const CLIENT = "8487b9d4-eda7-48b1-a4cf-2ffa27481a88";
const OTHER = "16a7aedf-098a-4280-b102-20892e9f0de1";
const FILE_ID = "0b1c2d3e-0000-4000-8000-000000000002";
const SUPABASE = "https://db.test";
const BASE = "https://myve-upload.test";

// ---------------------------------------------------------------- fake R2

type Stored = { body: Uint8Array; customMetadata: Record<string, string>; contentType?: string };

function fakeBucket() {
  const objects = new Map<string, Stored>();
  const uploads = new Map<string, { key: string; parts: Map<number, Uint8Array>; meta: Record<string, string>; type?: string }>();
  const describe = (key: string, o: Stored) => ({
    key,
    size: o.body.length,
    uploaded: new Date("2026-12-11T10:00:00Z"),
    customMetadata: o.customMetadata,
    httpMetadata: { contentType: o.contentType },
    httpEtag: '"etag"',
  });
  const bucket = {
    objects,
    async createMultipartUpload(key: string, opts: { customMetadata: Record<string, string>; httpMetadata?: { contentType?: string } }) {
      const uploadId = `up-${uploads.size + 1}`;
      uploads.set(uploadId, { key, parts: new Map(), meta: opts.customMetadata, type: opts.httpMetadata?.contentType });
      return { uploadId };
    },
    resumeMultipartUpload(key: string, uploadId: string) {
      const up = uploads.get(uploadId);
      return {
        async uploadPart(n: number, body: ReadableStream | ArrayBuffer | string) {
          const bytes = new Uint8Array(await new Response(body as BodyInit).arrayBuffer());
          up!.parts.set(n, bytes);
          return { partNumber: n, etag: `e${n}` };
        },
        async complete(parts: { partNumber: number }[]) {
          const chunks = parts.map((p) => up!.parts.get(p.partNumber)!);
          const body = new Uint8Array(chunks.reduce((a, c) => a + c.length, 0));
          let at = 0;
          for (const c of chunks) {
            body.set(c, at);
            at += c.length;
          }
          const stored = { body, customMetadata: up!.meta, contentType: up!.type };
          objects.set(key, stored);
          // Like real R2 (seen live 2026-12-11): the object complete() hands back
          // carries no custom or HTTP metadata; only head()/get()/list() do.
          const { customMetadata: _c, httpMetadata: _h, ...bare } = describe(key, stored);
          return bare;
        },
        async abort() {
          uploads.delete(uploadId);
        },
      };
    },
    async get(key: string) {
      const o = objects.get(key);
      if (!o) return null;
      // jsdom's Blob has no stream(); a Response body is the same ReadableStream R2 hands out.
      return { ...describe(key, o), body: new Response(o.body).body };
    },
    async head(key: string) {
      const o = objects.get(key);
      return o ? describe(key, o) : null;
    },
    async put(key: string, body: string, opts: { customMetadata: Record<string, string> }) {
      objects.set(key, { body: new TextEncoder().encode(body), customMetadata: opts.customMetadata });
    },
    async delete(key: string) {
      objects.delete(key);
    },
    async list({ prefix }: { prefix: string }) {
      return {
        objects: [...objects.entries()].filter(([k]) => k.startsWith(prefix)).map(([k, o]) => describe(k, o)),
        truncated: false,
      };
    },
  };
  return bucket;
}

// ---------------------------------------------------------------- fake Supabase

type Db = {
  /** Which client ids the bearer may see through RLS. */
  visibleClients: string[];
  /** portal_files rows the bearer may see. */
  visibleFiles: { id: string; storage_key: string; name: string }[];
  insertStatus: number;
  deleteReturns: { storage_key: string }[];
  inserted: Record<string, unknown>[];
};

let db: Db;
let bucket: ReturnType<typeof fakeBucket>;
let env: Env;

function supabaseFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input));
  const auth = new Headers(init?.headers).get("Authorization");
  if (url.pathname === "/auth/v1/user") {
    return Promise.resolve(
      auth === "Bearer jwt"
        ? Response.json({ id: "214327ae-d50f-4905-8acd-8b1578747f85" })
        : new Response("{}", { status: 401 }),
    );
  }
  const table = url.pathname.replace("/rest/v1/", "");
  const method = init?.method ?? "GET";
  if (table === "portal_clients") {
    const id = url.searchParams.get("id")?.replace("eq.", "");
    return Promise.resolve(Response.json(db.visibleClients.includes(id ?? "") ? [{ id, name: "Demo" }] : []));
  }
  if (table === "portal_files" && method === "GET") {
    const id = url.searchParams.get("id")?.replace("eq.", "");
    return Promise.resolve(Response.json(db.visibleFiles.filter((f) => f.id === id)));
  }
  if (table === "portal_files" && method === "POST") {
    const row = JSON.parse(String(init?.body));
    db.inserted.push(row);
    if (db.insertStatus !== 201) return Promise.resolve(new Response("{}", { status: db.insertStatus }));
    return Promise.resolve(Response.json([{ id: FILE_ID, ...row, sender_role: "client" }], { status: 201 }));
  }
  if (table === "portal_files" && method === "DELETE") {
    return Promise.resolve(Response.json(db.deleteReturns));
  }
  return Promise.resolve(new Response("not mocked", { status: 500 }));
}

const call = (path: string, init: RequestInit = {}) =>
  worker.fetch(new Request(`${BASE}${path}`, init), env as Env);

const session = { Authorization: "Bearer jwt", "Content-Type": "application/json" };

beforeEach(() => {
  db = { visibleClients: [CLIENT], visibleFiles: [], insertStatus: 201, deleteReturns: [], inserted: [] };
  bucket = fakeBucket();
  env = {
    BUCKET: bucket as unknown as Env["BUCKET"],
    SUPABASE_URL: SUPABASE,
    SUPABASE_KEY: "publishable",
    TOKEN_SECRET: "secret",
    ADMIN_TOKEN: "admin",
  };
  vi.stubGlobal("fetch", vi.fn(supabaseFetch));
});

afterEach(() => vi.unstubAllGlobals());

async function uploadWhole(name: string, bytes: string) {
  const start = await call("/f/start", {
    method: "POST",
    headers: session,
    body: JSON.stringify({ clientId: CLIENT, name, size: bytes.length, type: "application/pdf" }),
  });
  expect(start.status).toBe(200);
  const s = (await start.json()) as { key: string; uploadId: string; token: string };
  const q = `key=${encodeURIComponent(s.key)}&uploadId=${s.uploadId}`;
  const part = await call(`/u/part?${q}&n=1`, { method: "PUT", headers: { "X-Upload-Token": s.token }, body: bytes });
  expect(part.status).toBe(200);
  const done = await call("/u/complete", {
    method: "POST",
    headers: { ...session, "X-Upload-Token": s.token },
    body: JSON.stringify({ key: s.key, uploadId: s.uploadId, parts: [await part.json()] }),
  });
  return { start: s, done };
}

describe("Soubory upload through the Worker", () => {
  it("stores the file in the client's own files/ folder and writes the row with the uploader's token", async () => {
    const { start, done } = await uploadWhole("Smlouva – Tupý.pdf", "%PDF-1.7 hello");
    expect(start.key).toMatch(new RegExp(`^files/${CLIENT}/\\d{8}-\\d{6}-[a-z0-9x]{8}-Smlouva-Tupy\\.pdf$`));
    expect(done.status).toBe(200);
    const row = db.inserted[0];
    expect(row).toMatchObject({ client_id: CLIENT, storage_key: start.key, name: "Smlouva – Tupý.pdf", size_bytes: 14 });
    // The size is what R2 assembled, the key the Worker chose: nothing from the browser is trusted for them.
    expect(bucket.objects.has(start.key)).toBe(true);
    // The insert went to Supabase with the caller's own token (RLS + trigger), never a service key.
    const insertCall = vi.mocked(fetch).mock.calls.find(([u, i]) => String(u).includes("portal_files") && i?.method === "POST");
    expect(new Headers(insertCall?.[1]?.headers).get("Authorization")).toBe("Bearer jwt");
  });

  it("deletes the bytes again when Supabase refuses the row", async () => {
    db.insertStatus = 403;
    const { start, done } = await uploadWhole("a.pdf", "x");
    expect(done.status).toBe(403);
    expect(bucket.objects.has(start.key)).toBe(false);
  });

  it("refuses a client it cannot see, a type that could run, and a file over 4 GB", async () => {
    const body = (over: Record<string, unknown>) =>
      JSON.stringify({ clientId: CLIENT, name: "a.pdf", size: 1, type: "", ...over });
    expect((await call("/f/start", { method: "POST", headers: session, body: body({ clientId: OTHER }) })).status).toBe(403);
    for (const name of ["setup.exe", "page.html", "logo.svg", "app.apk", "x.js"]) {
      const res = await call("/f/start", { method: "POST", headers: session, body: body({ name }) });
      expect(res.status, name).toBe(415);
    }
    const big = await call("/f/start", { method: "POST", headers: session, body: body({ size: MAX_FILE_BYTES + 1 }) });
    expect(big.status).toBe(413);
    const noSession = await call("/f/start", { method: "POST", body: body({}) });
    expect(noSession.status).toBe(401);
  });

  it("needs the session to complete a shared file (a stolen upload token alone is not enough)", async () => {
    const start = (await (
      await call("/f/start", {
        method: "POST",
        headers: session,
        body: JSON.stringify({ clientId: CLIENT, name: "a.pdf", size: 1, type: "" }),
      })
    ).json()) as { key: string; uploadId: string; token: string };
    const res = await call("/u/complete", {
      method: "POST",
      headers: { "X-Upload-Token": start.token, "Content-Type": "application/json" },
      body: JSON.stringify({ key: start.key, uploadId: start.uploadId, parts: [{ partNumber: 1, etag: "e1" }] }),
    });
    expect(res.status).toBe(401);
    expect(db.inserted).toHaveLength(0);
  });
});

describe("Soubory download links", () => {
  const KEY = `files/${CLIENT}/20261211-100000-abcd1234-Smlouva.pdf`;

  beforeEach(() => {
    bucket.objects.set(KEY, {
      body: new TextEncoder().encode("%PDF"),
      customMetadata: { name: encodeURIComponent("Smlouva – Tupý.pdf") },
      contentType: "application/pdf",
    });
  });

  async function link(): Promise<Response> {
    return call("/f/link", { method: "POST", headers: session, body: JSON.stringify({ fileId: FILE_ID }) });
  }

  it("gives no link for a file RLS hides (another client's)", async () => {
    expect((await link()).status).toBe(404);
  });

  it("signs a link the browser saves as an attachment under its Czech name, never rendered", async () => {
    db.visibleFiles = [{ id: FILE_ID, storage_key: KEY, name: "Smlouva – Tupý.pdf" }];
    const { url } = (await (await link()).json()) as { url: string };
    const res = await worker.fetch(new Request(url), env);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe(
      `attachment; filename="Smlouva _ Tupy.pdf"; filename*=UTF-8''Smlouva%20%E2%80%93%20Tup%C3%BD.pdf`,
    );
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Security-Policy")).toContain("sandbox");
    expect(await res.text()).toBe("%PDF");
  });

  it("refuses a link with a changed key, a forged signature or past its time", async () => {
    db.visibleFiles = [{ id: FILE_ID, storage_key: KEY, name: "a.pdf" }];
    const { url } = (await (await link()).json()) as { url: string };
    const other = new URL(url);
    other.searchParams.set("key", `files/${OTHER}/20261211-100000-abcd1234-Smlouva.pdf`);
    expect((await worker.fetch(new Request(other), env)).status).toBe(403);
    const forged = new URL(url);
    forged.searchParams.set("sig", "AAAA");
    expect((await worker.fetch(new Request(forged), env)).status).toBe(403);
    const old = new URL(url);
    old.searchParams.set("exp", "1000");
    expect((await worker.fetch(new Request(old), env)).status).toBe(403);
  });

  it("never serves the PC's pending footage through a download link", async () => {
    const res = await call(`/f/get?key=${encodeURIComponent(`in/${CLIENT}/obecne/x.mov`)}&exp=9999999999&sig=x`);
    expect(res.status).toBe(400);
  });

  it("keeps shared files out of the PC's routes, so footage sync can never delete them", async () => {
    const res = await call("/admin/stored", {
      method: "POST",
      headers: { Authorization: "Bearer admin", "Content-Type": "application/json" },
      body: JSON.stringify({ key: KEY, size: 4 }),
    });
    expect(res.status).toBe(400);
    expect(bucket.objects.has(KEY)).toBe(true);
  });
});

describe("Soubory from MYVE's side (portal MCP + our PC, admin token)", () => {
  const admin = { Authorization: "Bearer admin", "Content-Type": "application/json" };

  it("shares a file as MYVE: start + complete with the admin token, no user session, no row written by the Worker", async () => {
    const start = await call("/admin/f/start", {
      method: "POST",
      headers: admin,
      body: JSON.stringify({ clientId: CLIENT, name: "Smlouva.pdf", size: 4, type: "application/pdf" }),
    });
    expect(start.status).toBe(200);
    const s = (await start.json()) as { key: string; uploadId: string; token: string };
    expect(s.key.startsWith(`files/${CLIENT}/`)).toBe(true);
    const q = `key=${encodeURIComponent(s.key)}&uploadId=${s.uploadId}`;
    const part = await call(`/u/part?${q}&n=1`, { method: "PUT", headers: { "X-Upload-Token": s.token }, body: "%PDF" });
    const done = await call("/u/complete", {
      method: "POST",
      headers: { ...admin, "X-Upload-Token": s.token },
      body: JSON.stringify({ key: s.key, uploadId: s.uploadId, parts: [await part.json()] }),
    });
    expect(done.status).toBe(200);
    expect(await done.json()).toMatchObject({ size: 4, clientId: CLIENT, name: "Smlouva.pdf", contentType: "application/pdf" });
    // The portal MCP writes the row with the service role; the Worker never does on this path.
    expect(db.inserted).toHaveLength(0);
  });

  it("accepts the portal MCP's service role (Supabase confirms it), refuses a key Supabase rejects", async () => {
    const service = "s".repeat(60);
    vi.mocked(fetch).mockImplementation(async (input, init) => {
      if (String(input).includes("/auth/v1/admin/users")) {
        const ok = new Headers(init?.headers).get("Authorization") === `Bearer ${service}`;
        return new Response("{}", { status: ok ? 200 : 401 });
      }
      return supabaseFetch(input as RequestInfo, init);
    });
    const body = JSON.stringify({ clientId: CLIENT, name: "a.pdf", size: 1 });
    const ok = await call("/admin/f/start", { method: "POST", headers: { Authorization: `Bearer ${service}` }, body });
    expect(ok.status).toBe(200);
    const bad = await call("/admin/f/start", { method: "POST", headers: { Authorization: `Bearer ${"x".repeat(60)}` }, body });
    expect(bad.status).toBe(401);
    // The PC's own routes stay on the PC's token only.
    const pending = await call("/admin/pending", { headers: { Authorization: `Bearer ${service}` } });
    expect(pending.status).toBe(401);
  });

  it("refuses the MYVE start without the admin token", async () => {
    const res = await call("/admin/f/start", {
      method: "POST",
      headers: session,
      body: JSON.stringify({ clientId: CLIENT, name: "a.pdf", size: 1 }),
    });
    expect(res.status).toBe(401);
  });

  it("lets our PC download a client's shared upload and then delete it from R2 (size checked)", async () => {
    const key = `files/${CLIENT}/20261211-100000-abcd1234-video.mov`;
    bucket.objects.set(key, { body: new Uint8Array([1, 2, 3]), customMetadata: {} });
    const got = await call(`/admin/object?key=${encodeURIComponent(key)}`, { headers: { Authorization: "Bearer admin" } });
    expect(got.status).toBe(200);
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));

    const wrong = await call("/admin/shared-delete", { method: "POST", headers: admin, body: JSON.stringify({ key, size: 99 }) });
    expect(wrong.status).toBe(409);
    expect(bucket.objects.has(key)).toBe(true);

    const ok = await call("/admin/shared-delete", { method: "POST", headers: admin, body: JSON.stringify({ key, size: 3 }) });
    expect(ok.status).toBe(200);
    expect(bucket.objects.has(key)).toBe(false);
  });

  it("never deletes pending footage through the shared-file route", async () => {
    const key = `in/${CLIENT}/obecne/x.mov`;
    bucket.objects.set(key, { body: new Uint8Array([1]), customMetadata: {} });
    const res = await call("/admin/shared-delete", { method: "POST", headers: admin, body: JSON.stringify({ key }) });
    expect(res.status).toBe(400);
    expect(bucket.objects.has(key)).toBe(true);
  });

  it("gives no download link for a client upload already moved to our PC", async () => {
    db.visibleFiles = [
      { id: FILE_ID, storage_key: `files/${CLIENT}/x.pdf`, name: "x.pdf", stored_at: "2026-12-11T10:00:00Z" } as never,
    ];
    const res = await call("/f/link", { method: "POST", headers: session, body: JSON.stringify({ fileId: FILE_ID }) });
    expect(res.status).toBe(410);
  });
});

describe("Soubory delete", () => {
  const KEY = `files/${CLIENT}/20261211-100000-abcd1234-a.pdf`;
  beforeEach(() => bucket.objects.set(KEY, { body: new Uint8Array([1]), customMetadata: {} }));
  const del = () => call("/f/delete", { method: "POST", headers: session, body: JSON.stringify({ fileId: FILE_ID }) });

  it("keeps the bytes when RLS deletes no row (a client deleting MYVE's file)", async () => {
    db.deleteReturns = [];
    expect((await del()).status).toBe(403);
    expect(bucket.objects.has(KEY)).toBe(true);
  });

  it("removes the bytes after the row is gone", async () => {
    db.deleteReturns = [{ storage_key: KEY }];
    expect((await del()).status).toBe(200);
    expect(bucket.objects.has(KEY)).toBe(false);
  });
});
