"""Four pictures of the same square, about three years apart, for the strongest squares of the then and now test.

Run from the repo root, after thennow_pics.py: uv run --project pipeline python spike/thennow_four.py
"""
import concurrent.futures as cf
import json
import os
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, "spike")
import thennow_pics as pics

OUT, SQUARES = pics.OUT, tuple(map(int, sys.argv[1:])) or (1, 5, 7, 8)
# the wanted dry season first, the next one only if the first has nothing clear
MIDDLE = {"2020": [("2019-11-01", "2020-03-31"), ("2020-11-01", "2021-03-31")], "2023": [("2022-11-01", "2023-03-31"), ("2023-11-01", "2024-03-31")]}
ORDER = ("then", "2020", "2023", "now")


def load(n, epoch):
    """The untouched picture moved so its forest matches FOREST, not brightened yet, and its date."""
    date = json.load(open(f"{OUT}/{n}-{epoch}.json"))["date"]
    rgb = np.asarray(Image.open(f"{OUT}/{n}-{epoch}-raw.png")).astype("float32")
    return rgb + pics.FOREST - np.median(rgb[pics.forest_of(rgb)], axis=0), date


if __name__ == "__main__":
    pics.SPANS.update(MIDDLE)
    areas = [a for a in json.load(open(f"{OUT}/areas.json", encoding="utf8")) if a["n"] in SQUARES]
    with cf.ThreadPoolExecutor(4) as pool:
        for f in [pool.submit(pics.picture, a, e) for a in areas for e in MIDDLE]:
            try:
                f.result()
            except Exception as e:
                print("FAILED, run again:", repr(e)[:120], flush=True)
    font = ImageFont.truetype("arial.ttf", 30)
    base = pics.FOREST.mean()
    for a in areas:
        if not all(os.path.exists(f"{OUT}/{a['n']}-{e}.json") for e in ORDER):
            continue
        four = [load(a["n"], e) for e in ORDER]
        top = max(np.percentile(v.max(axis=2), 99.5) for v, _ in four)  # one brightness for all four
        sheet = Image.new("RGB", (1630, 1720), "white")
        d = ImageDraw.Draw(sheet)
        for k, (v, date) in enumerate(four):
            x, y = k % 2 * 820, k // 2 * 860
            v = np.where(v > base, base + (v - base) * (235 - base) / (top - base), v)
            d.text((x + 4, y + 8), f"{a['n']}. {a['district']}  {date}", "black", font)
            sheet.paste(Image.fromarray(np.clip(v, 0, 255).astype("uint8")).resize((810, 810), Image.LANCZOS), (x, y + 48))
        sheet.save(f"{OUT}/four-{a['n']}.jpg", quality=90)
        print("sheet", a["n"], [date for _, date in four], flush=True)
