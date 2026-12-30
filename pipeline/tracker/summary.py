"""The numbers the site prints, computed in one place so every page agrees."""
import datetime as dt

import geopandas as gpd
import pandas as pd
from shapely.geometry.base import BaseGeometry

from tracker.licences import LARGE_SCALE, NO_LICENCE_TO_MINE, NONE, PROSPECTING, RESTRICTED, SMALL_SCALE

PITCH_HA = 0.714  # a 105 x 68 m football pitch (the site's apps/site/src/lib/format.ts PITCH_HA)
CLASSES = (NONE, PROSPECTING, RESTRICTED, SMALL_SCALE, LARGE_SCALE)
NEW_AREA_DAYS = 90  # how long the site says an area was added


def first_counted(tiles: list[str], before: dict | None, today: dt.date) -> dict[str, str | None]:
    """The day each tile was first counted, or None for those there from the start. `before` is the last run's summary,
    so it is the day the numbers really changed, whenever the tile was switched on. A tile switched off stays in the
    list, so it is not new when it comes back."""
    if not before:
        return dict.fromkeys(tiles)
    known = before.get("added") or dict.fromkeys(before["tiles"])
    return {**known, **{t: str(today) for t in tiles if t not in known}}


def new_tiles(added: dict[str, str | None], today: dt.date) -> list[str]:
    """Tiles first counted in the last NEW_AREA_DAYS days."""
    return [t for t, day in added.items() if day and (today - dt.date.fromisoformat(day)).days <= NEW_AREA_DAYS]


def new_areas(clusters: gpd.GeoDataFrame, tiles: dict, added: dict[str, str | None], older: BaseGeometry,
              today: dt.date) -> dict | None:
    """How much of the total lies in areas added lately, so nobody reads the added land as new clearing. `older` is the
    land the other tiles count (lon/lat): tiles overlap, and patches there were counted before."""
    new = [t for t in new_tiles(added, today) if t in tiles]  # `added` also remembers tiles switched off since
    if not new:
        return None
    here = clusters[clusters.tile.isin(new)]
    here = here[~here.geometry.representative_point().to_crs(4326).within(older).values]
    return {"since": min(added[t] for t in new), "names": sorted(tiles[t]["place"] for t in new),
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
