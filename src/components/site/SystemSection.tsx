import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { motion, useReducedMotion, useScroll, useSpring } from "framer-motion";
import { ArrowRight } from "lucide-react";
import SystemScene from "@/components/site/SystemScene";
import Ribbon from "@/components/site/Ribbon";
import ConsultationDialog from "@/components/ConsultationDialog";
import GradientRimButton from "@/components/ui/GradientRimButton";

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

/**
 * The ribbon box behind the device, in px relative to the device column: from the window's left
 * edge to its right edge, fully lit from just before the device, faded out over the text column
 * (Vít, 2026-12-04 + 2026-12-14: „na stranách je to prostě uřízlý … spíš to jde přes tu stránku“).
 */
export const ribbonBox = (colLeft: number, colRight: number, vw: number, textEnd: number): CSSProperties => {
  const fadeFrom = Math.max(0, textEnd - 40); // px from the window's left edge
  const fadeTo = Math.max(fadeFrom + 120, colLeft + 24);
  const mask = `linear-gradient(90deg, transparent ${fadeFrom}px, #000 ${fadeTo}px)`;
  return { left: -colLeft, right: -(vw - colRight), maskImage: mask, WebkitMaskImage: mask };
};

const SystemSection = () => {
  const reduced = useReducedMotion();
  const listRef = useRef<HTMLOListElement>(null);
  const rowRefs = useRef<(HTMLLIElement | null)[]>([]);
  const dotRefs = useRef<(HTMLSpanElement | null)[]>([]);
  // the line runs exactly from the first dot's centre to the last one's (it used to hang past
  // the last step and read as cut off; Vít, 2026-12-04: „ta line je úplně useknutá“)
  const [line, setLine] = useState<{ top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const ol = listRef.current;
    if (!ol) return;
    const measure = () => {
      const dots = dotRefs.current.filter(Boolean) as HTMLSpanElement[];
      if (dots.length < 2) return;
      const o = ol.getBoundingClientRect().top;
      const c = (d: HTMLSpanElement) => { const r = d.getBoundingClientRect(); return r.top - o + r.height / 2; };
      const a = c(dots[0]);
      setLine({ top: a, height: c(dots[dots.length - 1]) - a });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(ol);
    return () => ro.disconnect();
  }, []);
  // the ribbon box spans the whole window width; its left part fades out over the text column
  const stageColRef = useRef<HTMLDivElement>(null);
  const [beam, setBeam] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => {
    const col = stageColRef.current;
    const ol = listRef.current;
    if (!col || !ol) return;
    const measure = () => {
      const c = col.getBoundingClientRect();
      if (!c.width) return setBeam(null);
      setBeam(ribbonBox(c.left, c.right, document.documentElement.clientWidth, ol.getBoundingClientRect().right));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(col);
    ro.observe(ol);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, []);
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
            <span
              aria-hidden
              className="absolute left-[9px] sm:left-[13px] w-[3px] rounded-full bg-[rgb(var(--ink-rgb)/0.08)] overflow-hidden"
              style={line ? { top: line.top, height: line.height } : { top: 0, height: 0 }}
            >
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
                    ref={(el) => (dotRefs.current[i] = el)}
                    aria-hidden
                    className="z-10 absolute -left-8 sm:-left-12 -top-[3px] sm:-top-[7px] w-[21px] sm:w-[29px] h-[21px] sm:h-[29px] rounded-full border-[3px] border-background"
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

          {/* desktop: one device that turns into the step being read */}
          <div ref={stageColRef} className="hidden lg:block">
            <div className="sticky top-[14vh] h-[min(72vh,44rem)] w-full">
              <div className="relative h-full overflow-visible">
                {/* the ribbon runs out to the screen's right edge and fades in from behind the text: no hard end */}
                <Ribbon className="inset-y-[8%]" style={beam ?? { left: "-30%", right: "-30%" }} angle={-8} top={46} far={false} />
                <div className="relative h-full">
                  <SystemScene active={active} settled={settled} />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-14 lg:mt-20 flex flex-col min-[480px]:flex-row min-[480px]:items-center gap-3">
          <ConsultationDialog source="system">
            <GradientRimButton as="button" variant="filled" size="lg">
              Konzultace zdarma
              <ArrowRight className="btn__arrow w-[18px] h-[18px]" aria-hidden />
            </GradientRimButton>
          </ConsultationDialog>
          <GradientRimButton
            variant="outline"
            size="lg"
            renderInner={({ className, children }) => (
              <Link to="/projekty" className={className}>
                {children}
              </Link>
            )}
          >
            Všechny naše projekty
            <ArrowRight className="btn__arrow w-[18px] h-[18px]" aria-hidden />
          </GradientRimButton>
        </div>
      </div>
    </section>
  );
};

export default SystemSection;
