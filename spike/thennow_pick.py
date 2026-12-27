"""Rank 5 km squares by bare ground gained, "then" to "now", and pick 8. No hand choice: the rule was fixed before any picture.

Run from the repo root: uv run --project pipeline python spike/thennow_pick.py
"""
import glob
import json
import sys

import geopandas as gpd
import numpy as np
from pyproj import Transformer
from shapely.geometry import box

sys.path.insert(0, "pipeline")
from tracker import licences

OUT, SIDE, STEP = "pipeline/out/checks/thennow", 5000, 1000
MAX_THEN, MIN_LIKELY_HA, APART, PER_DISTRICT, WANT = 0.05, 15, 8000, 2, 8

index = json.load(open("pipeline/out/places/index.json", encoding="utf8"))
rows = [p for p in index.values() if p.get("active") and p.get("likely_galamsey")]
likely = gpd.GeoDataFrame(rows, geometry=gpd.points_from_xy([p["lon"] for p in rows], [p["lat"] for p in rows]), crs=4326)
lic, _ = licences.parse(licences.load(sorted(glob.glob("pipeline/out/cache/licences/*.geojson"))[-1]))
leases = lic[~lic.cls.isin(licences.NO_LICENCE_TO_MINE)]

found = []
for path in sorted(glob.glob(f"{OUT}/*-then.npz")):
    then, now = np.load(path), np.load(path.replace("-then.npz", "-now.npz"))
    assert (then["grid"] == now["grid"]).all(), path
    epsg, left, bottom, right, top = then["grid"]
    px = (right - left) / then["bare"].shape[0]
    seen = (then["clear"] >= 2) & (now["clear"] >= 2)
    b0, b1 = ((e["bare"] >= 0.5) & seen for e in (then, now))
    n = round(SIDE / px)
    s = round(STEP / px)
    for r in range(0, seen.shape[0] - n, s):
        for c in range(0, seen.shape[1] - n, s):
            ok = seen[r:r + n, c:c + n].sum()
            if ok < 0.9 * n * n:
                continue
            f0, f1 = b0[r:r + n, c:c + n].sum() / ok, b1[r:r + n, c:c + n].sum() / ok
            if f0 <= MAX_THEN and f1 - f0 >= 0.03:
                x, y = left + c * px, top - r * px
                found.append((f1 - f0, f0, f1, box(x, y - SIDE, x + SIDE, y), int(epsg), path[-15:-9]))
    print(path[-15:-9], "bare then", f"{b0.mean():.1%}", "now", f"{b1.mean():.1%}", "candidates so far", len(found))
found.sort(key=lambda f: -f[0])
frames = {e: (likely.to_crs(e), leases.to_crs(e)) for e in {f[4] for f in found}}
picked, districts = [], {}
for gain, f0, f1, sq, epsg, tile in found:
    pts, lea = frames[epsg]
    lon, lat = Transformer.from_crs(epsg, 4326, always_xy=True).transform(sq.centroid.x, sq.centroid.y)
    if any(np.hypot((lon - p["lon"]) * 110700, (lat - p["lat"]) * 110600) < APART for p in picked) or len(lea.sindex.query(sq, "intersects")):
        continue
    inside = pts[pts.within(sq)]
    if inside.ha.sum() < MIN_LIKELY_HA:
        continue
    d = inside.groupby("district").ha.sum().idxmax()
    if districts.get(d, 0) >= PER_DISTRICT:
        continue
    districts[d] = districts.get(d, 0) + 1
    near = inside.loc[inside.near_km.idxmin()]
    picked.append({"n": len(picked) + 1, "lon": round(lon, 5), "lat": round(lat, 5), "district": d, "near": near.near, "near_km": float(near.near_km),
                   "then": round(float(f0), 3), "now": round(float(f1), 3), "likely_ha": round(float(inside.ha.sum())), "tile": tile})
    if len(picked) == WANT:
        break
json.dump(picked, open(f"{OUT}/areas.json", "w", encoding="utf8"), indent=1, ensure_ascii=False)
for p in picked:
    print(p)
