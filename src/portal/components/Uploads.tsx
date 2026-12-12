import { useRef, useState } from "react";
import { Check, ChevronRight, Clock, Loader2, RotateCcw, Upload, X } from "lucide-react";
import { fileCount, groupByWeek } from "../lib/weeks";
import { Button } from "@/components/ui/button";
import { cancel, enqueue, isActive, rejectReason, retry, useUploadQueue, type QueueItem } from "../lib/uploadQueue";
import { formatBytes } from "../lib/uploadRules";
import type { UploadedFile } from "../lib/uploads";
import type { SenderRole } from "../lib/types";

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });

const percent = (item: QueueItem) => (item.file.size ? Math.floor((item.sent / item.file.size) * 100) : 100);

/**
 * Videos and photos for one card (or, with cardId null, for no card in
 * particular): the upload button, what is going up right now, and what we
 * already have. Uploads keep running when this closes (lib/uploadQueue).
 */
export function UploadPanel({
  clientId,
  cardId,
  files,
  as,
}: {
  clientId: string;
  cardId: string | null;
  files: UploadedFile[];
  as: SenderRole;
}) {
  const input = useRef<HTMLInputElement>(null);
  const queue = useUploadQueue().filter(
    // Soubory uploads have no card either; they belong on their own screen.
    (item) => item.dest === "footage" && item.clientId === clientId && item.cardId === cardId,
  );
  const mine = files.filter((file) => file.cardId === cardId);
  const [refused, setRefused] = useState<string[]>([]);

  function pick(list: FileList | null) {
    if (!list?.length) return;
    const picked = Array.from(list);
    const ok = picked.filter((file) => !rejectReason(file));
    setRefused(picked.filter((file) => rejectReason(file)).map((file) => `${file.name} ${rejectReason(file)}`));
    if (ok.length) enqueue(ok, { clientId, cardId });
    if (input.current) input.current.value = "";
  }

  return (
    <section aria-label="Záběry" className="space-y-3 border-t border-border pt-4">
      <div>
        <h3 className="font-display font-semibold">Záběry</h3>
        <p className="text-sm text-muted-foreground leading-relaxed mt-0.5">
          {as === "client"
            ? "Videa a fotky nahrajte rovnou sem, v plné kvalitě. Nechte prosím stránku otevřenou, dokud se nenahrají."
            : "Videa a fotky od klienta. Náš počítač si je stáhne, ověří a uloží."}
        </p>
      </div>

      <input
        ref={input}
        type="file"
        multiple
        accept="video/*,image/*,.mov,.mp4,.m4v,.heic,.heif"
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(event) => pick(event.target.files)}
      />
      <Button
        type="button"
        onClick={() => input.current?.click()}
        data-zapis
        className="rounded-xl h-11 px-5 gap-2 text-primary-foreground"
        style={{ background: "var(--gradient-primary)" }}
      >
        <Upload className="h-4 w-4" />
        Nahrát videa a fotky
      </Button>

      {refused.length > 0 && (
        <p className="text-sm text-destructive">Nenahráli jsme: {refused.join(", ")}.</p>
      )}

      {queue.length > 0 && (
        <ul className="space-y-2" aria-label="Nahrávání">
          {queue.map((item) => (
            <QueueRow key={item.id} item={item} />
          ))}
        </ul>
      )}

      {mine.length > 0 && cardId === null ? (
        // Footage without a card piles up every week: this week open, older weeks folded (Ondřej, 12. 12. 2026).
        <div className="space-y-2">
          {groupByWeek(mine, (file) => file.uploadedAt).map((group) => (
            <details key={group.key} open={group.current || undefined} className="group/week" data-testid={`zabery-${group.key}`}>
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-1 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open/week:rotate-90" aria-hidden />
                <span>{group.label}</span>
                <span className="font-normal text-muted-foreground tabular-nums">
                  {group.current ? `${group.range} · ` : ""}
                  {fileCount(group.items.length)}
                </span>
              </summary>
              {group.items.length === 0 ? (
                <p className="px-1 pb-1 text-sm text-muted-foreground">
                  {as === "client" ? "Tento týden jste zatím nic nenahráli." : "Tento týden klient zatím nic nenahrál."}
                </p>
              ) : (
                <FileList files={group.items} label={`Nahrané soubory, ${group.label}`} />
              )}
            </details>
          ))}
        </div>
      ) : (
        mine.length > 0 && <FileList files={mine} label="Nahrané soubory" />
      )}
    </section>
  );
}

function FileList({ files, label }: { files: UploadedFile[]; label: string }) {
  return (
        <ul className="divide-y divide-border rounded-xl bg-secondary" aria-label={label}>
          {files.map((file) => (
            <li key={file.key} className="flex items-center gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{file.name}</span>
                <span className="block text-xs text-muted-foreground tabular-nums">
                  {formatBytes(file.size)} · {dateTime(file.uploadedAt)}
                </span>
              </span>
              {file.status === "ulozeno" ? (
                <span className="inline-flex items-center gap-1 text-xs text-foreground shrink-0">
                  <Check className="h-3.5 w-3.5" /> Uloženo u nás
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground shrink-0">
                  <Clock className="h-3.5 w-3.5" /> Přijato
                </span>
              )}
            </li>
          ))}
        </ul>
  );
}

export function QueueRow({ item }: { item: QueueItem }) {
  const pct = percent(item);
  return (
    <li className="rounded-xl border border-border px-3 py-2.5 space-y-1.5">
      <div className="flex items-center gap-2 text-sm">
        <span className="min-w-0 flex-1 truncate font-medium">{item.file.name}</span>
        <span className="text-xs text-muted-foreground tabular-nums shrink-0">
          {item.state === "queued" && "čeká"}
          {item.state === "uploading" && `${pct} %`}
          {item.state === "done" && "hotovo"}
        </span>
        {item.state === "error" ? (
          <button
            type="button"
            onClick={() => retry(item.id)}
            className="shrink-0 h-11 px-2 rounded-lg inline-flex items-center gap-1 text-xs hover:bg-secondary"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Zkusit znovu
          </button>
        ) : null}
        {item.state !== "done" && (
          <button
            type="button"
            onClick={() => cancel(item.id)}
            // 44 px: the sweep of 2026-12-11 measured 32 px, too small for a thumb.
            className="shrink-0 h-11 w-11 -my-2 -mr-2 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-secondary"
            aria-label={`Zrušit ${item.file.name}`}
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="h-1.5 rounded-full bg-secondary overflow-hidden">
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${item.state === "error" ? "bg-destructive" : "bg-primary"}`}
          style={{ width: `${item.state === "error" ? 100 : pct}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground tabular-nums">
        {item.state === "error" ? (
          <span className="text-destructive">{item.error}</span>
        ) : (
          `${formatBytes(item.sent)} z ${formatBytes(item.file.size)}`
        )}
      </p>
    </li>
  );
}

/**
 * A strip at the bottom of the board while anything is still going up, so a
 * closed card dialog never hides a running upload.
 */
export function UploadBar({ clientId }: { clientId: string }) {
  const queue = useUploadQueue().filter((item) => item.clientId === clientId);
  const active = queue.filter(isActive);
  const failed = queue.filter((item) => item.state === "error");
  if (!active.length && !failed.length) return null;

  const total = active.reduce((sum, item) => sum + item.file.size, 0);
  const sent = active.reduce((sum, item) => sum + item.sent, 0);
  const pct = total ? Math.floor((sent / total) * 100) : 0;

  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5.5rem)] lg:bottom-6 lg:left-auto lg:right-6 lg:w-[360px] z-40 rounded-2xl border border-border bg-card shadow-lg px-4 py-3"
    >
      {active.length > 0 ? (
        <>
          <p className="text-sm font-medium flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin shrink-0" />
            Nahrává se {active.length === 1 ? "1 soubor" : `${active.length} soubory`} · {pct} %
          </p>
          <div className="mt-2 h-1.5 rounded-full bg-secondary overflow-hidden">
            <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">Nechte prosím stránku otevřenou, dokud se nenahraje.</p>
        </>
      ) : (
        <p className="text-sm text-destructive">
          {failed.length === 1 ? "Jeden soubor se nenahrál." : `${failed.length} soubory se nenahrály.`} U souboru
          stiskněte „Zkusit znovu“.
        </p>
      )}
    </div>
  );
}
