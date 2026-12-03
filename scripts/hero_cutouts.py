r"""Hero cut-out frames: Vít without the stage, so the hero can put the MYVE wordmark behind him.

1. cut:    python -I hero_cutouts.py cut  <dir-with-RGBA-pngs>   (needs `pip install "rembg[gpu]"`;
           reads public/frames/desktop/orbit_001..108.webp from git history or a copy, see README below)
2. export: python hero_cutouts.py export <dir-with-RGBA-pngs>
           -> public/frames/cut/{desktop,mobile}/orbit_001..108.webp

Every frame is cropped to the same box of the 3840x2160 source (BOX), so the figure never moves
between frames; src/lib/orbitFrames.ts CUT_ASPECT must match BOX. The original 4K frames were
deleted from public/ on 2026-12-03 (only the hero used them); they are in git before that date:
  git show 3212ba3:public/frames/desktop/orbit_001.webp > orbit_001.webp
"""
import os, sys
from PIL import Image

BOX = (1440, 300, 2400, 2060)          # x0, y0, x1, y1 in the 3840x2160 frame: 960 x 1760
SIZES = {"desktop": (840, 1540), "mobile": (600, 1100)}
COUNT = 108
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def cut(out_dir: str, src_dir: str) -> None:
    from rembg import new_session, remove
    os.makedirs(out_dir, exist_ok=True)
    s = new_session("birefnet-general", providers=["CUDAExecutionProvider", "CPUExecutionProvider"])
    for i in range(1, COUNT + 1):
        p = os.path.join(out_dir, f"{i:03d}.png")
        if not os.path.exists(p):
            remove(Image.open(os.path.join(src_dir, f"orbit_{i:03d}.webp")).convert("RGB"), session=s).save(p)


def export(cut_dir: str) -> None:
    union = None
    for i in range(1, COUNT + 1):
        p = os.path.join(cut_dir, f"{i:03d}.png")
        if not os.path.exists(p):
            continue
        bb = Image.open(p).split()[-1].point(lambda v: 255 if v > 8 else 0).getbbox()
        if bb:
            union = bb if union is None else (min(union[0], bb[0]), min(union[1], bb[1]), max(union[2], bb[2]), max(union[3], bb[3]))
    print("figure union box", union, "crop box", BOX)
    if union and not (union[0] >= BOX[0] and union[1] >= BOX[1] and union[2] <= BOX[2] and union[3] <= BOX[3]):
        sys.exit("the figure leaves BOX: widen it (and CUT_ASPECT in src/lib/orbitFrames.ts)")
    for variant, size in SIZES.items():
        d = os.path.join(REPO, "public", "frames", "cut", variant)
        os.makedirs(d, exist_ok=True)
        total = 0
        for i in range(1, COUNT + 1):
            p = os.path.join(cut_dir, f"{i:03d}.png")
            if not os.path.exists(p):
                continue
            im = Image.open(p).crop(BOX).resize(size, Image.LANCZOS)
            o = os.path.join(d, f"orbit_{i:03d}.webp")
            im.save(o, "WEBP", quality=80, alpha_quality=90, method=6)
            total += os.path.getsize(o)
        print(variant, size, round(total / 1e6, 2), "MB")


if __name__ == "__main__":
    if sys.argv[1] == "cut":
        cut(sys.argv[2], sys.argv[3])
    else:
        export(sys.argv[2])
