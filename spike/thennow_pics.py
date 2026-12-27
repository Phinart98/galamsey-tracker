"""The clearest "then" and "now" picture for each square thennow_pick.py chose, colours evened out, and one sheet of pairs.

Run from the repo root: uv run --project pipeline python spike/thennow_pics.py
"""
import concurrent.futures as cf
import json
import os
import sys
import time

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, "pipeline")
sys.path.insert(0, "spike")
import years
from tracker import chips

OUT = "pipeline/out/checks/thennow"
# newest season first for "now", oldest first for "then": a later choice is used only if the first has nothing clear
SPANS = {"then": [("2016-11-01", "2017-03-31"), ("2017-11-01", "2018-03-31")], "now": [("2025-11-01", "2026-03-31"), ("2024-11-01", "2025-03-31")]}
CLEAR, FINALISTS = 0.02, 6
GOOD = 45  # as poor() scores it. Clear pictures mostly score 5 to 45, cloudy or hazy ones 75 and up. Past this the next season is tried too
FOREST = np.array([38.0, 56.0, 40.0])  # the green every picture's forest is brought to


def even(rgb, forest):
    """Shift each colour so the forest matches FOREST, then one shared stretch, so ground colours keep their meaning."""
    v = rgb.astype("float32")
    v += FOREST - np.median(v[forest], axis=0)
    top = np.percentile(v.max(axis=2), 99.5)
    base = FOREST.mean()
    return np.clip(np.where(v > base, base + (v - base) * (235 - base) / max(top - base, 60), v), 0, 255).astype("uint8")


def forest_of(rgb):
    """The darker, not darkest, part of the picture. Older class maps are not safe for this: some call a whole square bare."""
    v = rgb.astype("float32").mean(axis=2)
    lo, hi = np.percentile(v, (20, 60))
    return (v >= lo) & (v <= hi)


def poor(rgb):
    """How bad a picture is, from the picture alone: white cloud, then haze. None = no use (gaps, or a colour lost to zero)."""
    v = rgb.astype("int16")
    lo, hi = v.min(axis=2), v.max(axis=2)
    if (hi == 0).mean() > 0.01 or (lo == 0).mean() > 0.2:
        return None
    white = float(((lo >= 130) & (hi - lo < 30)).mean())
    return white * 1000 + float(np.median(lo[forest_of(rgb)]))  # 1% white cloud counts like 10 steps of haze


def read(fn, *a):
    for wait in (3, 10, 25, 0):
        try:
            return fn(*a)
        except chips.RasterioIOError:
            if not wait:
                raise
            time.sleep(wait)


def cloud_map(n, item, bbox):
    """Kept on disk, so a dropped connection does not mean reading every date again."""
    path = f"{OUT}/scl/{n}-{item.id}.npy"
    if not os.path.exists(path):
        np.save(path, read(chips._read, item.assets["scl"].href, bbox)[0])
    return np.load(path)


def picture(area, epoch):
    name = f"{OUT}/{area['n']}-{epoch}"
    if os.path.exists(name + ".json"):
        return
    bbox, final, looked = chips._bbox(area["lon"], area["lat"], 2.5), [], 0
    for start, end in SPANS[epoch]:
        with years._searches:
            items = [i for i in chips.search(bbox, start, end, 40) if i.assets["scl"].href.startswith("https")]  # s3:// charges the reader
        best = []
        for i in items:
            scl = cloud_map(area["n"], i, bbox)
            if (scl == 0).mean() <= chips.MAX_NODATA:
                best.append((float(np.isin(scl, chips.CLOUDY_SCL).mean()), i))
        looked += len(best)
        best.sort(key=lambda b: b[0])
        for cloud, i in [b for b in best if b[0] <= CLEAR][:FINALISTS]:
            rgb = np.moveaxis(read(chips._read, i.assets["visual"].href, bbox), 0, -1)
            if poor(rgb) is not None:
                final.append((poor(rgb), cloud, i, rgb))
        if final and min(f[0] for f in final) <= GOOD:
            break
    if not final:
        print(name, "no usable picture", flush=True)
        return
    score, cloud, i, rgb = min(final, key=lambda f: f[0])
    Image.fromarray(rgb).save(name + "-raw.png")
    Image.fromarray(even(rgb, forest_of(rgb))).save(name + ".png")
    with open(name + ".json", "w") as f:
        json.dump({"date": i.datetime.date().isoformat(), "cloud": round(cloud, 3), "poor": round(score, 1), "looked_at": looked}, f)
    print(name, i.datetime.date(), f"poor {score:.0f}, of {looked} dates", flush=True)


if __name__ == "__main__":
    os.makedirs(f"{OUT}/scl", exist_ok=True)
    areas = json.load(open(f"{OUT}/areas.json", encoding="utf8"))
    with cf.ThreadPoolExecutor(4) as pool:
        for f in [pool.submit(picture, a, e) for a in areas for e in SPANS]:
            try:
                f.result()
            except Exception as e:
                print("FAILED, run again:", repr(e)[:120], flush=True)
    font = ImageFont.truetype("arial.ttf", 24)
    for half, part in enumerate((areas[:4], areas[4:])):
        s = Image.new("RGB", (2 * 1020 + 30, 2 * 560), "white")
        d = ImageDraw.Draw(s)
        for k, a in enumerate(part):
            x, y = k % 2 * 1050, k // 2 * 560
            for j, e in enumerate(SPANS):
                n = f"{OUT}/{a['n']}-{e}"
                if os.path.exists(n + ".json"):
                    d.text((x + j * 510 + 4, y + 6), f"{a['n']}. {a['district']}  {json.load(open(n + '.json'))['date']}", "black", font)
                    s.paste(Image.open(n + ".png").resize((500, 500), Image.LANCZOS), (x + j * 510, y + 40))
        s.save(f"{OUT}/pairs-{half + 1}.jpg", quality=90)
