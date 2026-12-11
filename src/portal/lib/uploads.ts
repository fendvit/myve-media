import { supabase } from "./db";
import { PARALLEL_PARTS, partCount, partRange } from "./uploadRules";

/**
 * Client uploads from the portal → the upload Worker → R2 → our PC
 * (`workers/upload`, Vít 2026-12-07). Files go up in 16 MB parts, three at a
 * time; a failed part is retried with a growing pause, so a weak phone signal
 * slows an upload down instead of losing it.
 */
export const UPLOAD_BASE: string = import.meta.env.VITE_UPLOAD_URL || "https://myve-upload.myve.workers.dev";

export type UploadedFile = {
  key: string;
  name: string;
  size: number;
  cardId: string | null;
  uploadedAt: string;
  storedAt: string | null;
  /** "prijato" = in R2, our PC hasn't taken it yet; "ulozeno" = saved and verified on our PC. */
  status: "prijato" | "ulozeno";
};

/** Czech text for the Worker's error codes, shown to the client as is. */
const MESSAGES: Record<string, string> = {
  not_video_or_photo: "Nahrát jde jen video nebo fotka.",
  file_too_big: "Soubor je větší než 4 GB. Pošlete ho prosím po částech, nebo nám napište.",
  storage_full: "Úložiště je teď plné, za chvíli se uvolní. Zkuste to prosím za pár minut.",
  no_session: "Přihlášení vypršelo. Obnovte prosím stránku.",
  bad_session: "Přihlášení vypršelo. Obnovte prosím stránku.",
  not_your_client: "K tomuto nahrávání nemáte přístup.",
  not_your_card: "Tato kartička už neexistuje.",
  upload_expired: "Nahrávání trvalo příliš dlouho. Zkuste soubor nahrát znovu.",
  file_type_not_allowed: "Tento typ souboru nahrát nejde. Pošlete prosím dokument, obrázek, video nebo ZIP.",
  not_your_project: "K tomuto projektu nemáte přístup.",
  not_saved: "Soubor se nepodařilo uložit. Zkuste to prosím znovu.",
  file_gone: "Tento soubor už v portálu není.",
  cannot_delete: "Tento soubor smazat nemůžete.",
  link_expired: "Odkaz vypršel. Zkuste soubor stáhnout znovu.",
  saved_by_myve: "Tento soubor jsme si už uložili k sobě, v portálu se proto nestahuje.",
};

export class UploadError extends Error {
  constructor(
    public code: string,
    public retryable: boolean,
  ) {
    super(MESSAGES[code] ?? "Nahrání se nepodařilo. Zkuste to prosím znovu.");
  }
}

export async function bearer(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new UploadError("no_session", false);
  return token;
}

export async function call<T>(path: string, init: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${UPLOAD_BASE}${path}`, init);
  } catch {
    throw new UploadError("network", true);
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const code = payload?.error ?? `http_${res.status}`;
    throw new UploadError(code, res.status >= 500 && code !== "storage_full" ? true : res.status === 429);
  }
  return payload as T;
}

// Last known list per client, so reopening a card paints at once (/instant-loading).
const filesCache = new Map<string, UploadedFile[]>();
export const cachedFiles = (clientId: string) => filesCache.get(clientId);

export async function listFiles(clientId: string): Promise<UploadedFile[]> {
  const { files } = await call<{ files: UploadedFile[] }>(`/files?clientId=${encodeURIComponent(clientId)}`, {
    headers: { Authorization: `Bearer ${await bearer()}` },
  });
  filesCache.set(clientId, files);
  return files;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => {
      clearTimeout(timer);
      reject(new DOMException("aborted", "AbortError"));
    });
  });

/** Pause before retry `attempt` (1-based): 1 s, 2 s, 4 s, 8 s, then 15 s each. */
export const retryDelay = (attempt: number) => Math.min(15000, 1000 * 2 ** (attempt - 1));
const MAX_ATTEMPTS = 8;

export type Progress = { sent: number; total: number };

type PartResult = { partNumber: number; etag: string };
type PartTransport = (
  url: string,
  token: string,
  body: Blob,
  onBytes: (sent: number) => void,
  signal?: AbortSignal,
) => Promise<PartResult>;

/**
 * One part over XMLHttpRequest, because fetch reports no upload progress: with
 * 16 MB parts on a phone's uplink the bar would sit at 0 % for half a minute
 * (seen in the preview, 2026-12-07).
 */
const xhrTransport: PartTransport = (url, token, body, onBytes, signal) =>
  new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("X-Upload-Token", token);
    xhr.upload.onprogress = (event) => onBytes(event.loaded);
    xhr.onload = () => {
      let payload: { error?: string } & Partial<PartResult> = {};
      try {
        payload = JSON.parse(xhr.responseText);
      } catch {
        /* keep {} */
      }
      if (xhr.status >= 200 && xhr.status < 300 && payload.etag) resolve(payload as PartResult);
      else {
        const code = payload.error ?? `http_${xhr.status}`;
        reject(new UploadError(code, xhr.status >= 500 || xhr.status === 429 || xhr.status === 0));
      }
    };
    xhr.onerror = () => reject(new UploadError("network", true));
    xhr.ontimeout = () => reject(new UploadError("network", true));
    signal?.addEventListener("abort", () => {
      xhr.abort();
      reject(new DOMException("aborted", "AbortError"));
    });
    xhr.send(body);
  });

/** The same request over fetch (no progress inside a part); the tests use it with a mocked fetch. */
export const fetchTransport: PartTransport = (url, token, body, _onBytes, signal) =>
  call<PartResult>(url.replace(UPLOAD_BASE, ""), { method: "PUT", headers: { "X-Upload-Token": token }, body, signal });

let partTransport: PartTransport = xhrTransport;
export const __xhrTransportForTest = xhrTransport;
/** Test hook: swap how parts are sent. */
export const __setPartTransport = (transport: PartTransport) => {
  partTransport = transport;
};

/**
 * Uploads one file to a client (and optionally a card). Resolves with the
 * stored file; rejects with UploadError (or AbortError when cancelled).
 */
export async function uploadFile(
  file: File,
  target: { clientId: string; cardId: string | null },
  onProgress: (p: Progress) => void,
  signal?: AbortSignal,
): Promise<UploadedFile> {
  return uploadInParts<UploadedFile>(
    file,
    "/u/start",
    { clientId: target.clientId, cardId: target.cardId },
    false,
    onProgress,
    signal,
  );
}

/**
 * The same engine for a Soubory file (`files/<client>/…`, kept for good and
 * listed in `portal_files`). The Worker writes the row with this session's
 * token when the last part lands, so completion needs the session as well.
 */
export async function uploadSharedFile<T>(
  file: File,
  target: { clientId: string; projectId?: string | null },
  onProgress: (p: Progress) => void,
  signal?: AbortSignal,
): Promise<T> {
  const done = await uploadInParts<{ file: T }>(
    file,
    "/f/start",
    { clientId: target.clientId, projectId: target.projectId ?? null },
    true,
    onProgress,
    signal,
  );
  return done.file;
}

async function uploadInParts<T>(
  file: File,
  startPath: "/u/start" | "/f/start",
  target: Record<string, unknown>,
  completeWithSession: boolean,
  onProgress: (p: Progress) => void,
  signal?: AbortSignal,
): Promise<T> {
  const start = await call<{ key: string; uploadId: string; partSize: number; token: string }>(startPath, {
    method: "POST",
    headers: { Authorization: `Bearer ${await bearer()}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      ...target,
      name: file.name,
      size: file.size,
      type: file.type,
    }),
    signal,
  });

  const { key, uploadId, partSize, token } = start;
  const count = partCount(file.size, partSize);
  const sentPerPart = new Array<number>(count).fill(0);
  const report = () => onProgress({ sent: sentPerPart.reduce((a, b) => a + b, 0), total: file.size });
  const parts: { partNumber: number; etag: string }[] = [];
  const query = `key=${encodeURIComponent(key)}&uploadId=${encodeURIComponent(uploadId)}`;

  async function sendPart(n: number) {
    const [from, to] = partRange(n, file.size, partSize);
    for (let attempt = 1; ; attempt++) {
      try {
        const part = await partTransport(
          `${UPLOAD_BASE}/u/part?${query}&n=${n}`,
          token,
          file.slice(from, to),
          (sent) => {
            sentPerPart[n - 1] = Math.min(sent, to - from);
            report();
          },
          signal,
        );
        sentPerPart[n - 1] = to - from;
        report();
        parts.push(part);
        return;
      } catch (err) {
        sentPerPart[n - 1] = 0; // a failed part starts again from its first byte
        report();
        if (signal?.aborted) throw err;
        const retryable = !(err instanceof UploadError) || err.retryable;
        if (!retryable || attempt >= MAX_ATTEMPTS) throw err;
        await sleep(retryDelay(attempt), signal);
      }
    }
  }

  let next = 1;
  const lane = async () => {
    while (next <= count) {
      const n = next++;
      await sendPart(n);
    }
  };

  try {
    report();
    await Promise.all(Array.from({ length: Math.min(PARALLEL_PARTS, count) }, lane));
    // A long upload can outlive the access token it started with; ask again.
    const session: Record<string, string> = completeWithSession ? { Authorization: `Bearer ${await bearer()}` } : {};
    return await call<T>("/u/complete", {
      method: "POST",
      headers: { "X-Upload-Token": token, "Content-Type": "application/json", ...session },
      body: JSON.stringify({ key, uploadId, parts }),
      signal,
    });
  } catch (err) {
    // Free the parts already in R2; a failure here changes nothing for the client.
    void fetch(`${UPLOAD_BASE}/u/abort`, {
      method: "POST",
      headers: { "X-Upload-Token": token, "Content-Type": "application/json" },
      body: JSON.stringify({ key, uploadId }),
    }).catch(() => undefined);
    throw err;
  }
}
