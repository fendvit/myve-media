import { useLayoutEffect } from "react";
import { useLocation } from "react-router-dom";
import { jumpToTop } from "@/lib/pageTransition";

// A new page opens at its top, at once. Until 2026-12-03 this was a smooth window.scrollTo,
// which Lenis overrode with its own stored position: back on the homepage via the logo, the
// page opened somewhere in the middle. pageTransition.ts already jumps inside the view
// transition; this covers browsers without one and links with a #section (Index scrolls there).
const ScrollToTop = () => {
  const { pathname, hash } = useLocation();

  useLayoutEffect(() => {
    if (!hash) jumpToTop();
  }, [pathname, hash]);

  return null;
};

export default ScrollToTop;
