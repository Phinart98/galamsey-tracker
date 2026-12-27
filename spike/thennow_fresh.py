"""The automatic rule, fixed on squares 1 to 8, tried on 12 fresh squares. Fresh = 8 km or more from those 8.

Shortlist: at most 5% bare then on the class map, no mining lease touching, most Likely galamsey land first.
Then the pictures decide, on ground with red over 120 once the forest is evened:
  then at most 5%, now at least 12%, no step down of more than 3 points, and at most a quarter of our patches not Likely galamsey.
Run from the repo root, again if it prints FAILED: uv run --project pipeline python spike/thennow_fresh.py
"""
import concurrent.futures as cf
import glob
import json
import os
import sys

import geopandas as gpd
import numpy as np
from pyproj import Transformer
from shapely.geometry import box

sys.path.insert(0, "pipeline")
sys.path.insert(0, "spike")
import thennow_four as four
import thennow_pics as pics
from tracker import licences

OUT, HALF, WANT = pics.OUT, 2500, 12
MARK, THEN, NOW, DIP, OTHER = 120, 0.05, 0.12, 0.03, 0.25


def shortlist():
    rows = [p for p in json.load(open("pipeline/out/places/index.json", encoding="utf8")).values() if p.get("active")]
    pts = gpd.GeoDataFrame(rows, geometry=gpd.points_from_xy([p["lon"] for p in rows], [p["lat"] for p in rows]), crs=4326)
    lic, _ = licences.parse(licences.load(sorted(glob.glob("pipeline/out/cache/licences/*.geojson"))[-1]))
    leases, found = lic[~lic.cls.isin(licences.NO_LICENCE_TO_MINE)], []
    for path in sorted(glob.glob(f"{OUT}/T*-then.npz")):
        then = np.load(path)
        epsg, left, bottom, right, top = then["grid"]
        px, seen = (right - left) / then["bare"].shape[0], then["clear"] >= 2
        bare = (then["bare"] >= 0.5) & seen
        n, s = round(2 * HALF / px), round(1000 / px)
        p, lea = pts.to_crs(int(epsg)), leases.to_crs(int(epsg))
        x, y, ha, lik = p.geometry.x.values, p.geometry.y.values, p.ha.values, p.likely_galamsey.eq(True).values
        back = Transformer.from_crs(int(epsg), 4326, always_xy=True)
        for r in range(0, seen.shape[0] - n, s):
            for c in range(0, seen.shape[1] - n, s):
                cx, cy = left + c * px + HALF, top - r * px - HALF
                near = (abs(x - cx) < HALF) & (abs(y - cy) < HALF)
                good = ha[near & lik].sum()
                ok = seen[r:r + n, c:c + n].sum()
                if good < 15 or ok < 0.9 * n * n or bare[r:r + n, c:c + n].sum() / ok > 0.05:
                    continue
                other = ha[near & ~lik].sum() / ha[near].sum()
                if other > OTHER or len(lea.sindex.query(box(cx - HALF, cy - HALF, cx + HALF, cy + HALF), "intersects")):
                    continue
                names = p[near & lik].district.mode()
                if names.empty:  # no name to show
                    continue
                lon, lat = back.transform(cx, cy)
                found.append((float(good), float(other), lon, lat, names[0]))
    taken = [(a["lon"], a["lat"]) for a in json.load(open(f"{OUT}/areas.json", encoding="utf8"))]
    areas = []
    for good, other, lon, lat, d in sorted(found, reverse=True):
        if all(np.hypot((lon - u) * 110700, (lat - v) * 110600) >= 8000 for u, v in taken) and sum(a["district"] == d for a in areas) < 2:
            taken.append((lon, lat))
            areas.append({"n": 9 + len(areas), "lon": round(lon, 5), "lat": round(lat, 5), "district": d, "likely_ha": round(good), "other": round(other, 2)})
        if len(areas) == WANT:
            break
    print(len(found), "possible squares,", len(areas), "taken", flush=True)
    return areas


def bright(n, e):
    return float((four.load(n, e)[0][..., 0] > MARK).mean())


if __name__ == "__main__":
    pics.SPANS.update(four.MIDDLE)
    os.makedirs(f"{OUT}/scl", exist_ok=True)
    path = f"{OUT}/areas-fresh.json"
    if not os.path.exists(path):
        json.dump(shortlist(), open(path, "w", encoding="utf8"), indent=1, ensure_ascii=False)
    areas = [a for f in ("areas", "areas-fresh") for a in json.load(open(f"{OUT}/{f}.json", encoding="utf8"))]
    with cf.ThreadPoolExecutor(4) as pool:
        for f in [pool.submit(pics.picture, a, e) for e in ("now", "then", "2023", "2020") for a in areas]:
            try:
                f.result()
            except Exception as e:
                print("FAILED, run again:", repr(e)[:120], flush=True)
    for a in areas:
        if all(os.path.exists(f"{OUT}/{a['n']}-{e}.json") for e in four.ORDER):
            b = [bright(a["n"], e) for e in four.ORDER]
            ok = b[0] <= THEN and b[3] >= NOW and all(q - p >= -DIP for p, q in zip(b, b[1:]))
            print("PASS" if ok else "no  ", a["n"], a["district"], a["likely_ha"], "ha", "other", a.get("other", "?"), *(f"{v:.1%}" for v in b), flush=True)
