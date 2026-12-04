import type { ComponentProps, ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import ConsultationDialog from "@/components/ConsultationDialog";
import CallLink from "@/components/CallLink";
import GradientRimButton from "@/components/ui/GradientRimButton";
import Ribbon from "@/components/site/Ribbon";

/** The close: the ribbon comes back (bookend to the hero), one line, the same two ways in. */
const Finale = ({
  source = "finale",
  defaultGoal,
  extra,
}: {
  source?: string;
  defaultGoal?: ComponentProps<typeof ConsultationDialog>["defaultGoal"];
  /** a quiet line under the buttons, e.g. the next page to read */
  extra?: ReactNode;
}) => (
  <section id="contact" aria-labelledby="finale-h" className="relative overflow-hidden py-[var(--sec)]">
    <Ribbon className="inset-0" angle={-9} top={52} />
    <div className="relative container mx-auto px-4 sm:px-6 lg:px-12">
      {/* a frosted panel: the ribbon blurs behind it, the words and buttons stay sharp on top */}
      <div className="finale-panel mx-auto max-w-3xl rounded-[24px] px-6 py-12 sm:px-12 sm:py-16 text-center">
        <h2 id="finale-h" className="t-h2 text-foreground text-[clamp(2.2rem,7vw,4.4rem)]">Začněme jedním rozhovorem</h2>
        <p className="t-lead text-muted-foreground mt-5 mx-auto max-w-xl">
          Nemusíte nic připravovat. Ozveme se do jednoho pracovního dne a společně zjistíme, co pro vaši firmu dává smysl, za kolik a kdy.
        </p>
        <div className="mt-8 flex flex-col min-[480px]:flex-row justify-center gap-3">
          <ConsultationDialog source={source} defaultGoal={defaultGoal}>
            <GradientRimButton as="button" variant="filled" size="lg">
              Konzultace zdarma
              <ArrowRight className="btn__arrow w-[18px] h-[18px]" aria-hidden />
            </GradientRimButton>
          </ConsultationDialog>
          <CallLink source={source} variant="outline" size="lg" />
        </div>
        {extra && <div className="mt-8 flex justify-center">{extra}</div>}
      </div>
    </div>
  </section>
);

export default Finale;
