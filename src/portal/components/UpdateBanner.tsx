/**
 * "Je k dispozici nová verze" bar (Vít, 2026-12-13: the same as in the
 * eAutoškola app). Only in the store apps: on launch and on every return to
 * the app it asks the store whether a newer version exists.
 *
 * Android (Google Play): "Aktualizovat" downloads the new version in the
 * background while the app keeps working; "Restartovat" installs it, otherwise
 * it installs on the next launch. iOS (App Store): "Aktualizovat" opens the
 * app's App Store page, Apple has no in-app download.
 *
 * Never shown on the web. Every store error is swallowed: an update check must
 * never break the app.
 */
import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { X } from "lucide-react";
import type * as AppUpdateModule from "@capawesome/capacitor-app-update";
import { autoUpdateTip, updatePhase, type UpdatePhase } from "../lib/appUpdate";

type Plugin = typeof AppUpdateModule;

export default function UpdateBanner() {
  const [phase, setPhase] = useState<UpdatePhase>("none");
  const [dismissed, setDismissed] = useState(false);
  const [plugin, setPlugin] = useState<Plugin | null>(null);
  const [flexible, setFlexible] = useState(true);

  const platform = Capacitor.getPlatform();
  const isStoreApp = Capacitor.isNativePlatform() && (platform === "android" || platform === "ios");

  useEffect(() => {
    if (!isStoreApp) return undefined;
    let cancelled = false;
    const cleanup: Array<() => void> = [];

    const check = async (p: Plugin, onLaunch: boolean) => {
      // The App Store lookup searches the US store unless told otherwise.
      const info = await p.AppUpdate.getAppUpdateInfo(platform === "ios" ? { country: "CZ" } : undefined);
      if (cancelled) return;
      const next = updatePhase(info);
      // Downloaded during the last run: install now, at launch, when nothing
      // is in progress (eAutoškola does the same).
      if (onLaunch && next === "downloaded") {
        await p.AppUpdate.completeFlexibleUpdate();
        return;
      }
      setFlexible(platform === "android" && Boolean(info.flexibleUpdateAllowed));
      setPhase(next);
    };

    void (async () => {
      const p = await import("@capawesome/capacitor-app-update");
      if (cancelled) return;
      setPlugin(p);
      if (platform === "android") {
        const listener = await p.AppUpdate.addListener("onFlexibleUpdateStateChange", (state) => {
          setPhase(updatePhase({ installStatus: state.installStatus }));
        });
        cleanup.push(() => void listener.remove());
      }
      const { App } = await import("@capacitor/app");
      const resume = await App.addListener("resume", () => {
        void check(p, false).catch(() => undefined);
      });
      cleanup.push(() => void resume.remove());
      await check(p, true);
    })().catch(() => undefined);

    return () => {
      cancelled = true;
      cleanup.forEach((f) => f());
    };
  }, [isStoreApp, platform]);

  if (!plugin || phase === "none") return null;
  if (dismissed && phase === "available") return null;

  const update = () => {
    const action = flexible ? plugin.AppUpdate.startFlexibleUpdate() : plugin.AppUpdate.openAppStore();
    void action.catch(() => void plugin.AppUpdate.openAppStore().catch(() => undefined));
  };

  const buttonClass =
    "shrink-0 min-h-11 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90";

  let content: React.ReactNode;
  if (phase === "downloaded") {
    content = (
      <>
        <p className="flex-1 min-w-0 text-sm font-semibold text-foreground">Nová verze je stažená.</p>
        <button
          type="button"
          className={buttonClass}
          onClick={() => void plugin.AppUpdate.completeFlexibleUpdate().catch(() => undefined)}
        >
          Restartovat
        </button>
      </>
    );
  } else if (phase === "downloading") {
    content = (
      <p className="flex-1 min-w-0 text-sm">
        <strong className="block font-semibold text-foreground">Stahuji novou verzi…</strong>
        <span className="text-xs text-muted-foreground">Aplikaci můžete dál normálně používat.</span>
      </p>
    );
  } else {
    content = (
      <>
        <p className="flex-1 min-w-0 text-sm">
          <strong className="block font-semibold text-foreground">
            Je k dispozici nová verze MYVE Portálu.
          </strong>
          <span className="text-xs text-muted-foreground">
            {autoUpdateTip(platform === "ios" ? "ios" : "android")}
          </span>
        </p>
        <button type="button" className={buttonClass} onClick={update}>
          Aktualizovat
        </button>
        <button
          type="button"
          aria-label="Zavřít"
          onClick={() => setDismissed(true)}
          className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
        >
          <X className="h-[18px] w-[18px]" />
        </button>
      </>
    );
  }

  // Sits above the phone tab bar (~64 px + safe area); on desktop the sidebar
  // layout has no bottom bar, so it drops to the corner.
  return (
    <div
      role="status"
      className="fixed left-1/2 z-50 flex w-[min(520px,calc(100vw-32px))] -translate-x-1/2 items-center gap-2 rounded-2xl border border-border bg-card py-2.5 pl-4 pr-2 shadow-xl motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 lg:bottom-6"
      style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 80px)" }}
    >
      {content}
    </div>
  );
}
