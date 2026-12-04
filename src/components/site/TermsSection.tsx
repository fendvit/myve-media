import { Link } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight } from "lucide-react";

/**
 * The one ink section, quiet on purpose (no ribbon): what the client has settled before anything is built. Only true
 * terms (brief 2026-12-04). Big line + one sentence per row, no boxes.
 */
const TERMS = [
  { title: "Návrh uvidíte dřív, než začneme programovat", text: "Procházíme ho spolu a upravujeme, dokud nesedí. Bez vašeho schválení se nepokračuje." },
  { title: "Rozsah, termín a cenu máte předem písemně", text: "Když se v průběhu rozhodnete pro něco navíc, víte dopředu, kolik to bude stát." },
  { title: "Nic se nespustí bez vašeho souhlasu", text: "Testovací verzi uvidíte jako první a spouštíme ve chvíli, kdy řeknete, že je hotovo." },
  { title: "Doména i web zůstávají vaše", text: "Web si můžete kdykoli odkoupit i se zdrojovým kódem. Pokud spolupráci ukončíme my, předáme vám ho zdarma." },
];

const TermsSection = () => {
  const reduced = useReducedMotion();
  return (
    <section aria-labelledby="terms-h" className="surface-ink relative overflow-clip py-[var(--sec)]">
      <div className="relative container mx-auto px-4 sm:px-6 lg:px-12">
        <div className="grid lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-10 lg:gap-20">
          <div className="lg:sticky lg:top-[18vh] self-start">
            <h2 id="terms-h" className="t-h2">Víte, do čeho jdete</h2>
            <p className="t-lead text-muted-foreground mt-5 max-w-md">Než se pustíme do práce, máte jasno ve čtyřech věcech.</p>
            <Link to="/jak-to-delame" className="link-arrow mt-6 text-base">
              Jak spolupráce probíhá <ArrowRight className="w-4 h-4" aria-hidden />
            </Link>
          </div>
          <ol className="divide-y divide-[rgb(255_255_255/0.12)]">
            {TERMS.map((t, i) => (
              <motion.li
                key={t.title}
                className="py-8 first:pt-0 last:pb-0 lg:py-10"
                initial={reduced ? false : { opacity: 0, y: 22 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, margin: "-10% 0px" }}
                transition={{ duration: 0.6, delay: 0.05 * i, ease: [0.2, 0.7, 0.2, 1] }}
              >
                <h3 className="t-h3 text-white max-w-[24ch]">{t.title}</h3>
                <p className="mt-3 text-base sm:text-[1.075rem] leading-relaxed text-muted-foreground max-w-[50ch]">{t.text}</p>
              </motion.li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
};

export default TermsSection;
