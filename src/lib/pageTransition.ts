/**
 * The change between pages: „zajetí“, the transition Vít picked on the Blaze site (5. 11.:
 * „zajetí nejlepší“). The old page recedes upwards, shrinks a little and darkens; the new one
 * slides up over it as a sheet with rounded top corners. Back plays it the other way round.
 * The navbar keeps its place (its own view-transition-name in index.css).
 *
 * How: the router gets its own browser history, and every change of page it reports is run
 * inside document.startViewTransition, rendered synchronously (flushSync) and scrolled to the
 * top while the browser still shows the snapshot of the old page. So the new page always
 * opens at its top (2026-12-03: back on the homepage via the logo it used to open mid-page,
 * because a smooth window.scrollTo fought Lenis' own scroll position).
 *
 * Browsers without view transitions, and visitors with reduced motion, simply change page.
 */
import { flushSync } from "react-dom";
import { createBrowserHistory } from "@remix-run/router";

/** Jump to the top at once: Lenis first (it keeps its own target), then the window. */
export const jumpToTop = () => {
  window.__lenis?.scrollTo(0, { immediate: true, force: true });
  window.scrollTo(0, 0);
};

const canAnimate = () =>
  typeof document !== "undefined" &&
  typeof document.startViewTransition === "function" &&
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const history = createBrowserHistory({ v5Compat: true });

if (typeof window !== "undefined" && "scrollRestoration" in window.history) {
  // the app sets the scroll itself; the browser's restore would land the page mid-way
  window.history.scrollRestoration = "manual";
}

type Listener = Parameters<typeof history.listen>[0];
const listen = history.listen.bind(history);
history.listen = (fn: Listener) => {
  let path = history.location.pathname;
  return listen((update) => {
    const samePage = update.location.pathname === path;
    path = update.location.pathname;
    // a hash or query change on the same page (/#portfolio) is not a change of page
    if (samePage) return fn(update);
    const show = () => {
      flushSync(() => fn(update));
      if (!update.location.hash) jumpToTop();
    };
    if (!canAnimate()) return show();
    const root = document.documentElement;
    root.toggleAttribute("data-vt-back", update.action === "POP");
    document.startViewTransition(show).finished.finally(() => root.removeAttribute("data-vt-back"));
  });
};
