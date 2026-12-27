"""Choose 5 km squares for the year-by-year test sheets (stage 2a). The rule was set before any picture was seen.

Run from the repo root: uv run --project pipeline python spike/years_areas.py
"""
import glob
import json
import os
import sys

import geopandas as gpd
import numpy as np
from shapely.geometry import box

sys.path.insert(0, "pipeline")
from tracker import licences  # noqa: E402

CRS, SIDE, STEP, WANT, APART = 32630, 5000, 2500, 8, 12000
OUT = "pipeline/out/checks/years"
os.makedirs(OUT, exist_ok=True)

index = json.load(open("pipeline/out/places/index.json", encoding="utf8"))
rows = [p for p in index.values() if p.get("active")]
now = gpd.GeoDataFrame(rows, geometry=gpd.points_from_xy([p["lon"] for p in rows], [p["lat"] for p in rows]), crs=4326).to_crs(CRS)
likely = now[now.likely_galamsey.fillna(False).astype(bool) & now.licence.isin(licences.NO_LICENCE_TO_MINE)]
old = gpd.read_file("spike/data/barenblitt/MiningConversion_2007-2017Vec/MiningConversion_2007-2017Vec.shp").to_crs(CRS)
old["ha"] = old.area / 1e4
old["geometry"] = old.geometry.representative_point()
lic, bad = licences.parse(licences.load(sorted(glob.glob("pipeline/out/cache/licences/*.geojson"))[-1]))
print(len(lic), "licences read,", bad, "unreadable")
leases = lic[~lic.cls.isin(licences.NO_LICENCE_TO_MINE)].to_crs(CRS)
lease_index = leases.sindex


def cells(g, dx, dy):
    k = np.floor((g.geometry.x + dx) / SIDE).astype(int), np.floor((g.geometry.y + dy) / SIDE).astype(int)
    return g.groupby([k[0], k[1]]).ha.sum()


found = []
for dx in (0, STEP):
    for dy in (0, STEP):
        a, b = cells(likely, dx, dy), cells(old, dx, dy)
        for key in a.index.intersection(b.index):
            x, y = key[0] * SIDE - dx, key[1] * SIDE - dy
            found.append((float(np.sqrt(a[key] * b[key])), float(a[key]), float(b[key]), x, y))
found.sort(reverse=True)

picked, per_district, per_river = [], {}, {}
for score, new_ha, old_ha, x, y in found:
    sq = box(x, y, x + SIDE, y + SIDE)
    c = sq.centroid
    if any(np.hypot(c.x - p["x"], c.y - p["y"]) < APART for p in picked) or len(lease_index.query(sq, predicate="intersects")):
        continue
    inside = likely[likely.within(sq)].sort_values("ha", ascending=False)
    district = inside.groupby("district").ha.sum().idxmax()
    names = [(r.get("river") or r.get("slug") or r.get("id")) if isinstance(r, dict) else r for rs in inside.rivers for r in (rs or [])]
    river = max(set(names), key=names.count) if names else None
    if per_district.get(district, 0) >= 2 or (river and per_river.get(river, 0) >= 2):
        continue
    per_district[district] = per_district.get(district, 0) + 1
    if river:
        per_river[river] = per_river.get(river, 0) + 1
    ll = gpd.GeoSeries([c], crs=CRS).to_crs(4326).iloc[0]
    top = inside.iloc[0]
    picked.append(dict(n=len(picked) + 1, x=c.x, y=c.y, lon=round(ll.x, 5), lat=round(ll.y, 5), near=top.near, near_km=top.near_km,
                       district=district, river=river, new_ha=round(new_ha), old_ha=round(old_ha)))
    if len(picked) == WANT:
        break
json.dump(picked, open(f"{OUT}/areas.json", "w", encoding="utf8"), indent=1, ensure_ascii=False)
for p in picked:
    print(p)
