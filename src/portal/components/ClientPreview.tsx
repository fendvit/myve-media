import { useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { Eye } from "lucide-react";

/**
 * „Očima klienta“: MYVE sees a client's screen exactly as the client does
 * (Vít, 12. 12. 2026: „abych to mohl vidět přesně, jak to vidí klient“).
 *
 * The screen inside renders as the client, but nothing in it writes: every
 * control marked `data-zapis` (add, approve, upload, delete, caption) and every
 * form submit is stopped here, in the capture phase, before its own handler
 * runs. React events bubble through portals, so the card dialogs are covered
 * too. Opening cards, folding weeks and downloading still work.
 */
export default function ClientPreview({ children }: { children: ReactNode }) {
  const [blocked, setBlocked] = useState(false);
  const timer = useRef<number>();

  function stop(event: SyntheticEvent) {
    event.preventDefault();
    event.stopPropagation();
    setBlocked(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setBlocked(false), 2600);
  }

  return (
    <div
      data-testid="nahled-klienta"
      onClickCapture={(event) => {
        if ((event.target as Element).closest?.("[data-zapis]")) stop(event);
      }}
      onSubmitCapture={stop}
    >
      <p className="mb-3 flex items-center gap-2 rounded-xl border border-border bg-secondary px-3 py-2.5 text-sm">
        <Eye className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <span>
          Takhle to vidí klient. Jen náhled: nic tu neuložíte, nenahrajete ani neschválíte.
        </span>
      </p>
      {children}
      {blocked && (
        <p
          role="status"
          className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+1.5rem)] z-[60] mx-auto max-w-sm rounded-2xl border border-border bg-card px-4 py-3 text-sm shadow-lg"
        >
          V náhledu očima klienta se nic neukládá. Pro úpravy vypněte náhled.
        </p>
      )}
    </div>
  );
}
