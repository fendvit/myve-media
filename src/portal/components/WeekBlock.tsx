import { useMemo } from "react";
import { formatDue, kindLabel, stageLabel, weekPlan } from "../lib/board";
import type { PortalBoardCard, SenderRole } from "../lib/types";

/**
 * "Tento týden": what to film, what goes out and what waits for approval this
 * week, computed from the cards alone, so the client never has to read the
 * whole board to know what is on them.
 */
export default function WeekBlock({
  cards,
  as,
  onOpen,
  today = new Date(),
}: {
  cards: PortalBoardCard[];
  as: SenderRole;
  onOpen: (card: PortalBoardCard) => void;
  today?: Date;
}) {
  const plan = useMemo(() => weekPlan(cards, today), [cards, today]);
  if (!cards.length) return null;

  const groups: { key: string; title: string; empty: string; items: PortalBoardCard[]; showStage: boolean }[] = [
    {
      key: "film",
      title: as === "client" ? "Natočit" : "Klient má natočit",
      empty: "Na tento a příští týden je natočeno.",
      items: plan.film,
      showStage: false,
    },
    { key: "out", title: "Vychází tento týden", empty: "Tento týden nic nevychází.", items: plan.out, showStage: true },
    {
      key: "waiting",
      title: as === "client" ? "Čeká na vaše schválení" : "Čeká na schválení",
      empty: "Nic nečeká.",
      items: plan.waiting,
      showStage: false,
    },
  ];

  return (
    <section aria-label="Tento týden" className="rounded-2xl border border-border bg-card p-4 lg:p-5">
      <h2 className="font-display font-semibold text-lg">
        Tento týden{" "}
        <span className="text-sm font-normal text-muted-foreground tabular-nums">
          {formatDue(plan.start)} – {formatDue(plan.end)}
        </span>
      </h2>
      <div className="mt-3 grid gap-4 sm:grid-cols-3">
        {groups.map((group) => (
          <div key={group.key} className="min-w-0">
            <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {group.title}
              {group.items.length > 0 && <span className="tabular-nums"> {group.items.length}</span>}
            </h3>
            {group.items.length ? (
              <ul className="mt-1.5 space-y-1">
                {group.items.map((card) => (
                  <li key={card.id}>
                    <button
                      type="button"
                      onClick={() => onOpen(card)}
                      className="w-full text-left rounded-lg px-2 py-1.5 -mx-2 hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring outline-none"
                    >
                      <span className="block text-sm font-medium leading-snug break-words">{card.title}</span>
                      <span className="block text-xs text-muted-foreground tabular-nums">
                        {kindLabel(card.kind)}
                        {card.due_date ? ` · ${formatDue(card.due_date)}` : ""}
                        {group.showStage ? ` · ${stageLabel(card.stage)}` : ""}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1.5 text-sm text-muted-foreground">{group.empty}</p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
