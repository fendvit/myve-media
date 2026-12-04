import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import Seo from "@/components/Seo";
import Finale from "@/components/site/Finale";
import RibbonSteps from "@/components/site/RibbonSteps";
import { HOW_AFTER, HOW_STEPS, PAGES } from "@/seo/content";

/**
 * /jak-to-delame (rehaul 2026-12-04). The same grammar as the home's „Jedna poptávka“: the
 * ribbon as a line down the four steps, filling as you read; each step = a big line, what you
 * have settled after it, then the detail. Words in src/seo/content.ts (HOW_STEPS, HOW_AFTER),
 * shared with the static HTML for crawlers.
 */
const HowWeWork = () => {


  return (
    <div className="min-h-screen bg-background">
      <Seo title={PAGES.how.title} description={PAGES.how.description} path="/jak-to-delame" />
      <Navbar />
      <main>
        <section className="pt-28 lg:pt-40 pb-6 lg:pb-10">
          <div className="container mx-auto px-4 sm:px-6 lg:px-12">
            <h1 className="t-hero text-foreground max-w-4xl">Od zadání ke spuštění bez překvapení</h1>
            <p className="t-lead text-muted-foreground mt-6 max-w-2xl">
              Firmy se u vývoje nejčastěji obávají, že se práce protáhne, že cena nakonec bude jiná a že dostanou něco jiného, než čekaly.
              Proto má naše spolupráce čtyři kroky, a po každém z nich víte, co dostanete, kdy a za kolik.
            </p>
          </div>
        </section>

        <section aria-label="Čtyři kroky spolupráce" className="py-[calc(var(--sec)*0.6)]">
          <div className="container mx-auto px-4 sm:px-6 lg:px-12">
            <RibbonSteps
              className="max-w-4xl"
              titleClass="t-h2 text-[clamp(1.6rem,4.6vw,2.8rem)]"
              gap="pb-16 lg:pb-24"
              steps={HOW_STEPS.map((s) => ({
                title: s.title,
                text: (
                  <>
                    <p className="font-display font-semibold text-lg text-foreground">{s.badge.title}</p>
                    <p className="mt-3">{s.body}</p>
                  </>
                ),
              }))}
            />
          </div>
        </section>

        <section aria-labelledby="after-h" className="surface-ink py-[var(--sec)]">
          <div className="container mx-auto px-4 sm:px-6 lg:px-12 grid lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-10 lg:gap-20">
            <div>
              <h2 id="after-h" className="t-h2">{HOW_AFTER.h2}</h2>
              <p className="t-lead text-muted-foreground mt-5 max-w-md">{HOW_AFTER.lead}</p>
              <Link to="/sluzby" className="link-arrow mt-6 text-base">
                Všechny služby <ArrowRight className="w-4 h-4" aria-hidden />
              </Link>
            </div>
            <ul className="divide-y divide-[rgb(255_255_255/0.12)]">
              {HOW_AFTER.items.map((it) => (
                <li key={it.title} className="py-7 first:pt-0 last:pb-0">
                  <h3 className="t-h3 text-white">{it.title}</h3>
                  <p className="mt-2 text-muted-foreground leading-relaxed max-w-[50ch]">{it.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <Finale
          source="how-we-work"
          extra={
            <Link to="/projekty" className="link-arrow mt-8 text-[15px]">
              Naše projekty <ArrowRight className="w-4 h-4" aria-hidden />
            </Link>
          }
        />
      </main>
      <Footer />
    </div>
  );
};

export default HowWeWork;
