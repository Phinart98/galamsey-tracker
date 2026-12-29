"""The numbers the site prints, computed in one place so every page agrees."""
import datetime as dt

import geopandas as gpd
import pandas as pd
from shapely.geometry.base import BaseGeometry

from tracker.licences import LARGE_SCALE, NO_LICENCE_TO_MINE, NONE, PROSPECTING, RESTRICTED, SMALL_SCALE

PITCH_HA = 0.714  # a 105 x 68 m football pitch (the site's apps/site/src/lib/format.ts PITCH_HA)
CLASSES = (NONE, PROSPECTING, RESTRICTED, SMALL_SCALE, LARGE_SCALE)
NEW_AREA_DAYS = 90  # how long the site says an area was added


def new_tiles(tiles: dict, data_date: str) -> list[str]:
    """Tiles switched on in the last NEW_AREA_DAYS days."""
    day = dt.date.fromisoformat(data_date)
    return [t for t, v in tiles.items()
            if v.get("added") and (day - dt.date.fromisoformat(v["added"])).days <= NEW_AREA_DAYS]


def new_areas(clusters: gpd.GeoDataFrame, tiles: dict, older: BaseGeometry, data_date: str) -> dict | None:
    """How much of the total lies in areas added lately, so nobody reads the added land as new clearing. `older` is the
    land the other tiles count (lon/lat): tiles overlap, and patches there were counted before."""
    new = new_tiles(tiles, data_date)
    if not new:
        return None
    here = clusters[clusters.tile.isin(new)]
    here = here[~here.geometry.representative_point().to_crs(4326).within(older).values]
    return {"since": min(tiles[t]["added"] for t in new), "names": sorted(tiles[t]["place"] for t in new),
            "ha": round(float(here.ha.sum())), "places": len(here)}


def football_pitches(ha: float) -> int:
    return round(ha / PITCH_HA)


def _share(part: float, total: float) -> float | None:
    return round(part / total, 3) if total else None


def summarise(clusters: pd.DataFrame, top: int = 10) -> dict:
    total = float(clusters.ha.sum()) if len(clusters) else 0.0
    by = clusters.groupby("licence").ha.sum() if len(clusters) else pd.Series(dtype=float)
    by_licence = {c: {"ha": round(float(by.get(c, 0.0))), "share": _share(float(by.get(c, 0.0)), total) or 0.0}
                  for c in CLASSES}
    unlicensed = float(sum(by.get(c, 0.0) for c in NO_LICENCE_TO_MINE))
    places = clusters.sort_values("ha", ascending=False).head(top)
    districts = (clusters.groupby("district").ha.sum().sort_values(ascending=False).head(top)
                 if len(clusters) and "district" in clusters else pd.Series(dtype=float))
    return {
        "total_ha": round(total),
        "football_pitches": football_pitches(total),
        "patches": len(clusters),
        "by_licence": by_licence,
        "no_licence_to_mine": {"ha": round(unlicensed), "share": _share(unlicensed, total)},
        "top_places": [{k: (round(v, 2) if isinstance(v, float) else v) for k, v in row.items() if k != "geometry"}
                       for row in places.to_dict("records")],
        "top_districts": [{"district": d, "ha": round(float(h))} for d, h in districts.items()],
    }
