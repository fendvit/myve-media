/**
 * Hero orbit frame sequence: Vít turning once around, cut out of the stage (transparent
 * WebP), so the hero can put text BEHIND him (his ask, 2026-12-03). Cut with BiRefNet from
 * the original 4K frames; every frame is the same crop of the frame (CUT_BOX), so the
 * figure never jumps between frames. Rebuild: scripts/hero-cutouts.md.
 */
import { createFrameSequence } from "@/lib/frameSequence";

// The captured sequence runs slightly past a full 360° (frames 109-121 over-rotate to a
// side profile). We stop at 108, where he faces front again.
export const FRAME_COUNT = 108;

/** Width / height of every cut frame (the crop box of the 3840×2160 source: 960 × 1760). */
export const CUT_ASPECT = 960 / 1760;

const pad = (n: number) => String(n).padStart(3, "0");

const orbit = createFrameSequence({
  count: FRAME_COUNT,
  src: (index, variant) => `/frames/cut/${variant}/orbit_${pad(index + 1)}.webp`,
});

export const frameSrc = orbit.frameSrc;
export const onFrameLoaded = orbit.onFrameLoaded;
export const preloadOrbitFrames = orbit.preload;
export const getNearestFrame = orbit.getNearestFrame;
export const firstFrame = orbit.firstFrame;
