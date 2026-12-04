import { useId, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Questions a firm owner asks before calling. Answers only from what is true (brief 2026-12-04).
 * Rows on the page background, a faint line between them; the answer rolls open and shut
 * (grid rows), the round plus turns into a minus (Vít's FAQ rules from Blaze, 2026-11-23).
 */
export const HOME_FAQ = [
  {
    q: "Kolik to bude stát?",
    a: "Cenu znáte předem a písemně, ještě než začneme. Záleží na rozsahu, proto ji spolu určíme na bezplatné konzultaci; když se později rozhodnete pro něco navíc, víte dopředu, kolik to bude stát.",
  },
  {
    q: "Jak dlouho trvá, než bude web hotový?",
    a: "Běžný firemní web spouštíme do 14 dnů od zadání. Automatizace a aplikace stavíme po částech a termín každé části máte ve smlouvě.",
  },
  {
    q: "Komu patří web a doména?",
    a: "Vám. Doména je vždy vaše, web si můžete kdykoli odkoupit i se zdrojovým kódem, a pokud bychom spolupráci ukončili my, předáme vám ho zdarma.",
  },
  {
    q: "Pracujete jen pro firmy z okolí Jaroměře?",
    a: "Ne. Sídlíme v Jaroměři a pracujeme pro firmy z celé České republiky. Většina spolupráce probíhá na dálku, přes telefon a aplikaci MYVE Portál.",
  },
  {
    q: "Co když se po spuštění něco pokazí nebo budete potřebovat změnu?",
    a: "Napíšete nám v MYVE Portálu nebo zavoláte. Na každou zprávu odpovídáme do jednoho pracovního dne; údržba a zabezpečení jsou součástí měsíčního poplatku.",
  },
];

const Row = ({ q, a }: { q: string; a: string }) => {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <li className="border-b border-border last:border-b-0">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((o) => !o)}
          className="group w-full flex items-center justify-between gap-6 py-6 text-left font-display font-semibold text-[1.08rem] sm:text-xl tracking-tight text-foreground"
        >
          <span>{q}</span>
          <span
            aria-hidden
            className={cn(
              "relative grid place-items-center shrink-0 w-10 h-10 rounded-full border transition-[transform,background-color,border-color] duration-300",
              open ? "bg-foreground border-foreground rotate-180" : "border-[rgb(var(--ink-rgb)/0.2)] group-hover:rotate-90",
            )}
          >
            <span className={cn("absolute w-3.5 h-[2px] rounded", open ? "bg-background" : "bg-foreground")} />
            <span className={cn("absolute w-[2px] h-3.5 rounded transition-transform duration-300", open ? "scale-y-0 bg-background" : "bg-foreground")} />
          </span>
        </button>
      </h3>
      <div id={id} role="region" className="fold" data-open={open}>
        <div>
          <p className="pb-7 pr-14 text-muted-foreground leading-relaxed max-w-[62ch]">{a}</p>
        </div>
      </div>
    </li>
  );
};

/** The same rows for any page with questions (service pages, AI check). */
export const FaqList = ({ items }: { items: { q: string; a: string }[] }) => (
  <ul>
    {items.map((f) => (
      <Row key={f.q} {...f} />
    ))}
  </ul>
);

const HomeFaq = () => (
  <section aria-labelledby="faq-h" className="pb-[var(--sec)]">
    <div className="container mx-auto px-4 sm:px-6 lg:px-12 grid lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-8 lg:gap-20">
      <h2 id="faq-h" className="t-h2 text-foreground">Na co se nás firmy ptají</h2>
      <FaqList items={HOME_FAQ} />
    </div>
  </section>
);

export default HomeFaq;
