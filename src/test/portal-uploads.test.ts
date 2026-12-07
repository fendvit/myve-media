import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  MAX_FILE_BYTES,
  PART_SIZE,
  doneKey,
  formatBytes,
  isAllowedUpload,
  isUuid,
  partCount,
  partRange,
  safeFileName,
  uploadKey,
} from "@/portal/lib/uploadRules";

vi.mock("@/portal/lib/db", () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: { access_token: "jwt" } } }) } },
}));

import {
  UploadError,
  __setPartTransport,
  fetchTransport,
  retryDelay,
  uploadFile,
  UPLOAD_BASE,
} from "@/portal/lib/uploads";
import { __resetQueue, rejectReason } from "@/portal/lib/uploadQueue";

const CLIENT = "f638a530-0000-4000-8000-000000000001";
const CARD = "0b1c2d3e-0000-4000-8000-000000000002";

describe("upload rules (shared by portal and Worker)", () => {
  it("splits a file into equal 16 MB parts with a shorter last one", () => {
    const size = PART_SIZE * 2 + 5;
    expect(partCount(size)).toBe(3);
    expect(partRange(1, size)).toEqual([0, PART_SIZE]);
    expect(partRange(3, size)).toEqual([PART_SIZE * 2, size]);
    expect(partCount(0)).toBe(1);
  });

  it("takes videos and photos only, also from iPhone files with no MIME type", () => {
    expect(isAllowedUpload("IMG_2556.MOV", "")).toBe(true);
    expect(isAllowedUpload("foto.HEIC", "")).toBe(true);
    expect(isAllowedUpload("klip", "video/mp4")).toBe(true);
    expect(isAllowedUpload("smlouva.pdf", "application/pdf")).toBe(false);
    expect(isAllowedUpload("logo.svg", "image/svg+xml")).toBe(false);
  });

  it("makes a safe key name from a Czech file name and keeps it short", () => {
    expect(safeFileName("Běh v Kamenici – mínus 6.MOV")).toBe("Beh-v-Kamenici-minus-6.MOV");
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName("…")).toBe("soubor");
    expect(safeFileName("a".repeat(300) + ".mp4").length).toBeLessThanOrEqual(120);
  });

  it("files a card upload and a general upload under the client, and the done marker beside it", () => {
    const now = new Date("2026-12-07T14:30:05.123Z");
    const card = uploadKey(CLIENT, CARD, "IMG 1.mov", now, "ab12cd34");
    expect(card).toBe(`in/${CLIENT}/${CARD}/20261207-143005-ab12cd34-IMG-1.mov`);
    expect(uploadKey(CLIENT, null, "x.jpg", now, "r")).toContain(`in/${CLIENT}/obecne/`);
    expect(doneKey(card)).toBe(`done/${CLIENT}/${CARD}/20261207-143005-ab12cd34-IMG-1.mov`);
    expect(isUuid(CLIENT)).toBe(true);
    expect(isUuid("obecne")).toBe(false);
  });

  it("formats sizes the Czech way", () => {
    expect(formatBytes(1.5 * 1024 ** 3)).toBe("1,5 GB");
    expect(formatBytes(350 * 1024 ** 2)).toBe("350 MB");
    expect(formatBytes(10)).toBe("1 kB");
    // An upload that hasn't sent a byte said "1 kB z 300 MB" (seen in the preview, 2026-12-07).
    expect(formatBytes(0)).toBe("0 MB");
  });

  it("refuses a non-video or a too big file before it starts", () => {
    expect(rejectReason(new File(["x"], "a.pdf", { type: "application/pdf" }))).toBe("není video ani fotka");
    const big = new File(["x"], "a.mov");
    Object.defineProperty(big, "size", { value: MAX_FILE_BYTES + 1 });
    expect(rejectReason(big)).toBe("je větší než 4 GB");
    expect(rejectReason(new File(["x"], "a.mov"))).toBeNull();
  });

  it("waits longer after each failed part, up to 15 s", () => {
    expect([1, 2, 3, 4, 5, 9].map(retryDelay)).toEqual([1000, 2000, 4000, 8000, 15000, 15000]);
  });
});

type Call = { url: string; init: RequestInit };

function fakeWorker(opts: { failPart?: Record<number, number>; startError?: [number, string] } = {}) {
  const calls: Call[] = [];
  const failures = { ...(opts.failPart ?? {}) };
  const fetchMock = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const path = url.replace(UPLOAD_BASE, "");
    const ok = (data: unknown) => new Response(JSON.stringify(data), { status: 200 });
    if (path.startsWith("/u/start")) {
      if (opts.startError) return new Response(JSON.stringify({ error: opts.startError[1] }), { status: opts.startError[0] });
      return ok({ key: `in/${CLIENT}/${CARD}/k-r-a.mov`, uploadId: "U1", partSize: 4, token: "T" });
    }
    if (path.startsWith("/u/part")) {
      const n = Number(new URL(url).searchParams.get("n"));
      if (failures[n]) {
        failures[n]--;
        return new Response(JSON.stringify({ error: "server" }), { status: 500 });
      }
      return ok({ partNumber: n, etag: `e${n}` });
    }
    if (path.startsWith("/u/complete")) return ok({ key: "k", name: "a.mov", size: 10, status: "prijato" });
    if (path.startsWith("/u/abort")) return ok({ ok: true });
    return new Response("{}", { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return calls;
}

describe("uploadFile against a fake Worker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    __resetQueue();
    __setPartTransport(fetchTransport);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("sends every part, retries a failed one and completes with all parts in order", async () => {
    const calls = fakeWorker({ failPart: { 2: 2 } });
    const file = new File(["0123456789"], "a.mov", { type: "video/quicktime" }); // 3 parts of 4 bytes
    const progress: number[] = [];
    const done = uploadFile(file, { clientId: CLIENT, cardId: CARD }, (p) => progress.push(p.sent));
    await vi.runAllTimersAsync();
    await expect(done).resolves.toMatchObject({ status: "prijato" });

    const partCalls = calls.filter((c) => c.url.includes("/u/part"));
    expect(partCalls).toHaveLength(5); // 3 parts + 2 retries of part 2
    const complete = calls.find((c) => c.url.endsWith("/u/complete"))!;
    expect(JSON.parse(String(complete.init.body)).parts.map((p: { partNumber: number }) => p.partNumber).sort()).toEqual([1, 2, 3]);
    expect(progress[progress.length - 1]).toBe(10);
    const start = calls.find((c) => c.url.endsWith("/u/start"))!;
    expect((start.init.headers as Record<string, string>).Authorization).toBe("Bearer jwt");
    expect(JSON.parse(String(start.init.body))).toMatchObject({ clientId: CLIENT, cardId: CARD, name: "a.mov", size: 10 });
  });

  it("gives up after 8 tries of one part and frees what was sent", async () => {
    const calls = fakeWorker({ failPart: { 1: 99 } });
    const done = uploadFile(new File(["0123"], "a.mov"), { clientId: CLIENT, cardId: null }, () => undefined);
    const outcome = expect(done).rejects.toBeInstanceOf(UploadError);
    await vi.runAllTimersAsync();
    await outcome;
    expect(calls.filter((c) => c.url.includes("/u/part"))).toHaveLength(8);
    expect(calls.some((c) => c.url.endsWith("/u/abort"))).toBe(true);
  });

  it("moves the bar inside a part (XHR progress), not only when a whole 16 MB part is done", async () => {
    fakeWorker();
    const seen: number[] = [];
    class FakeXhr {
      status = 0;
      responseText = "";
      upload: { onprogress?: (e: { loaded: number }) => void } = {};
      onload?: () => void;
      onerror?: () => void;
      ontimeout?: () => void;
      url = "";
      open(_m: string, url: string) {
        this.url = url;
      }
      setRequestHeader() {}
      abort() {}
      send(body: Blob) {
        const n = Number(new URL(this.url).searchParams.get("n"));
        setTimeout(() => this.upload.onprogress?.({ loaded: Math.floor(body.size / 2) }), 1);
        setTimeout(() => {
          this.status = 200;
          this.responseText = JSON.stringify({ partNumber: n, etag: `e${n}` });
          this.onload?.();
        }, 2);
      }
    }
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const { __setPartTransport: set } = await import("@/portal/lib/uploads");
    // back to the real (XHR) transport for this test
    set((await import("@/portal/lib/uploads")).__xhrTransportForTest);
    const done = uploadFile(new File(["01234567"], "a.mov"), { clientId: CLIENT, cardId: null }, (p) => seen.push(p.sent));
    await vi.runAllTimersAsync();
    await done;
    expect(seen.some((sent) => sent > 0 && sent < 8 && sent % 4 !== 0)).toBe(true); // half a part counted
    expect(seen[seen.length - 1]).toBe(8);
  });

  it("shows the Worker's refusal in Czech and does not retry it", async () => {
    fakeWorker({ startError: [507, "storage_full"] });
    const done = uploadFile(new File(["0123"], "a.mov"), { clientId: CLIENT, cardId: null }, () => undefined);
    await expect(done).rejects.toThrow("Úložiště je teď plné");
  });
});
