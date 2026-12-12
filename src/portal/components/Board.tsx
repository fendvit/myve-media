import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CalendarDays, Check, ExternalLink, Film, Loader2, Plus, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db, supabase } from "../lib/db";
import {
  BOARD_KINDS,
  BOARD_STAGES,
  BOARD_STATS,
  CLIENT_STAGES,
  canEditCard,
  columnCards,
  formatDue,
  kindLabel,
  nextPosition,
} from "../lib/board";
import WeekBlock from "./WeekBlock";
import { UploadBar, UploadPanel } from "./Uploads";
import { cachedFiles, listFiles, type UploadedFile } from "../lib/uploads";
import { onUploadDone } from "../lib/uploadQueue";
import { usePortalSession } from "../lib/session";
import type { BoardKind, BoardStage, BoardStats, PortalBoardCard, SenderRole } from "../lib/types";

// Last known cards per client, so coming back to the board paints at once
// instead of flashing a spinner (/instant-loading). Refreshed on every visit.
const cache = new Map<string, PortalBoardCard[]>();

type Draft = {
  id: string | null;
  stage: BoardStage;
  title: string;
  kind: BoardKind;
  note: string;
  due_date: string;
  link: string;
  stats: Record<string, string>;
};

const fieldClass =
  "w-full rounded-xl bg-secondary px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-ring";
// The system parts get designed too (agents/design): a quiet calendar icon that
// follows the theme. The open date picker itself stays the phone's own.
const dateClass = `${fieldClass} [&::-webkit-calendar-picker-indicator]:opacity-50 [&::-webkit-calendar-picker-indicator]:cursor-pointer dark:[&::-webkit-calendar-picker-indicator]:invert`;
const triggerClass = "w-full h-auto rounded-xl bg-secondary border-0 px-3 py-2.5 text-base focus:ring-2 focus:ring-ring";

function toDraft(card: PortalBoardCard | null, stage: BoardStage): Draft {
  return {
    id: card?.id ?? null,
    stage: card?.stage ?? stage,
    title: card?.title ?? "",
    kind: card?.kind ?? "video",
    note: card?.note ?? "",
    due_date: card?.due_date ?? "",
    link: card?.link ?? "",
    stats: Object.fromEntries(
      BOARD_STATS.map(({ key }) => [key, card?.stats?.[key] != null ? String(card.stats[key]) : ""]),
    ),
  };
}

/**
 * The client's content board: every post from idea to published, as columns
 * (Vít, 2026-12-04: „jako v Notionu kanban … čeká na záběry, výroba, návrhy na
 * reely"). MYVE moves anything anywhere; the client adds ideas and footage
 * notes, edits their own cards there, and approves what waits for them.
 */
export default function Board({ clientId, as }: { clientId: string; as: SenderRole }) {
  const { session } = usePortalSession();
  const userId = session?.user.id ?? null;
  const [cards, setCards] = useState<PortalBoardCard[]>(() => cache.get(clientId) ?? []);
  const [loading, setLoading] = useState(!cache.has(clientId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [approving, setApproving] = useState<string | null>(null);
  const [files, setFiles] = useState<UploadedFile[]>(() => cachedFiles(clientId) ?? []);
  const [uploadsOpen, setUploadsOpen] = useState(false);

  useEffect(() => {
    cache.set(clientId, cards);
  }, [clientId, cards]);

  // Uploaded videos and photos: refreshed after each upload, and once a minute
  // while some still wait for our PC, so „Přijato“ turns into „Uloženo u nás“.
  const waitingForPc = files.some((file) => file.status === "prijato");
  useEffect(() => {
    let active = true;
    const load = () =>
      listFiles(clientId)
        .then((list) => active && setFiles(list))
        .catch(() => undefined);
    void load();
    const off = onUploadDone(load);
    const timer = waitingForPc ? window.setInterval(load, 60_000) : undefined;
    return () => {
      active = false;
      off();
      if (timer) window.clearInterval(timer);
    };
  }, [clientId, waitingForPc]);

  const fileCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const file of files) if (file.cardId) counts.set(file.cardId, (counts.get(file.cardId) ?? 0) + 1);
    return counts;
  }, [files]);

  useEffect(() => {
    let active = true;
    db.from("portal_board_cards")
      .select("*")
      .eq("client_id", clientId)
      .then(({ data, error: loadErr }) => {
        if (!active) return;
        if (loadErr) setLoadError("Plánovač se nepodařilo načíst. Zkuste stránku obnovit.");
        else setCards((data as PortalBoardCard[]) ?? []);
        setLoading(false);
      });

    // The other side moving a card while this board is open.
    const channel = supabase
      .channel(`portal-board-${clientId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "portal_board_cards", filter: `client_id=eq.${clientId}` },
        (payload) => {
          if (payload.eventType === "DELETE") {
            const gone = payload.old as Partial<PortalBoardCard>;
            setCards((current) => current.filter((card) => card.id !== gone.id));
            return;
          }
          const row = payload.new as PortalBoardCard;
          setCards((current) =>
            current.some((card) => card.id === row.id)
              ? current.map((card) => (card.id === row.id ? row : card))
              : [...current, row],
          );
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [clientId]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    // A hold before a drag, so a swipe still scrolls the columns on a phone.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );

  const canAddTo = (stage: BoardStage) => as === "admin" || CLIENT_STAGES.includes(stage);
  const canDropInto = (card: PortalBoardCard, stage: BoardStage) =>
    canEditCard(card, as, userId) && (as === "admin" || CLIENT_STAGES.includes(stage));

  function upsertLocal(row: PortalBoardCard) {
    setCards((current) =>
      current.some((card) => card.id === row.id)
        ? current.map((card) => (card.id === row.id ? row : card))
        : [...current, row],
    );
  }

  async function moveCard(card: PortalBoardCard, stage: BoardStage, position: number) {
    const before = card;
    upsertLocal({ ...card, stage, position });
    const { data, error: moveError } = await db
      .from("portal_board_cards")
      .update({ stage, position })
      .eq("id", card.id)
      .select()
      .single();
    if (moveError || !data) {
      upsertLocal(before);
      setLoadError("Kartičku se nepodařilo přesunout. Zkuste to prosím znovu.");
      return;
    }
    upsertLocal(data as PortalBoardCard);
  }

  function onDragStart(event: DragStartEvent) {
    setDragId(String(event.active.id));
    setLoadError(null);
  }

  function onDragEnd(event: DragEndEvent) {
    setDragId(null);
    const card = cards.find((item) => item.id === event.active.id);
    const overId = event.over ? String(event.over.id) : null;
    if (!card || !overId) return;

    const overCard = cards.find((item) => item.id === overId);
    const stage = (overCard ? overCard.stage : overId.replace(/^col:/, "")) as BoardStage;
    if (!BOARD_STAGES.some((item) => item.key === stage) || !canDropInto(card, stage)) return;

    const column = columnCards(cards, stage).filter((item) => item.id !== card.id);
    let position = column.length ? column[column.length - 1].position + 1 : 1;
    if (overCard && overCard.id !== card.id) {
      const index = column.findIndex((item) => item.id === overCard.id);
      const previous = column[index - 1];
      position = previous ? (previous.position + overCard.position) / 2 : overCard.position - 1;
    }
    if (stage === card.stage && position === card.position) return;
    void moveCard(card, stage, position);
  }

  function openNew(stage: BoardStage) {
    setError(null);
    setConfirmDelete(false);
    setEditing(toDraft(null, stage));
  }

  function openCard(card: PortalBoardCard) {
    setError(null);
    setConfirmDelete(false);
    setEditing(toDraft(card, card.stage));
  }

  async function save() {
    if (!editing || saving) return;
    const title = editing.title.trim();
    if (!title) {
      setError("Doplňte prosím název.");
      return;
    }
    const link = editing.link.trim();
    if (link && !/^https:\/\//.test(link)) {
      setError("Odkaz musí začínat https://");
      return;
    }

    const stats: BoardStats = {};
    if (as === "admin") {
      for (const { key } of BOARD_STATS) {
        const raw = editing.stats[key]?.replace(/\s/g, "");
        if (raw) stats[key] = Math.max(0, Math.round(Number(raw)) || 0);
      }
    }

    const fields = {
      title,
      kind: editing.kind,
      note: editing.note.trim() || null,
      due_date: editing.due_date || null,
      link: link || null,
      ...(as === "admin" ? { stats } : {}),
    };

    setSaving(true);
    setError(null);

    const existing = editing.id ? cards.find((card) => card.id === editing.id) : null;
    const stageChanged = existing && existing.stage !== editing.stage;
    const request = existing
      ? db
          .from("portal_board_cards")
          .update({
            ...fields,
            ...(stageChanged ? { stage: editing.stage, position: nextPosition(cards, editing.stage) } : {}),
          })
          .eq("id", existing.id)
      : db.from("portal_board_cards").insert({
          client_id: clientId,
          stage: editing.stage,
          position: nextPosition(cards, editing.stage),
          created_role: as,
          ...fields,
        });

    const { data, error: saveError } = await request.select().single();
    setSaving(false);
    if (saveError || !data) {
      setError("Uložit se nepodařilo. Zkuste to prosím znovu.");
      return;
    }
    upsertLocal(data as PortalBoardCard);
    setEditing(null);
  }

  async function remove() {
    if (!editing?.id) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    const { error: deleteError } = await db.from("portal_board_cards").delete().eq("id", editing.id);
    setSaving(false);
    if (deleteError) {
      setError("Smazat se nepodařilo.");
      return;
    }
    const id = editing.id;
    setCards((current) => current.filter((card) => card.id !== id));
    setEditing(null);
  }

  async function approve(card: PortalBoardCard) {
    setApproving(card.id);
    setLoadError(null);
    const { error: approveError } = await db.rpc("portal_board_approve", { p_card: card.id });
    setApproving(null);
    if (approveError) {
      setLoadError("Schválení se nepodařilo. Zkuste to prosím znovu.");
      return;
    }
    upsertLocal({
      ...card,
      stage: "naplanovano",
      approved_at: new Date().toISOString(),
      position: nextPosition(cards, "naplanovano"),
    });
  }

  const dragCard = useMemo(() => cards.find((card) => card.id === dragId) ?? null, [cards, dragId]);
  const editingCard = editing?.id ? cards.find((card) => card.id === editing.id) ?? null : null;
  const editable = !editingCard || canEditCard(editingCard, as, userId);
  const stageChoices = as === "admin" ? BOARD_STAGES : BOARD_STAGES.filter((s) => CLIENT_STAGES.includes(s.key));

  if (loading) {
    return (
      <div className="flex justify-center py-16 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {loadError && <p className="text-sm text-destructive">{loadError}</p>}

      <div className="flex justify-end">
        {as === "client" ? (
          // All footage goes to Soubory → Od vás, one place, by upload (Vít, 12. 12. 2026).
          <Button asChild variant="outline" className="rounded-xl h-11 gap-2 bg-card">
            <Link to="/soubory" data-zapis>
              <Upload className="h-4 w-4" />
              Nahrát záběry
            </Link>
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            onClick={() => setUploadsOpen(true)}
            className="rounded-xl h-11 gap-2 bg-card"
          >
            <Upload className="h-4 w-4" />
            Záběry z Plánovače
          </Button>
        )}
      </div>

      <WeekBlock cards={cards} as={as} onOpen={openCard} />

      <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDragId(null)}>
        {/* Columns side by side; on a phone they scroll sideways and snap one column at a time. */}
        <div className="-mx-4 px-4 scroll-px-4 lg:-mx-10 lg:px-10 lg:scroll-px-10 overflow-x-auto overscroll-x-contain snap-x snap-mandatory lg:snap-none pb-3 [scrollbar-width:none] lg:[scrollbar-width:thin] [&::-webkit-scrollbar]:hidden lg:[&::-webkit-scrollbar]:block">
          <div className="flex gap-3 items-start w-max lg:w-full">
            {BOARD_STAGES.map((stage) => (
              <Column
                key={stage.key}
                stage={stage}
                cards={columnCards(cards, stage.key)}
                as={as}
                userId={userId}
                canAdd={canAddTo(stage.key)}
                approving={approving}
                dragId={dragId}
                fileCounts={fileCounts}
                onAdd={() => openNew(stage.key)}
                onOpen={openCard}
                onApprove={approve}
              />
            ))}
          </div>
        </div>
        <DragOverlay dropAnimation={null}>
          {dragCard ? <CardFace card={dragCard} as={as} lifted /> : null}
        </DragOverlay>
      </DndContext>

      <Dialog open={!!editing} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">
              {editing?.id ? (editable ? "Upravit příspěvek" : editingCard?.title) : "Nový příspěvek"}
            </DialogTitle>
            <DialogDescription>
              {editable
                ? "Změny se hned ukážou i na druhé straně."
                : "Tento příspěvek připravujeme my. Pokud chcete něco změnit, napište nám do chatu."}
            </DialogDescription>
          </DialogHeader>

          {editing && editable && (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                void save();
              }}
            >
              <label className="block space-y-1">
                <span className="text-sm font-medium text-muted-foreground">Název</span>
                <input
                  id="board-title"
                  value={editing.title}
                  onChange={(event) => setEditing({ ...editing, title: event.target.value })}
                  maxLength={200}
                  autoFocus
                  placeholder="Například: Ranní plavání s trenérem"
                  className={fieldClass}
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-sm font-medium text-muted-foreground">Druh</span>
                  <Select
                    value={editing.kind}
                    onValueChange={(value) => setEditing({ ...editing, kind: value as BoardKind })}
                  >
                    <SelectTrigger id="board-kind" className={triggerClass}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl bg-card text-foreground border-border shadow-lg z-[60]">
                      {BOARD_KINDS.map((kind) => (
                        <SelectItem key={kind.key} value={kind.key} className="rounded-lg py-2">
                          {kind.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
                <label className="block space-y-1">
                  <span className="text-sm font-medium text-muted-foreground">Sloupec</span>
                  <Select
                    value={editing.stage}
                    onValueChange={(value) => setEditing({ ...editing, stage: value as BoardStage })}
                  >
                    <SelectTrigger id="board-stage" className={triggerClass}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl bg-card text-foreground border-border shadow-lg z-[60]">
                      {stageChoices.map((stage) => (
                        <SelectItem key={stage.key} value={stage.key} className="rounded-lg py-2">
                          {stage.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-sm font-medium text-muted-foreground">Datum zveřejnění</span>
                <input
                  id="board-date"
                  type="date"
                  value={editing.due_date}
                  onChange={(event) => setEditing({ ...editing, due_date: event.target.value })}
                  className={dateClass}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-sm font-medium text-muted-foreground">Poznámka</span>
                <textarea
                  id="board-note"
                  value={editing.note}
                  onChange={(event) => setEditing({ ...editing, note: event.target.value })}
                  maxLength={2000}
                  rows={3}
                  placeholder="Co na videu bude, kde se natáčí, odkaz na záběry…"
                  className={`${fieldClass} resize-y min-h-[88px]`}
                />
              </label>

              <label className="block space-y-1">
                <span className="text-sm font-medium text-muted-foreground">Odkaz (nepovinný)</span>
                <input
                  id="board-link"
                  type="url"
                  inputMode="url"
                  value={editing.link}
                  onChange={(event) => setEditing({ ...editing, link: event.target.value })}
                  placeholder="https://"
                  className={fieldClass}
                />
              </label>

              {as === "admin" && (
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium text-muted-foreground">Čísla po zveřejnění</legend>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {BOARD_STATS.map(({ key, label }) => (
                      <label key={key} className="block space-y-1">
                        <span className="text-xs text-muted-foreground">{label}</span>
                        <input
                          id={`board-stat-${key}`}
                          type="text"
                          inputMode="numeric"
                          pattern="[0-9 ]*"
                          value={editing.stats[key] ?? ""}
                          onChange={(event) =>
                            setEditing({
                              ...editing,
                              stats: { ...editing.stats, [key]: event.target.value.replace(/[^\d\s]/g, "") },
                            })
                          }
                          className={`${fieldClass} tabular-nums`}
                        />
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}

              {error && <p className="text-sm text-destructive">{error}</p>}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl h-11 px-5 text-primary-foreground"
                  style={{ background: "var(--gradient-primary)" }}
                >
                  {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Uložit"}
                </Button>
                <Button type="button" variant="ghost" className="rounded-xl h-11" onClick={() => setEditing(null)}>
                  Zavřít
                </Button>
                {editing.id && (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={saving}
                    className="rounded-xl h-11 ml-auto text-destructive hover:text-destructive"
                    onClick={() => void remove()}
                  >
                    {confirmDelete ? "Opravdu smazat?" : "Smazat"}
                  </Button>
                )}
              </div>
            </form>
          )}

          {editingCard && !editable && <CardDetail card={editingCard} />}

          {as === "client" ? (
            <p className="text-sm text-muted-foreground border-t border-border pt-4 leading-relaxed">
              Videa a fotky nahrávejte do{" "}
              <Link to="/soubory" data-zapis className="font-medium text-foreground underline underline-offset-4">
                Souborů
              </Link>
              , všechno na jedno místo. Vybereme z nich, co se k příspěvku hodí.
            </p>
          ) : editing?.id ? (
            <UploadPanel clientId={clientId} cardId={editing.id} files={files} as={as} />
          ) : (
            <p className="text-sm text-muted-foreground border-t border-border pt-4">
              Videa a fotky k příspěvku nahrajete, jakmile kartičku uložíte.
            </p>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={uploadsOpen} onOpenChange={setUploadsOpen}>
        <DialogContent className="max-w-lg max-h-[90dvh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-display">Nahrát záběry</DialogTitle>
            <DialogDescription>
              {as === "client"
                ? "Cokoli jste natočili, sem. Záběry se samy řadí po týdnech: nahoře je tento týden, starší týdny jsou sbalené. Pokud záběry patří ke konkrétnímu příspěvku, můžete je nahrát i přímo v jeho kartičce."
                : "Záběry, které klient nahrál bez kartičky."}
            </DialogDescription>
          </DialogHeader>
          <UploadPanel clientId={clientId} cardId={null} files={files} as={as} />
        </DialogContent>
      </Dialog>

      <UploadBar clientId={clientId} />
    </div>
  );
}

function Column({
  stage,
  cards,
  as,
  userId,
  canAdd,
  approving,
  dragId,
  fileCounts,
  onAdd,
  onOpen,
  onApprove,
}: {
  stage: (typeof BOARD_STAGES)[number];
  cards: PortalBoardCard[];
  as: SenderRole;
  userId: string | null;
  canAdd: boolean;
  approving: string | null;
  dragId: string | null;
  fileCounts: Map<string, number>;
  onAdd: () => void;
  onOpen: (card: PortalBoardCard) => void;
  onApprove: (card: PortalBoardCard) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${stage.key}` });
  const waiting = as === "client" && stage.key === "schvaleni" && cards.length > 0;

  return (
    <section
      ref={setNodeRef}
      aria-label={stage.label}
      className={[
        "snap-start shrink-0 w-[82vw] max-w-[320px] sm:w-[280px] lg:w-auto lg:max-w-none lg:flex-1 lg:min-w-[190px] rounded-2xl p-2.5 transition-colors",
        isOver && dragId ? "bg-primary/10" : "bg-secondary/60",
      ].join(" ")}
    >
      <header className="flex items-center justify-between gap-2 px-1.5 pb-2">
        <div className="min-w-0">
          <h3 className="font-display font-semibold text-[15px] flex items-center gap-2">
            {stage.label}
            <span className="text-xs font-normal text-muted-foreground tabular-nums">{cards.length}</span>
            {waiting && <span className="h-2 w-2 rounded-full bg-primary" aria-label="Čeká na vás" />}
          </h3>
          <p className="text-xs text-muted-foreground truncate">{stage.hint}</p>
        </div>
        {canAdd && (
          <button
            type="button"
            onClick={onAdd}
            className="shrink-0 h-9 w-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-card transition-colors"
            aria-label={`Přidat do sloupce ${stage.label}`}
          >
            <Plus className="h-4 w-4" />
          </button>
        )}
      </header>

      <ul className="space-y-2 min-h-[56px]">
        {cards.map((card) => (
          <DraggableCard
            key={card.id}
            card={card}
            as={as}
            draggable={canEditCard(card, as, userId)}
            approving={approving === card.id}
            files={fileCounts.get(card.id) ?? 0}
            onOpen={() => onOpen(card)}
            onApprove={() => onApprove(card)}
          />
        ))}
        {cards.length === 0 && (
          <li className="rounded-xl border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">
            {canAdd ? "Prázdné. Přidejte kartičku tlačítkem +." : "Zatím nic"}
          </li>
        )}
      </ul>
    </section>
  );
}

function DraggableCard({
  card,
  as,
  draggable,
  approving,
  files,
  onOpen,
  onApprove,
}: {
  card: PortalBoardCard;
  as: SenderRole;
  draggable: boolean;
  approving: boolean;
  files: number;
  onOpen: () => void;
  onApprove: () => void;
}) {
  const { setNodeRef, attributes, listeners, isDragging } = useDraggable({ id: card.id, disabled: !draggable });
  const { setNodeRef: setDropRef } = useDroppable({ id: card.id });

  return (
    <li
      ref={(node) => {
        setNodeRef(node);
        setDropRef(node);
      }}
      className={isDragging ? "opacity-30" : undefined}
    >
      <div {...(draggable ? listeners : {})} {...(draggable ? attributes : {})} className="touch-pan-x">
        <button type="button" onClick={onOpen} className="w-full text-left rounded-xl focus-visible:ring-2 focus-visible:ring-ring outline-none">
          <CardFace card={card} as={as} files={files} />
        </button>
      </div>
      {as === "client" && card.stage === "schvaleni" && (
        <Button
          type="button"
          onClick={onApprove}
          disabled={approving}
          data-zapis
          className="mt-1.5 w-full rounded-xl h-10 gap-1.5 text-primary-foreground"
          style={{ background: "var(--gradient-primary)" }}
        >
          {approving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          Schválit
        </Button>
      )}
    </li>
  );
}

function CardFace({
  card,
  as,
  files = 0,
  lifted = false,
}: {
  card: PortalBoardCard;
  as: SenderRole;
  files?: number;
  lifted?: boolean;
}) {
  const due = formatDue(card.due_date);
  const stats = BOARD_STATS.filter(({ key }) => card.stats?.[key] != null);
  return (
    <div
      className={[
        "rounded-xl border border-border bg-card px-3 py-2.5 space-y-1.5",
        lifted ? "shadow-lg rotate-1 w-[260px]" : "hover:border-foreground/25 transition-colors",
      ].join(" ")}
    >
      <div className="flex items-center gap-2 text-[11px]">
        <span className="font-medium uppercase tracking-wide text-muted-foreground">{kindLabel(card.kind)}</span>
        {card.created_role === "client" && as === "admin" && (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-muted-foreground">od klienta</span>
        )}
        {card.created_role === "client" && as === "client" && (
          <span className="rounded-full bg-secondary px-2 py-0.5 text-muted-foreground">váš nápad</span>
        )}
        {due && (
          <span className="ml-auto inline-flex items-center gap-1 text-muted-foreground tabular-nums">
            <CalendarDays className="h-3 w-3" />
            {due}
          </span>
        )}
      </div>
      <p className="text-[15px] font-medium leading-snug break-words">{card.title}</p>
      {card.note && <p className="text-xs text-muted-foreground leading-relaxed line-clamp-3 break-words">{card.note}</p>}
      {stats.length > 0 && (
        <p className="text-xs text-muted-foreground tabular-nums">
          {stats.map(({ key, label }) => `${label} ${card.stats[key]!.toLocaleString("cs-CZ")}`).join(" · ")}
        </p>
      )}
      {files > 0 && (
        <p className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
          <Film className="h-3.5 w-3.5" />
          {files === 1 ? "1 záběr" : files < 5 ? `${files} záběry` : `${files} záběrů`}
        </p>
      )}
    </div>
  );
}

/** What a client sees on a card they cannot edit. */
function CardDetail({ card }: { card: PortalBoardCard }) {
  const due = formatDue(card.due_date);
  return (
    <div className="space-y-3 text-sm">
      <p className="text-muted-foreground">
        {kindLabel(card.kind)}
        {due ? ` · ${due}` : ""}
        {card.approved_at ? " · schváleno" : ""}
      </p>
      {card.note && <p className="whitespace-pre-wrap break-words leading-relaxed">{card.note}</p>}
      {card.link && (
        <a
          href={card.link}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 underline underline-offset-4"
        >
          {card.kind === "video" && card.stage === "schvaleni" ? "Přehrát video ke schválení" : "Otevřít odkaz"}{" "}
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      )}
      {BOARD_STATS.some(({ key }) => card.stats?.[key] != null) && (
        <dl className="grid grid-cols-2 gap-2">
          {BOARD_STATS.filter(({ key }) => card.stats?.[key] != null).map(({ key, label }) => (
            <div key={key} className="rounded-xl bg-secondary px-3 py-2">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-display font-semibold tabular-nums">{card.stats[key]!.toLocaleString("cs-CZ")}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
