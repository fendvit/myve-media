import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion, useScroll, useSpring } from "framer-motion";
import { ArrowRight } from "lucide-react";
import MorphStage from "@/components/site/MorphStage";
import Ribbon from "@/components/site/Ribbon";

/**
 * „Jedna poptávka, celá cesta“: the system explained as the path one inquiry takes.
 * The ribbon runs down the left of the four steps and fills as you read. On a desktop
 * the hero's frame sits beside the steps and turns into whichever step is being read.
 */
const STEPS = [
  {
    n: "01",
    title: "Zákazník vás najde a pošle poptávku",
    text: "Firemní web na míru s technickým SEO, napojený na e-mail a nástroje, které používáte. Běžný web spouštíme do 14 dnů od zadání.",
    link: { to: "/tvorba-webu", label: "Tvorba webů" },
  },
  {
    n: "02",
    title: "Poptávka se sama zapíše a zákazník hned dostane odpověď",
    text: "Práci, kterou dnes někdo dělá ručně a pořád stejně, převezme software. Postavíme ho na nástrojích, které už ve firmě máte.",
    link: { to: "/automatizace-pro-firmy", label: "Automatizace pro firmy" },
  },
  {
    n: "03",
    title: "Zákazníci i zaměstnanci pracují ve vaší aplikaci",
    text: "Mobilní aplikace pro Android a iPhone, webové aplikace a interní systémy pro chvíle, kdy hotové řešení nestačí.",
    link: { to: "/aplikace-na-miru", label: "Aplikace na míru" },
  },
  {
    n: "04",
    title: "A my se staráme, aby to celé fungovalo dál",
    text: "Údržba, zabezpečení a doména v jednom měsíčním poplatku. Průběh vidíte v aplikaci MYVE Portál a na každou zprávu odpovíme do jednoho pracovního dne.",
    link: { to: "/sluzby", label: "Všechny služby" },
  },
];

const SystemSection = () => {
  const reduced = useReducedMotion();
  const listRef = useRef<HTMLOListElement>(null);
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [active, setActive] = useState(0);
  const [settled, setSettled] = useState(true);

  const { scrollYProgress } = useScroll({ target: listRef, offset: ["start 70%", "end 60%"] });
  const fill = useSpring(scrollYProgress, { stiffness: 120, damping: 30, restDelta: 0.001 });

  // the step whose middle is closest to the middle of the screen is the one being read
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            const i = Number((e.target as HTMLElement).dataset.i);
            setActive((prev) => {
              if (prev !== i) {
                setSettled(false);
                window.setTimeout(() => setSettled(true), 950);
              }
              return i;
            });
          }
        });
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    rowRefs.current.forEach((r) => r && io.observe(r));
    return () => io.disconnect();
  }, []);

  return (
    <section id="sluzby" aria-labelledby="system-h" className="relative overflow-x-clip pt-[var(--sec)] pb-[calc(var(--sec)*0.7)]">
      <div className="container mx-auto px-4 sm:px-6 lg:px-12">
        <div className="max-w-3xl">
          <h2 id="system-h" className="t-h2 text-foreground">Jedna poptávka a celá její cesta</h2>
          <p className="t-lead text-muted-foreground mt-5 max-w-2xl">
            Co pro vás postavíme, ukážeme na tom nejdůležitějším: na zákazníkovi, který vás hledá. Každá část navazuje na tu předchozí.
          </p>
        </div>

        <div className="mt-14 lg:mt-20 grid lg:grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] gap-12 lg:gap-20">
          <ol ref={listRef} className="relative pl-8 sm:pl-12">
            {/* the ribbon as a line: grey track, filled in the logo's colours as you read */}
            <span aria-hidden className="absolute left-[9px] sm:left-[13px] top-2 bottom-2 w-[3px] rounded-full bg-[rgb(var(--ink-rgb)/0.08)] overflow-hidden">
              <motion.span
                className="absolute inset-0 origin-top"
                style={{ scaleY: reduced ? 1 : fill, background: "linear-gradient(180deg, var(--rb-coral), var(--rb-rose) 35%, var(--rb-magenta) 65%, var(--rb-violet))" }}
              />
            </span>
            {STEPS.map((s, i) => (
              <li
                key={s.n}
                ref={(el) => (rowRefs.current[i] = el)}
                data-i={i}
                className="relative py-8 sm:py-10 lg:py-[14vh] lg:first:pt-4 transition-opacity duration-500 lg:opacity-[var(--o)]"
                style={{ ["--o" as string]: i === active ? 1 : 0.38 }}
              >
                <div className="relative">
                  <span
                    aria-hidden
                    className="absolute -left-8 sm:-left-12 -top-[3px] sm:-top-[7px] w-[21px] sm:w-[29px] h-[21px] sm:h-[29px] rounded-full border-[3px] border-background"
                    style={{ background: ["var(--rb-coral)", "var(--rb-rose)", "var(--rb-magenta)", "var(--rb-violet)"][i] }}
                  />
                  <p className="t-num text-sm text-muted-foreground">{s.n}</p>
                  <h3 className="t-h3 text-foreground mt-2 max-w-[28ch]">{s.title}</h3>
                  <p className="text-muted-foreground text-base sm:text-[1.075rem] leading-relaxed mt-3 max-w-[46ch]">{s.text}</p>
                  <Link to={s.link.to} className="link-arrow mt-3 text-[15px]">
                    {s.link.label}
                    <ArrowRight className="w-4 h-4" aria-hidden />
                  </Link>
                </div>
              </li>
            ))}
          </ol>

          {/* desktop: the frame follows the step being read */}
          <div className="hidden lg:block">
            <div className="sticky top-[14vh] h-[72vh]">
              <div className="relative h-full overflow-visible">
                <Ribbon className="-inset-x-[30%] inset-y-[8%]" angle={-8} top={50} far={false} />
                <div className="relative h-full">
                  <MorphStage active={active} settled={settled} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default SystemSection;
