"""The base map for the home page water section and the river pages: land, the Pra catchment and the main rivers.

Writes apps/site/src/data/water-map.json (lon/lat, 3 decimals). The site draws it as SVG at build time and adds
the clearing from the weekly data. Sources: geoBoundaries GHA districts (land, CC BY 4.0), HydroBASINS catchments
via pipeline/water_plants.geojson, HydroRIVERS v1.0 (Lehner and Grill 2013) for rivers draining at least 800 km2.
`wide` is the same for a larger area, for the river pages, with the neighbours' land (geoBoundaries CIV and TGO ADM0)
and the two lagoons at the western border (OpenStreetMap): without them the land across the border is drawn as sea.

Needs pipeline/out/cache/hydro/rivers/HydroRIVERS_v10_af_shp.zip
(https://data.hydrosheds.org/file/HydroRIVERS/HydroRIVERS_v10_af_shp.zip).
and pipeline/out/cache/places/neighbours/{CIV,TGO}.geojson (www.geoboundaries.org/api/current/gbOpen/CIV/ADM0/,
the simplified geometry), and the OpenStreetMap Ghana extract for the lagoons.
Run from pipeline/: uv run python ../spike/water_map.py
"""
import json
import os

import geopandas as gpd
from shapely.geometry import Polygon, box, mapping
from shapely.ops import linemerge, unary_union

FRAME = (-3.3, 4.7, -0.1, 7.55)
WIDE = (-4.6, 4.2, 1.0, 8.6)
WORK_CRS = "EPSG:32630"
MIN_UPLAND_KM2 = 800
OUT = os.path.join("..", "apps", "site", "src", "data", "water-map.json")

frame = box(*FRAME)


def to_ll(geom):
    return gpd.GeoSeries([geom], crs=WORK_CRS).to_crs(4326).iloc[0]


def no_specks(geom, km2=30):
    """Without the slivers where the district outlines do not quite meet."""
    polys = [Polygon(p.exterior, [r for r in p.interiors if Polygon(r).area > km2 * 1e6]) for p in getattr(geom, "geoms", [geom])]
    return unary_union([p for p in polys if p.area > 1e6])


ghana_m = no_specks(gpd.read_file("out/cache/places/districts.geojson").to_crs(WORK_CRS).union_all().simplify(400))
ghana = to_ll(ghana_m)
land = ghana.intersection(frame)
near = [gpd.read_file(f"out/cache/places/neighbours/{c}.geojson").to_crs(WORK_CRS).union_all() for c in ("CIV", "TGO")]
# The countries' outlines come from different maps, so slivers between them are closed before Ghana is cut out
abroad = unary_union([ghana_m, *near]).buffer(4000).buffer(-4000).difference(ghana_m).simplify(400)
abroad = unary_union([g for g in abroad.geoms if g.area > 5e7]) if abroad.geom_type == "MultiPolygon" else abroad
water = gpd.read_file("out/cache/osm/ghana.osm.pbf", layer="multipolygons", bbox=(-3.6, 4.9, -2.7, 5.4))
lagoons = unary_union(list(water[water.name.isin(["Lagune Tendo", "Lagune Ehy"])].to_crs(WORK_CRS).simplify(150)))
plants = gpd.read_file("water_plants.geojson")
pra = plants[plants.plant == "Daboase"].iloc[0]
RIVERS = "out/cache/hydro/rivers/HydroRIVERS_v10_af_shp.zip"
if os.path.exists(RIVERS):
    everywhere = gpd.read_file(f"zip://{RIVERS}!HydroRIVERS_v10_af_shp/HydroRIVERS_v10_af.shp", bbox=WIDE)

    def drawn(area, km2, metres):
        r = everywhere[everywhere.UPLAND_SKM >= km2].clip(area).to_crs(WORK_CRS)
        r["geometry"] = r.simplify(metres)
        return r.to_crs(4326)

    # Outside the frame only the larger ones, drawn more simply: the river pages carry them in the page itself
    rivers, wide_rivers = drawn(frame, MIN_UPLAND_KM2, 400), drawn(box(*WIDE).difference(frame), 2000, 800)
else:
    print("no HydroRIVERS file: writing the map without rivers")
    rivers = wide_rivers = gpd.GeoDataFrame({"UPLAND_SKM": []}, geometry=[], crs=4326)
pra_area = pra.geometry.buffer(0.01)


def coords(geom):
    def r(c):
        return [[round(x, 3), round(y, 3)] for x, y in c]
    m = mapping(geom)
    if m["type"] == "Polygon":
        return [[r(ring) for ring in m["coordinates"]]]
    if m["type"] == "MultiPolygon":
        return [[r(ring) for ring in poly] for poly in m["coordinates"]]
    if m["type"] == "LineString":
        return [r(m["coordinates"])]
    return [r(line) for line in m["coordinates"]]


# One merged line per stroke width and catchment, so the SVG has a few paths rather than hundreds of reaches
rivers["cls"] = rivers.UPLAND_SKM.map(lambda a: 8000 if a >= 8000 else 2000 if a >= 2000 else MIN_UPLAND_KM2)
rivers["in_pra"] = rivers.geometry.within(pra_area)
rivers_out = [{"km2": int(cls), "pra": bool(in_pra), "lines": coords(linemerge(unary_union(list(g.geometry))))}
              for (cls, in_pra), g in rivers.groupby(["cls", "in_pra"]) if len(g)]

out = {
    "frame": FRAME,
    "land": coords(land),
    "pra": coords(pra.geometry.intersection(frame)),
    "plant": {"name": "Daboase", "lon": pra.plant_lon, "lat": pra.plant_lat},
    "rivers": rivers_out,
    "wide": {
        "land": coords(ghana.intersection(box(*WIDE))),
        "abroad": coords(to_ll(abroad).intersection(box(*WIDE))),
        "lagoons": coords(to_ll(lagoons)),
        "rivers": coords(linemerge(unary_union(list(wide_rivers.geometry)))) if len(wide_rivers) else [],
    },
    "credit": "Land: geoBoundaries (Togo: OpenStreetMap). Lagoons: OpenStreetMap. Rivers and catchment: HydroSHEDS (Lehner and Grill 2013).",
}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
json.dump(out, open(OUT, "w"), separators=(",", ":"))
print(len(rivers), "river reaches in", len(rivers_out), "paths,", os.path.getsize(OUT) // 1024, "KB")
