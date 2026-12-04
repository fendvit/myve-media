import { useReducedMotion } from "framer-motion";
import FlowPanel from "@/components/site/FlowPanel";
import { BrowserFrame, PhoneFrame } from "@/components/site/Devices";
import { cn } from "@/lib/utils";

/**
 * The system as one composed scene (rebuilt 2026-12-04 evening; Vít on the morphing frame:
 * „pořád takový jako jenom náhodně hozený“). All parts are on the table at once and stay where
 * they are: a browser at the back (Blaze's site), the automation card in front on the left, a phone
 * in front on the right (eAutoškola, switching to MYVE Portál for „Péče“). The active part comes
 * forward and sharpens; the others step back a little and soften: the blur is the focus.
 */
export const SYSTEM_STATES = [
  { key: "web", label: "Web", caption: "Blaze · landing page pro studio AI automatizací" },
  { key: "flow", label: "Automatizace", caption: "Poptávka se zapíše a zákazník dostane odpověď sám od sebe" },
  { key: "app", label: "Aplikace", caption: "eAutoškola · aplikace pro žáky autoškol (Android a iPhone)" },
  { key: "care", label: "Péče", caption: "MYVE Portál · průběh projektu a chat s námi v telefonu" },
] as const;

const PART = ["web", "flow", "phone", "phone"] as const;

const SystemScene = ({ active, settled }: { active: number; settled: boolean }) => {
  const reduced = useReducedMotion();
  const on = PART[active];
  const look = (part: (typeof PART)[number]) => {
    const focus = part === on;
    return cn(
      "absolute transition-[transform,opacity,filter] duration-700 ease-[cubic-bezier(.2,.7,.2,1)] will-change-transform",
      focus ? "z-30" : "brightness-[0.97] saturate-[0.85]",
      !reduced && (focus ? "scale-100 blur-0" : "scale-[0.96] blur-[1.2px]"),
    );
  };

  return (
    <div className="relative h-full w-full" aria-hidden={false}>
      {/* browser at the back, top left */}
      <div className={cn(look("web"), "left-0 top-[2%] w-[80%] origin-top-left", on !== "web" && "z-10")}>
        <BrowserFrame address="blaze.codes">
          <img src="/system/blaze-web.webp" alt="Web Blaze, který postavilo studio MYVE" width={1280} height={720} className="absolute inset-0 h-full w-full object-cover object-top" decoding="async" {...{ fetchpriority: "high" }} />
        </BrowserFrame>
      </div>

      {/* the automation as an app window, in front on the left */}
      <div className={cn(look("flow"), "left-0 bottom-[2%] w-[64%] sm:left-[3%] sm:w-[56%] origin-bottom-left", on !== "flow" && "z-20")}>
        <div className="overflow-hidden rounded-[14px] bg-[var(--device)] p-px shadow-[0_40px_60px_-34px_rgb(0_0_0/0.45)]">
          <div className="overflow-hidden rounded-[13px] aspect-[1.45]">
            <FlowPanel compact run={on === "flow" && settled} />
          </div>
        </div>
      </div>

      {/* the phone in front on the right: the app, then the portal */}
      <div className={cn(look("phone"), "right-0 bottom-0 w-[34%] sm:w-[30%] origin-bottom-right", on !== "phone" && "z-20")}>
        <PhoneFrame>
          <img src="/system/eautoskola-app.webp" alt="Aplikace eAutoškola pro žáky" width={720} height={1558} className="absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-500" style={{ opacity: active === 3 ? 0 : 1 }} loading="lazy" decoding="async" />
          <img src="/system/portal-chat.webp" alt="MYVE Portál: chat klienta se studiem" width={640} height={1385} className="absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-500" style={{ opacity: active === 3 ? 1 : 0 }} loading="lazy" decoding="async" />
        </PhoneFrame>
      </div>
    </div>
  );
};

export default SystemScene;
