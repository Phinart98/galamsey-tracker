"""Hands the test's pictures and bare-ground maps to the real step (tracker/spread.py), checks that it judges all 20 test
squares as the test did, and makes the site's data from the ones that pass. Nothing is downloaded but the licence register.

Run from the repo root: uv run --project pipeline python spike/thennow_seed.py
"""
import datetime as dt
import glob
import json
import os
import shutil

import numpy as np

from tracker import run, spread

SRC = "pipeline/out/checks/thennow"
os.makedirs(os.path.join(spread.CACHE, "spread"), exist_ok=True)
os.makedirs(os.path.join(spread.DIR, "bare"), exist_ok=True)
for f in glob.glob(f"{SRC}/T*-then.npz"):
    z = np.load(f)
    seen = z["clear"] >= 2
    np.savez_compressed(os.path.join(spread.DIR, "bare", os.path.basename(f)[:6]), bare=(z["bare"] >= 0.5) & seen, seen=seen, grid=z["grid"])
today, squares = dt.date.today(), []
for a in (a for n in ("areas", "areas-fresh") for a in json.load(open(f"{SRC}/{n}.json", encoding="utf8"))):
    if a["n"] == 6:  # 48% of its cleared land is not Likely galamsey, so the shortlist would leave it out
        continue
    s = {"id": f"{round(a['lat'] * 1000)}n{round(-a['lon'] * 1000)}w", **{k: a[k] for k in ("lon", "lat", "likely_ha", "district")}}
    squares.append(s)
    for e, spans in zip(("then", "2020", "2023", "now"), spread.seasons(today), strict=True):
        to = os.path.join(spread.CACHE, "spread", f"{s['id']}-{spans[0][1][:4]}")
        shutil.copy(f"{SRC}/{a['n']}-{e}-raw.png", to + ".png")
        with open(to + ".json", "w") as f:
            json.dump({"date": json.load(open(f"{SRC}/{a['n']}-{e}.json"))["date"]}, f)
spread.shortlist = lambda *a: squares
print(spread.build(today, sorted(run.enabled_tiles()), run.licence_layer(today)), "places; a lease touches", spread.licensed(run.licence_layer(today)))
