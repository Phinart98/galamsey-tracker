"""The outlines of Ghana's 16 regions, for the small map on the method page (apps/site/src/data/regions.json).
Run once, from the repository root, with the pipeline's Python: pipeline/.venv/Scripts/python spike/region_map.py
The land we count is not in it: the page reads data/covered.geojson, which every weekly run writes again."""
import json

import geopandas as gpd
from shapely.geometry import Polygon

DATA = "apps/site/src/data/"
MIN_KM2 = 30  # smaller parts are slivers where two district outlines do not quite meet

names = json.load(open(DATA + "ghana-names.json", encoding="utf8"))["districts"]
d = gpd.read_file("pipeline/out/cache/places/districts.geojson").to_crs(32630)
assert not (missing := set(d.shapeName) - set(names)), missing
d["region"] = d.shapeName.map(names)
d["geometry"] = d.geometry.buffer(60)
regions = d.dissolve("region").geometry
# Neighbours share one simplified border, so no gaps open between them
taken, clean = None, {}
for name, g in regions.items():
    clean[name] = g if taken is None else g.difference(taken)
    taken = g if taken is None else taken.union(g)
simple = gpd.GeoSeries(clean, crs=32630).simplify_coverage(1500)


def rings(g):
    parts = [Polygon(p.exterior) for p in getattr(g, "geoms", [g]) if p.area > MIN_KM2 * 1e6]
    return [[[round(x, 3), round(y, 3)] for x, y in p.exterior.coords] for p in gpd.GeoSeries(parts, crs=32630).to_crs(4326)]


out = {name: rings(g) for name, g in simple.items()}
with open(DATA + "regions.json", "w", encoding="utf8", newline="\n") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
for name, parts in out.items():
    big = max((Polygon(p) for p in parts), key=lambda p: p.area)
    c = big.representative_point()
    print(name, len(parts), sum(map(len, parts)), round(c.x, 2), round(c.y, 2), [round(b, 2) for b in big.bounds])
