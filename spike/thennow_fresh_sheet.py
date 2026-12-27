"""Overview of the fresh squares: one row a square, four dates, one brightness a row."""
import json
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont

sys.path.insert(0, "spike")
import thennow_four as four

font, base = ImageFont.truetype("arial.ttf", 22), four.pics.FOREST.mean()
areas = json.load(open(f"{four.OUT}/areas-fresh.json", encoding="utf8"))
areas = [a for a in areas if a["n"] in (9, 12, 13, 14)] + [a for a in areas if a["n"] in (15, 17, 19, 20)]
for part in range(2):
    s = Image.new("RGB", (4 * 470, 4 * 500), "white")
    d = ImageDraw.Draw(s)
    for r, a in enumerate(areas[part * 4:part * 4 + 4]):
        got = [four.load(a["n"], e) for e in four.ORDER]
        top = max(np.percentile(v.max(axis=2), 99.5) for v, _ in got)
        for k, (v, date) in enumerate(got):
            v = np.where(v > base, base + (v - base) * (235 - base) / (top - base), v)
            d.text((k * 470 + 4, r * 500 + 4), f"{a['n']}. {a['district']}  {date}", "black", font)
            s.paste(Image.fromarray(np.clip(v, 0, 255).astype("uint8")).resize((462, 462), Image.LANCZOS), (k * 470, r * 500 + 32))
    s.save(f"{four.OUT}/fresh-fixed-{part + 1}.jpg", quality=90)
