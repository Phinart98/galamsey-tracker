"""One contact sheet per test square, 2016 to 2026 plus Landsat, from the pictures years.py saved."""
import json
import os

from PIL import Image, ImageDraw, ImageFont

OUT = "pipeline/out/checks/years"
CELL, PAD, HEAD, LABEL = 500, 10, 60, 34
big, small = (ImageFont.truetype("arial.ttf", n) for n in (30, 22))
for a in json.load(open(f"{OUT}/areas.json", encoding="utf8")):
    sheet = Image.new("RGB", (4 * (CELL + PAD) + PAD, HEAD + 3 * (CELL + LABEL + PAD)), "white")
    d = ImageDraw.Draw(sheet)
    d.text((PAD, 12), f"{a['n']}. {a['district']}, {a['near_km']} km from {a['near']}. 5 km across.", "black", big)
    for i, y in enumerate(("landsat", *range(2016, 2027))):
        x, top = PAD + i % 4 * (CELL + PAD), HEAD + i // 4 * (CELL + LABEL + PAD)
        name = f"{OUT}/{a['n']}-{y}"
        rec = json.load(open(name + ".json")) if os.path.exists(name + ".json") else None
        date = f"{rec['tried'][-1]['date']} {rec['tried'][-1]['source']}" if rec and rec["ok"] else "no clear picture" if rec else "not fetched"
        d.text((x, top + 4), f"{y}: {date}", "black", small)
        if rec and rec["ok"]:
            sheet.paste(Image.open(name + ".png").resize((CELL, CELL), Image.LANCZOS), (x, top + LABEL))
        else:
            d.rectangle((x, top + LABEL, x + CELL, top + LABEL + CELL), "#dddddd")
    sheet.save(f"{OUT}/sheet-{a['n']}.jpg", quality=88)
print("8 sheets written")
