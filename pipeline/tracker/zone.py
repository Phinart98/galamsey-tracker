"""What counts: clearing in the forest zone of southern Ghana, in the tiles that were checked.

Galamsey works the gold belts in the forest zone. North of it (the Afram Plains, northern Kwahu) and on the coastal
savanna, a by-eye check found clearing was almost all farm and fire clearing, a falling lake shore and building
sites (spike log s20). The zone is the "Eastern Guinean forests" ecoregion from RESOLVE Ecoregions 2017
(Dinerstein et al. 2017, CC BY 4.0), cut at Ghana's border (geoBoundaries districts, CC BY 4.0) by
spike/forest_zone.py. A tile in tiles.json can also have a `limit` (west, south, east, north), where only part of it
passed the check.
"""
import os

import geopandas as gpd
from shapely.geometry import Polygon, box
from shapely.geometry.base import BaseGeometry

from tracker.config import WORK_CRS
from tracker.identity import dedupe_tiles

PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "forest_zone.geojson")


def load() -> BaseGeometry:
    return gpd.read_file(PATH).union_all()


def inside(patches: gpd.GeoDataFrame, zone: BaseGeometry) -> gpd.GeoDataFrame:
    """Patches whose representative point lies in the zone, in lon/lat zone coordinates."""
    pts = patches.geometry.representative_point().to_crs(4326)
    return patches[pts.within(zone).values]


def limited(patches: gpd.GeoDataFrame, limit: list[float] | None) -> gpd.GeoDataFrame:
    """One tile's patches within its limit, if it has one."""
    return inside(patches, box(*limit)) if limit else patches


def counted(per_tile: list[gpd.GeoDataFrame], tiles: dict, forest: BaseGeometry) -> gpd.GeoDataFrame:
    """The patches that count, from each tile's own. The weekly total and the trend both use this. Limits come before
    the duplicates go: a limited tile's copy of a patch must not win and then be dropped."""
    kept = [limited(g, tiles[g.tile.iloc[0]].get("limit")) if len(g) else g for g in per_tile]
    return inside(dedupe_tiles(kept), forest).reset_index(drop=True)


def outline(squares: dict[str, Polygon], tiles: dict, forest: BaseGeometry) -> BaseGeometry:
    """The land that counts, in lon/lat, from each tile's square in WORK_CRS."""
    # extra points along the sides, because a straight side in metres is a slight curve in lon/lat
    lonlat = gpd.GeoSeries(squares, crs=WORK_CRS).segmentize(5000).to_crs(4326)
    parts = [g.intersection(box(*tiles[t]["limit"])) if tiles[t].get("limit") else g for t, g in lonlat.items()]
    return gpd.GeoSeries(parts, crs=4326).union_all().intersection(forest)
