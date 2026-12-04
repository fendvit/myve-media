import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import GradientRimButton from "@/components/ui/GradientRimButton";
import { cn } from "@/lib/utils";

/**
 * „Naše práce“ — the real work, placed plainly on the page (Vít, 2026-12-04: photos, mockups,
 * designs, like now). Scattered, three sizes, wide gaps, flush to the screen edges; the text
 * sits beside or under each picture, never over it. Data: table `projects` by sort_order.
 */
type Project = {
  id: string;
  title: string;
  slug: string | null;
  description: string | null;
  image_url: string | null;
  external_url: string | null;
  category: string | null;
};

/** One plain line: the first sentence, or the part before a colon when the sentence runs long. */
export const oneLine = (d?: string | null) => {
  if (!d) return "";
  const first = d.split(/(?<=[.!?])\s/)[0].trim();
  if (first.length <= 120) return first.replace(/\.$/, "");
  const head = first.split(":")[0].trim();
  return head.length <= 120 ? head : first.slice(0, 117).replace(/\s+\S*$/, "") + "…";
};

export const isConcept = (p: Pick<Project, "description">) => /vlastní koncept/i.test(p.description ?? "");

const LAYOUT = [
  // picture width + where it hangs, text side (desktop); phones: alternate edges
  { fig: "w-[92%] lg:w-[64%] mr-auto", text: "lg:absolute lg:right-[4vw] lg:bottom-0 lg:w-[26%]", wrap: "lg:pb-0" },
  { fig: "w-[86%] lg:w-[46%] ml-auto", text: "lg:absolute lg:left-[6vw] lg:top-[18%] lg:w-[28%]", wrap: "lg:-mt-[4vh]" },
  { fig: "w-[92%] lg:w-[56%] mr-auto lg:ml-[14vw]", text: "lg:absolute lg:right-[4vw] lg:top-[40%] lg:w-[22%]", wrap: "" },
];

export const Piece = ({ p, i }: { p: Project; i: number }) => {
  const ref = useRef<HTMLElement>(null);
  const reduced = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  // drift only on a desktop, where the text sits beside the picture; on a phone it sits under it
  const [wide] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  const still = reduced || !wide;
  const y = useTransform(scrollYProgress, [0, 1], still ? [0, 0] : [i % 2 ? 48 : 28, i % 2 ? -48 : -28]);
  const L = LAYOUT[i % LAYOUT.length];
  const flushLeft = L.fig.includes("mr-auto") && !L.fig.includes("lg:ml-");
  const to = p.slug ? `/projekty/${p.slug}` : undefined;

  const picture = (
    <motion.figure
      style={{ y }}
      className={cn("relative", L.fig)}
      initial={reduced ? false : { clipPath: "inset(14% 0% 0% 0%)", opacity: 0.3 }}
      whileInView={{ clipPath: "inset(0% 0% 0% 0%)", opacity: 1 }}
      viewport={{ once: true, margin: "-12% 0px" }}
      transition={{ duration: 1, ease: [0.65, 0, 0.35, 1] }}
    >
      <img
        src={p.image_url ?? ""}
        alt={`${p.title}: ukázka projektu`}
        width={1900}
        height={957}
        loading="lazy"
        decoding="async"
        className={cn(
          "block w-full aspect-[1900/957] object-cover object-top bg-white border-[rgb(var(--ink-rgb)/0.1)]",
          flushLeft ? "rounded-r-[10px] border-y border-r" : "rounded-l-[10px] border-y border-l",
          "lg:rounded-[10px] lg:border",
          // on a desktop the first picture still touches the left edge
          i === 0 && "lg:rounded-l-none lg:border-l-0",
          i === 1 && "lg:rounded-r-none lg:border-r-0",
        )}
      />
    </motion.figure>
  );

  return (
    <article ref={ref} className={cn("relative", L.wrap)}>
      {to ? (
        <Link to={to} aria-label={`${p.title}: detail projektu`} tabIndex={-1} className="block">
          {picture}
        </Link>
      ) : (
        picture
      )}
      <div className={cn("px-4 sm:px-6 mt-5 lg:mt-0 lg:px-0", L.text, !flushLeft && "text-left")}>
        {isConcept(p) && (
          <span className="inline-block mb-2 rounded-md border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground">
            Vlastní koncept
          </span>
        )}
        <h3 className="t-h3 text-foreground">{p.title}</h3>
        <p className="text-muted-foreground leading-relaxed mt-2 max-w-[40ch]">{oneLine(p.description)}</p>
        <div className="mt-1 flex flex-wrap gap-x-6">
          {to && (
            <Link to={to} className="link-arrow text-[15px]">
              Detail projektu <ArrowRight className="w-4 h-4" aria-hidden />
            </Link>
          )}
          {p.external_url && !isConcept(p) && (
            <a href={p.external_url} target="_blank" rel="noopener noreferrer" className="link-arrow text-[15px]">
              {new URL(p.external_url).hostname.replace(/^www\./, "")} <ArrowUpRight className="w-4 h-4" aria-hidden />
            </a>
          )}
        </div>
      </div>
    </article>
  );
};

const WorkScatter = () => {
  const { data } = useQuery({
    queryKey: ["work-projects"],
    queryFn: async () => {
      const { data, error } = await supabase.from("projects").select("*").order("sort_order", { ascending: true }).limit(3);
      if (error) throw error;
      return data as Project[];
    },
  });

  return (
    <section id="portfolio" aria-labelledby="work-h" className="relative overflow-x-clip pt-[calc(var(--sec)*0.6)] pb-[var(--sec)]">
      <div className="container mx-auto px-4 sm:px-6 lg:px-12 flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
        <h2 id="work-h" className="t-h2 text-foreground">Naše práce</h2>
        <Link to="/projekty" className="link-arrow text-base">
          Všechny projekty <ArrowRight className="w-4 h-4" aria-hidden />
        </Link>
      </div>
      <div className="mt-12 lg:mt-20 flex flex-col gap-20 lg:gap-[22vh]">
        {(data ?? []).map((p, i) => (
          <Piece key={p.id} p={p} i={i} />
        ))}
        {!data && <div className="h-[60vw] max-h-[640px]" aria-hidden />}
      </div>
      <div className="container mx-auto px-4 sm:px-6 lg:px-12 mt-16 lg:mt-24 flex justify-center">
        <GradientRimButton
          variant="filled"
          size="lg"
          className="w-full min-[480px]:w-auto"
          renderInner={({ className, children }) => (
            <Link to="/projekty" className={className}>
              {children}
            </Link>
          )}
        >
          Prohlédnout všechny projekty
          <ArrowRight className="btn__arrow w-[18px] h-[18px]" aria-hidden />
        </GradientRimButton>
      </div>
    </section>
  );
};

export default WorkScatter;
