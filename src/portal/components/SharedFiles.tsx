import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Download,
  File as FileIcon,
  FileSpreadsheet,
  FileText,
  FileVideo,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Music,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { QueueRow } from "./Uploads";
import {
  cachedSharedFiles,
  deleteSharedFile,
  downloadSharedFile,
  loadSharedFiles,
  mergeFile,
  prefetchLink,
  rememberList,
  watchSharedFiles,
} from "../lib/files";
import { enqueue, onUploadDone, rejectReason, useUploadQueue } from "../lib/uploadQueue";
import { shortDate } from "../lib/format";
import { SHARED_ACCEPT, formatBytes, sharedFileKind } from "../lib/uploadRules";
import { UploadError } from "../lib/uploads";
import { usePortalUnread } from "../lib/unread";
import type { PortalFile, SenderRole } from "../lib/types";

const KIND_ICON = {
  image: ImageIcon,
  video: FileVideo,
  audio: Music,
  sheet: FileSpreadsheet,
  doc: FileText,
  other: FileIcon,
} as const;

type RowState ={ phase: "idle" } | { phase: "preparing" } | { phase: "done" } | { phase: "error"; message: string };

/**
 * Soubory: every file shared between MYVE and one client, newest first.
 *
 * The same screen for both sides (`as`), because it is one folder seen from
 * two ends: what the other side shared shows up by itself (realtime + the
 * unread badge on the tab), a tap downloads it, and anyone can add a file.
 */
export default function SharedFiles({ clientId, as }: { clientId: string; as: SenderRole }) {
  const cached = cachedSharedFiles(clientId);
  const [files, setFiles] = useState<PortalFile[]>(() => cached ?? []);
  const [loading, setLoading] = useState(!cached);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refused, setRefused] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, RowState>>({});
  const [confirming, setConfirming] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const queue = useUploadQueue().filter((item) => item.dest === "shared" && item.clientId === clientId);
  const { byClient, markFilesSeen } = usePortalUnread();

  // Which files are "new" is fixed once, so the marker stays put while you
  // look even though opening the screen clears the badge. On a cold start (a
  // push opening /soubory) the counts land a moment after this screen does, so
  // wait for them before marking anything seen — otherwise the markers never
  // appear and the badge is gone (seen in the before/after sheet, 2026-12-11).
  const countRow = byClient.get(clientId);
  const [unreadAtOpen, setUnreadAtOpen] = useState<number | null>(() =>
    countRow ? countRow.unread_files ?? 0 : null,
  );
  useEffect(() => {
    if (unreadAtOpen !== null) return;
    if (countRow) {
      setUnreadAtOpen(countRow.unread_files ?? 0);
      return;
    }
    // Counts that never come (offline, an old database) must not block the screen.
    const timer = window.setTimeout(() => setUnreadAtOpen(0), 4000);
    return () => window.clearTimeout(timer);
  }, [countRow, unreadAtOpen]);

  const countsKnown = unreadAtOpen !== null;
  useEffect(() => {
    if (countsKnown) void markFilesSeen(clientId);
  }, [countsKnown, clientId, markFilesSeen]);

  useEffect(() => {
    let active = true;
    const refresh = () =>
      loadSharedFiles(clientId)
        .then((list) => {
          if (!active) return;
          setFiles(list);
          setLoadError(null);
        })
        .catch(() => {
          if (active) setLoadError("Soubory se nepodařilo načíst. Zkontrolujte prosím připojení.");
        })
        .finally(() => active && setLoading(false));

    void refresh();

    const stopWatching = watchSharedFiles(clientId, (change) => {
      setFiles((current) => {
        const next =
          change.type === "insert" ? mergeFile(current, change.file) : current.filter((f) => f.id !== change.id);
        rememberList(clientId, next);
        return next;
      });
      // Arrived while this screen is open: already seen.
      if (change.type === "insert") void markFilesSeen(clientId);
    });
    const stopDone = onUploadDone(() => void refresh());

    // Inserts made while the phone slept never reach the channel.
    const onVisible = () => document.visibilityState === "visible" && void refresh();
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      active = false;
      stopWatching();
      stopDone();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [clientId, markFilesSeen]);

  function pick(list: FileList | null) {
    if (!list?.length) return;
    const picked = Array.from(list);
    const ok = picked.filter((file) => !rejectReason(file, "shared"));
    setRefused(
      picked.filter((file) => rejectReason(file, "shared")).map((file) => `${file.name} (${rejectReason(file, "shared")})`),
    );
    if (ok.length) enqueue(ok, { clientId, cardId: null, dest: "shared" });
    if (input.current) input.current.value = "";
  }

  const setRow = (id: string, state: RowState) => setRows((current) => ({ ...current, [id]: state }));

  async function download(file: PortalFile) {
    if (rows[file.id]?.phase === "preparing") return;
    setRow(file.id, { phase: "preparing" });
    try {
      await downloadSharedFile(file);
      setRow(file.id, { phase: "done" });
      window.setTimeout(() => setRow(file.id, { phase: "idle" }), 4000);
    } catch (err) {
      setRow(file.id, {
        phase: "error",
        message: err instanceof UploadError ? err.message : "Stažení se nepodařilo. Zkuste to prosím znovu.",
      });
    }
  }

  async function remove(file: PortalFile) {
    setConfirming(null);
    setRow(file.id, { phase: "preparing" });
    try {
      await deleteSharedFile(file.id);
      setFiles((current) => {
        const next = current.filter((f) => f.id !== file.id);
        rememberList(clientId, next);
        return next;
      });
    } catch (err) {
      setRow(file.id, {
        phase: "error",
        message: err instanceof UploadError ? err.message : "Smazání se nepodařilo. Zkuste to prosím znovu.",
      });
    }
  }

  // The first N files from the other side, newest first, are the ones that were unread.
  const newIds = new Set(
    files
      .filter((f) => f.sender_role !== as)
      .slice(0, unreadAtOpen ?? 0)
      .map((f) => f.id),
  );

  // Same rule as the RLS delete policy: MYVE any file, a client its own uploads.
  // A client's upload already saved by us: deleting it would free nothing, so only MYVE tidies those.
  const deletable = (file: PortalFile) =>
    as === "admin" || (file.sender_role === "client" && !file.stored_at);
  const anyDeletable = files.some(deletable);

  const intro =
    as === "client"
      ? "Smlouvy, podklady, fotografie i videa na jednom místě. Co vám pošleme, objeví se zde samo a stáhnete si to jedním ťuknutím."
      : "Co sem nahrajete, klient uvidí hned a stáhne si to jedním ťuknutím. Soubory od klienta se tu objeví samy.";

  return (
    <section aria-labelledby="soubory-nadpis" className="space-y-4">
      <div className="space-y-1">
        <h2 id="soubory-nadpis" className="font-display text-xl lg:text-2xl font-bold tracking-tight">
          Soubory
        </h2>
        <p className="text-sm text-muted-foreground leading-relaxed max-w-prose">{intro}</p>
      </div>

      <input
        ref={input}
        type="file"
        multiple
        accept={SHARED_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => pick(event.target.files)}
      />
      <div className="space-y-1.5">
        <Button
          type="button"
          onClick={() => input.current?.click()}
          className="w-full sm:w-auto rounded-xl h-11 px-5 gap-2 text-primary-foreground"
          style={{ background: "var(--gradient-primary)" }}
        >
          <Upload className="h-4 w-4" />
          {as === "client" ? "Nahrát soubor" : "Poslat soubor klientovi"}
        </Button>
        <p className="text-xs text-muted-foreground">Dokumenty, obrázky, videa a ZIP, jeden soubor do 4&nbsp;GB.</p>
      </div>

      {refused.length > 0 && (
        <p role="alert" className="text-sm text-destructive">
          Nenahráli jsme: {refused.join(", ")}.
        </p>
      )}

      {queue.length > 0 && (
        <ul className="space-y-2" aria-label="Nahrávání">
          {queue.map((item) => (
            <QueueRow key={item.id} item={item} />
          ))}
        </ul>
      )}

      {loadError && files.length === 0 ? (
        <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 shrink-0" /> {loadError}
        </p>
      ) : loading && files.length === 0 ? (
        // No skeleton flash: a quiet spinner only if the first load is slow.
        <div className="flex justify-center py-10 text-muted-foreground animate-in fade-in-0 duration-300 [animation-delay:400ms] [animation-fill-mode:backwards]">
          <Loader2 className="h-5 w-5 animate-spin" aria-label="Načítám soubory" />
        </div>
      ) : files.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-6 py-10 text-center">
          <FolderOpen className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
          <p className="mt-3 font-display font-semibold">Zatím tu nejsou žádné soubory</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {as === "client"
              ? "Jakmile vám něco pošleme, objeví se to zde. Nahrát sem můžete i vy."
              : "Pošlete klientovi první soubor, nebo počkejte, až nějaký nahraje on."}
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card overflow-hidden" aria-label="Sdílené soubory">
          {files.map((file) => {
            const Icon = KIND_ICON[sharedFileKind(file.name)];
            const state = rows[file.id] ?? { phase: "idle" };
            // A client upload our PC already pulled is no longer in R2: no download, a status instead.
            const archived = file.sender_role === "client" && Boolean(file.stored_at);
            const canDelete = deletable(file);
            const from = file.sender_role === "admin" ? "Od MYVE" : as === "admin" ? "Od klienta" : "Od vás";
            const isNew = newIds.has(file.id);

            if (confirming === file.id) {
              return (
                <li key={file.id} className="flex flex-wrap items-center gap-3 px-3 py-3 sm:px-4 bg-secondary/60">
                  <p className="min-w-0 flex-1 text-sm">
                    Smazat <span className="font-medium break-all">{file.name}</span>?
                    {as === "admin" && file.sender_role === "admin" && " Klient ho pak už neuvidí."}
                  </p>
                  <div className="flex gap-2 shrink-0">
                    <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => setConfirming(null)}>
                      Ponechat
                    </Button>
                    <Button type="button" variant="destructive" className="h-11 rounded-xl" onClick={() => void remove(file)}>
                      Smazat
                    </Button>
                  </div>
                </li>
              );
            }

            return (
              <li key={file.id} className="flex items-center">
                <button
                  type="button"
                  disabled={archived}
                  onClick={() => void download(file)}
                  onPointerEnter={() => !archived && prefetchLink(file.id)}
                  onTouchStart={() => !archived && prefetchLink(file.id)}
                  className="group min-w-0 flex-1 flex items-center gap-2.5 sm:gap-3 pl-3 pr-1 py-3 sm:px-4 text-left enabled:hover:bg-secondary/60 disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring transition-colors"
                  aria-label={archived ? `${file.name}, uloženo u MYVE` : `Stáhnout ${file.name}`}
                >
                  <span className="grid h-9 w-9 sm:h-10 sm:w-10 shrink-0 place-items-center rounded-xl bg-secondary text-muted-foreground">
                    <Icon className="h-[18px] w-[18px] sm:h-5 sm:w-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    {/* Two lines, not one: at 320 px a one-line name kept ~10 characters. */}
                    <span className="block font-medium text-sm leading-snug line-clamp-2 break-words">{file.name}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                      {isNew && state.phase === "idle" && (
                        <span className="rounded-full bg-primary px-2 py-px text-[10px] font-bold uppercase tracking-wide text-primary-foreground">
                          Nové
                        </span>
                      )}
                      {state.phase === "error" ? (
                        <span className="text-destructive">{state.message}</span>
                      ) : state.phase === "done" ? (
                        "Stahování spuštěno"
                      ) : (
                        // Each part stays whole; a narrow row wraps between them, never inside a date.
                        [
                          from,
                          formatBytes(file.size_bytes),
                          shortDate(file.created_at),
                          ...(archived ? [as === "admin" ? "uloženo v počítači" : "uloženo u MYVE"] : []),
                        ].map((part, i) => (
                          <span key={i} className="whitespace-nowrap">
                            {i > 0 && <span aria-hidden>· </span>}
                            {part}
                          </span>
                        ))
                      )}
                    </span>
                  </span>
                  <span
                    className={[
                      "grid h-11 w-11 shrink-0 place-items-center rounded-xl transition-colors",
                      archived
                        ? "text-muted-foreground"
                        : state.phase === "done"
                          ? "text-primary"
                          : "text-foreground group-hover:bg-card",
                    ].join(" ")}
                    aria-hidden
                  >
                    {state.phase === "preparing" ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : state.phase === "done" || archived ? (
                      <Check className="h-5 w-5" />
                    ) : (
                      <Download className="h-5 w-5" />
                    )}
                  </span>
                </button>
                {/* Keeps every download icon in one column when only some rows can be deleted. */}
                {!canDelete && anyDeletable && <span className="hidden sm:block mr-1.5 h-11 w-11 shrink-0" aria-hidden />}
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => setConfirming(file.id)}
                    className="mr-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted-foreground hover:text-destructive hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                    aria-label={`Smazat ${file.name}`}
                  >
                    <Trash2 className="h-[18px] w-[18px]" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
