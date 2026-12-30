"""Pipeline entry point.

    uv run python -m tracker.run weekly     # patches, licences, names, ids, summary, status
    uv run python -m tracker.run chips      # before/after images for large places that lack them
    uv run python -m tracker.run signs      # open-water reading for places with no licence to mine
    uv run python -m tracker.run trend      # same-date rolling 12-month totals, one point per month
    uv run python -m tracker.run rivers --river pra   # river walk pictures (every three months, rivers.yml)
    uv run python -m tracker.run rivers --river pra --course   # remake a river's course (by hand, rarely)
    uv run python -m tracker.run spread     # four pictures over the years of the places that changed most (yearly, spread.yml)

Small JSON the site needs at build time goes to <repo>/data (committed). Larger files go to
pipeline/out, which the workflow saves as an archive on the `pipeline-state` GitHub release.
"""
import argparse
import datetime as dt
import functools
import os
import shutil
import time
import traceback
from collections import OrderedDict
from concurrent.futures import ThreadPoolExecutor

import geopandas as gpd
import pandas as pd
from pyproj import Transformer
from rasterio.transform import array_bounds
from shapely.geometry import box, mapping
from shapely.geometry.base import BaseGeometry

from tracker import chips, licences, nasa, places, refresh, rivers, signs, spread, summary, water, zone
from tracker.config import BELT_BBOX, CACHE, CHIP_HALF_KM, DATA, OUT, PIPELINE_DIR, WORK_CRS
from tracker.dist import SETTLE_OFFSETS_MONTHS, cluster_polygons, loss_mask, reading_days, window_mask
from tracker.identity import abroad, match_ids, resolve_aliases
from tracker.jsonio import read_json, whole, write_bytes, write_json
from tracker.retry import LOST, patient

METHOD_VERSION = "2027.01.1"  # only land inside Ghana counts, and a tile can have a limit (spike log s42)
CHIP_RETRY_DAYS = 3  # under a week, so every weekly run retries every cloudy place
# Some squares by the border had no scene under 30% cloud for two years. A place left without a pair is looked for in
# cloudier scenes, where its own small picture can still be clear. That is slow, so it goes last, stops after half an
# hour, and tries each place once in four weeks.
HARDER_CLOUD = (30, 80)
HARDER_ITEMS = 100  # the search returns the newest scenes first, before they are sorted by cloud
HARDER_BUDGET_S = 1800
HARDER_EVERY_DAYS = 28
# NASA usually publishes a reading within days, but some take up to three weeks. A reading counts
# from a week after its day, and a late one only shifts that reading to an image a few days older.
READING_LAG_DAYS = 7
# Earth Search refused 3,725 of 4,866 readings in the first GitHub run (2026-10-28), so a refused place waits and tries again
SIGNS_RETRY_WAITS = (20, 40, 80)


def index_path() -> str:
    """Every place we have counted, by its id."""
    return os.path.join(OUT, "places", "index.json")


def enabled_tiles() -> dict:
    return {t: v for t, v in read_json(os.path.join(PIPELINE_DIR, "tiles.json"), {}).items() if v.get("enabled")}


def licence_layer(today: dt.date) -> gpd.GeoDataFrame:
    path = os.path.join(CACHE, "licences", f"{today}.geojson")
    if not os.path.exists(path):
        write_json(path, licences.fetch())
    lic, bad = licences.parse(licences.load(path))
    print(f"licences: {len(lic)} usable, {bad} unrepairable")
    try:
        licences.check(lic)
    except RuntimeError:
        os.remove(path)  # so the next run downloads it again
        raise
    return lic


# NASA usually has a granule for every tile within days. The search looks back far enough that a tile it is late
# for still gets its newest one, and a tile with none at all stops the run: otherwise its places would all drop out.
LOOKBACK_DAYS = 45


def check_granules(tiles, granules: dict) -> dict:
    """The newest granule of each switched-on tile, from {tile: granule entry}; stops if a tile has none."""
    if missing := [t for t in tiles if t not in granules]:
        raise RuntimeError(f"no granule in the last {LOOKBACK_DAYS} days for {', '.join(missing)}")
    return {t: granules[t] for t in tiles}


def counted_shares(land, districts) -> dict:
    """{district: the share of it, 0 to 1, that is land we count}, so the site can say where we do not measure."""
    shapes = districts.to_crs(WORK_CRS)
    share = shapes.geometry.buffer(0).intersection(land.to_crs(WORK_CRS).iloc[0]).area / shapes.area
    return {name: round(float(s), 3) for name, s in sorted(zip(shapes.district, share))}


def covered(squares: dict, tiles: dict, forest, districts) -> dict:
    """The land that counts, as GeoJSON for the site's maps: simplified to 100 m, about 40 KB."""
    land = gpd.GeoSeries([zone.outline(squares, tiles, forest)], crs=4326).to_crs(WORK_CRS).simplify(100).to_crs(4326)
    land = land.set_precision(1e-4)
    return {"type": "FeatureCollection", "features": [{
        "type": "Feature", "properties": {"tiles": sorted(squares), "districts": counted_shares(land, districts)},
        "geometry": mapping(land.iloc[0])}]}


def read_seeds(path: str) -> gpd.GeoDataFrame | None:
    """The places of earlier runs: id, first-seen day (as text, which the file reader turns into a date) and seed."""
    if not os.path.exists(path):
        return None
    seeds = gpd.read_file(path)
    return seeds.assign(first_seen=pd.to_datetime(seeds.first_seen).dt.strftime("%Y-%m-%d"))


def restore_first_seen(previous: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    """ONE TIME, January 2027: until then a place's first-seen day moved forward every week. data/places/first-seen.json
    holds the earliest day each place had in our own older published copies. The first good weekly run writes those days
    into the saved seeds, and then this function, its call, its test and the file can go."""
    earliest = read_json(os.path.join(DATA, "places", "first-seen.json"), {})
    first = [min(day, earliest.get(pid, day)) for pid, day in zip(previous.id, previous.first_seen)]
    return previous.assign(first_seen=first)


def read_tile(tile: str, entry: dict) -> tuple[gpd.GeoDataFrame, BaseGeometry, dict]:
    """One tile's patches, its square on the ground (both in WORK_CRS) and its line in status.json."""
    status, date, transform, crs = nasa.read_status_and_date(entry)
    data_date = nasa.acquired(entry["title"])
    patches = cluster_polygons(loss_mask(status, date, data_date), date, transform, crs).to_crs(WORK_CRS)
    patches["tile"] = tile
    square = gpd.GeoSeries([box(*array_bounds(*status.shape, transform))], crs=crs).to_crs(WORK_CRS).iloc[0]
    print(f"{tile}: {len(patches)} patches, data up to {data_date}")
    return patches, square, {"granule": entry["title"], "data_date": str(data_date), "patches": len(patches)}


def weekly(today: dt.date):
    tiles = enabled_tiles()
    granules = check_granules(list(tiles), nasa.latest_per_tile(BELT_BBOX, today, LOOKBACK_DAYS))
    per_tile, squares, tile_status = [], {}, {}
    for tile in tiles:
        patches, squares[tile], tile_status[tile] = read_tile(tile, granules[tile])
        per_tile.append(patches)

    forest = zone.load()
    clusters = zone.counted(per_tile, tiles, forest)
    register = licence_layer(today)
    clusters["licence"] = licences.classify(clusters, register)
    held = spread.licensed(register)
    settlements = places.settlements(os.path.join(CACHE, "places"))
    district_polys = places.districts(os.path.join(CACHE, "places"))
    near, near_km, district = places.name(clusters, settlements, district_polys)
    clusters["near"], clusters["near_km"], clusters["district"] = near.values, near_km.values, district.values

    previous = read_seeds(os.path.join(OUT, "places", "seeds.geojson"))
    if previous is not None:
        previous = restore_first_seen(previous)
    to_ll = Transformer.from_crs(WORK_CRS, 4326, always_xy=True)
    clusters, new_aliases = match_ids(clusters, previous, to_ll.transform)
    near_rivers = rivers.river_places(clusters.geometry, rivers.lines())
    ghana = places.country(district_polys)
    data_date = max(v["data_date"] for v in tile_status.values())
    s = summary.summarise(clusters.drop(columns=["geometry", "seed"]), top=12)
    towns = places.towns_near(clusters, settlements, district_polys)
    s.update({"data_date": data_date, "window_days": 365, "tiles": sorted(tile_status), "method_version": METHOD_VERSION,
              "towns_near": {"radius_m": places.NEAR_M, "count": len(towns), "with_5ha": int((towns.ha >= 5).sum())},
              "water": water.upstream(clusters, water.load())})
    s["added"] = summary.first_counted(sorted(tiles), read_json(os.path.join(DATA, "summary", "latest.json"), None), today)
    older = {t: g for t, g in squares.items() if t not in summary.new_tiles(s["added"], today)}
    if new := summary.new_areas(clusters, tiles, s["added"], zone.outline(older, tiles, forest), today):
        s["new_areas"] = new
    land = covered(squares, tiles, forest, district_polys)

    # Everything is worked out before the first file is written, so a run that fails leaves last week's files, all of
    # one week. The summary goes last: it says the rest is there
    if held is not None:
        write_json(os.path.join(DATA, "spread-licensed.json"), held)
    write_json(os.path.join(DATA, "towns.json"), {"data_date": data_date, "radius_m": places.NEAR_M,
                                                  "towns": towns.round({"lat": 4, "lon": 4, "ha": 1, "no_licence_ha": 1}).to_dict("records")})
    write_json(os.path.join(DATA, "covered.geojson"), land)
    write_places(clusters, previous, new_aliases, to_ll.transform, near_rivers, ghana)
    save_summary(s, today)
    return tile_status, data_date


def save_summary(s: dict, today: dt.date):
    """The newest numbers, and the record of the month they reach. NASA's newest day is a few days old, so the first run
    of a month can still reach the month before. When what we count has just changed, that month keeps its own numbers."""
    write_json(os.path.join(DATA, "summary", "latest.json"), s)
    path = os.path.join(DATA, "summary", f"{s['data_date'][:7]}.json")
    record = read_json(path, None)
    if not record or s["data_date"][:7] == str(today)[:7] or all(record.get(k) == s[k] for k in ("method_version", "tiles")):
        write_json(path, s)


def river_fields():
    """Each active place's walked rivers again, from the saved outlines and the courses of the river pictures now
    restored: a publish-only run (new river pictures between weekly runs) has no weekly step to do it."""
    index = read_json(index_path(), {})
    shapes = gpd.read_file(os.path.join(OUT, "places", "latest.geojson")).to_crs(WORK_CRS)
    for pid, near in rivers.places_by_id(shapes, rivers.lines()).items():
        if pid in index:
            index[pid]["rivers"] = near
    write_json(index_path(), index)


def write_places(clusters, previous, new_aliases, to_ll, near_rivers, ghana):
    index = read_json(index_path(), {})
    for rec in index.values():
        rec["active"] = False
    for i, (_, r) in enumerate(clusters.iterrows()):
        lon, lat = to_ll(r.seed.x, r.seed.y)
        rec = index.setdefault(r.id, {"chips": None})
        rec.update({"id": r.id, "active": True, "in_ghana": True, "ha": round(float(r.ha), 2), "first_seen": r.first_seen,
                    "last_seen": r.last_seen, "licence": r.licence, "near": r.near, "near_km": r.near_km,
                    "district": r.district, "lon": round(lon, 5), "lat": round(lat, 5), "tile": r.tile})
        rec["likely_galamsey"] = signs.likely_galamsey(r.licence, (rec.get("signs") or {}).get("water"))
        # walked rivers within 1 km of the place, nearest first: where it sits on each river walk
        rec["rivers"] = near_rivers[i]
    # An inactive place keeps its page for two years, so one that turns out to lie outside Ghana is taken out altogether
    if gone := abroad(index, ghana):
        print(f"removed {len(gone)} places outside Ghana: {', '.join(sorted(gone))}")
    for pid in gone:
        del index[pid]
        shutil.rmtree(os.path.join(OUT, "chips", pid), ignore_errors=True)
    write_json(index_path(), index)

    aliases_path = os.path.join(DATA, "places", "aliases.json")
    active = {k for k, rec in index.items() if rec["active"]}
    aliases = resolve_aliases({**read_json(aliases_path, {}), **new_aliases}, active)
    write_json(aliases_path, {old: to for old, to in aliases.items() if to not in gone})

    seeds = gpd.GeoDataFrame({"id": clusters.id, "first_seen": clusters.first_seen},
                             geometry=clusters.seed, crs=clusters.crs)
    if previous is not None:  # keep seeds of places no longer active, so their ids can come back
        seeds = pd.concat([seeds, previous[~previous.id.isin({*seeds.id, *gone})].to_crs(clusters.crs)], ignore_index=True)
    with whole(os.path.join(OUT, "places", "seeds.geojson")) as path:
        seeds.to_file(path, driver="GeoJSON")

    shapes = clusters[["id", "ha", "licence", "geometry"]].copy()
    shapes["geometry"] = shapes.geometry.simplify(10)
    with whole(os.path.join(OUT, "places", "latest.geojson")) as path:
        shapes.to_crs(4326).to_file(path, driver="GeoJSON", COORDINATE_PRECISION=5)


def pictures_due(rec: dict, today: dt.date) -> list[str]:
    """Which pictures ("before", "after") an active place needs. Both when it has none, or when none were clear enough
    a week or more ago. A before picture again when the place turns out to have been cleared by then, and an after
    picture again when it is out of date because the place kept growing."""
    if not rec["active"]:
        return []
    chips = rec.get("chips")
    if not chips or chips.get("missing"):
        return ["before", "after"] if not chips or refresh.days_since(chips["checked"], today) >= CHIP_RETRY_DAYS else []
    too_late = "first_seen" in rec and chips["before"]["date"] >= rec["first_seen"]
    due = ["before"] if too_late and refresh.days_since(chips.get("before_checked"), today) >= refresh.DAYS else []
    return due + ["after"] * refresh.due(chips, rec, chips["after"]["date"], today)


def needs_chips(rec: dict, today: dt.date) -> bool:
    return bool(pictures_due(rec, today))


def find_picture(rec: dict, half: str, today: dt.date, **how):
    """The clearest picture from before the clearing, or since it was last seen to change, as (date, pixels) or None."""
    first, last = dt.date.fromisoformat(rec["first_seen"]), dt.date.fromisoformat(rec["last_seen"])
    days = (first - dt.timedelta(days=450), first - dt.timedelta(days=1)) if half == "before" else (last, today)
    return chips.clearest(rec["lon"], rec["lat"], CHIP_HALF_KM, *days, **how)


def find_newer(rec: dict, today: dt.date):
    """find_picture for a new "after" picture. A place that grows all through the rainy months has no clear day since
    it last grew, so then the clearest day since its old picture."""
    if found := find_picture(rec, "after", today):
        return found
    since = dt.date.fromisoformat(rec["chips"]["after"]["date"]) + dt.timedelta(days=1)
    until = dt.date.fromisoformat(rec["last_seen"]) - dt.timedelta(days=1)
    return chips.clearest(rec["lon"], rec["lat"], CHIP_HALF_KM, since, until) if since <= until else None


def save_pictures(rec: dict, found: dict, kept: dict):
    """Writes the pictures found ({half: (date, pixels)}) and notes them on the place, beside what is already kept."""
    entry = dict(kept)
    for half, (when, rgb) in found.items():
        files = {}
        for key, blob in chips.encode(rgb).items():
            rel = f"chips/{rec['id']}/{half}-{key}"
            write_bytes(os.path.join(OUT, rel), blob)
            files[key] = rel
        entry[half] = {"date": str(when), "files": files}
    if "after" in found:
        entry["ha"] = rec["ha"]  # the size the after picture shows, which decides when it is out of date
    rec["chips"] = entry


def retake(rec: dict, today: dt.date) -> bool:
    """Takes again whichever of a place's two pictures is due, and keeps the old one when no day is clear."""
    old, found = rec["chips"], {}
    for half in pictures_due(rec, today):
        note = "before_checked" if half == "before" else "checked"
        if got := find_newer(rec, today) if half == "after" else find_picture(rec, half, today):
            found[half] = got
            old = {k: v for k, v in old.items() if k != note}
            taken = str(got[0])
            if half == "after" and taken < rec["last_seen"] and refresh.days_since(taken, today) >= refresh.DAYS:
                old[note] = str(today)  # find_newer's, already out of date: without this it is due again next week
        else:
            old = {**old, note: str(today)}
            print(f"  {rec['id']}: no clear day for a new {half} picture, keeping the old one")
    save_pictures(rec, found, old)
    return bool(found)


def make_chips(today: dt.date, limit: int):
    index = read_json(index_path(), {})
    todo = refresh.queue(index.values(), lambda r: needs_chips(r, today), "chips")[:limit]
    print(f"chips: {len(todo)} places to image")
    without = []  # places with no clear pair, with the half that was found
    for n, rec in enumerate(todo, 1):
        chip = rec.get("chips") or {}
        replaced = False
        try:
            if chip and not chip.get("missing"):
                replaced = retake(rec, today)
            else:
                found = {half: find_picture(rec, half, today) for half in ("before", "after")}
                if all(found.values()):
                    save_pictures(rec, found, {})
                else:
                    looked = {"looked_harder": chip["looked_harder"]} if "looked_harder" in chip else {}
                    rec["chips"] = {"missing": True, "checked": str(today), **looked}
                    without.append((rec, found))
                    print(f"  {rec['id']}: no clear pair yet")
        except LOST as e:  # a dropped connection once ended a run 86 places in (2026-10-25)
            print(f"  {rec['id']}: skipped, {type(e).__name__}; tried again next run")
        else:
            if not rec["chips"].get("missing"):
                print(f"  {rec['id']}: {rec['chips']['before']['date']} -> {rec['chips']['after']['date']}{' (retake)' if replaced else ''}")
        # Save as we go: a long run that dies keeps its finished pictures. A retake has just replaced a picture file,
        # so its new date is saved at once
        if replaced or n % 20 == 0:
            write_json(index_path(), index)
    write_json(index_path(), index)
    look_harder(without, today, lambda: write_json(index_path(), index))


def look_harder(without: list, today: dt.date, save):
    """Looks for the missing halves in cloudier scenes, with the same checks on the picture and one more: no cloud
    over the place itself."""
    def waiting(rec):
        return refresh.days_since(rec["chips"].get("looked_harder"), today) < HARDER_EVERY_DAYS

    # Longest ago first, and never before that, or the largest places would take the half hour every month
    todo = sorted((w for w in without if not waiting(w[0])), key=lambda w: w[0]["chips"].get("looked_harder", ""))
    start, tried, got = time.monotonic(), 0, 0
    for rec, found in todo:
        if time.monotonic() - start >= HARDER_BUDGET_S:
            break
        tried += 1
        try:
            for half in ("before", "after"):
                found[half] = found[half] or find_picture(rec, half, today, max_items=HARDER_ITEMS, cloud=HARDER_CLOUD,
                                                          clear_middle=True)
                if not found[half]:
                    break
        except LOST as e:
            print(f"  {rec['id']}: skipped, {type(e).__name__}; tried again next run")
            continue
        if all(found.values()):
            save_pictures(rec, found, {})
            got += 1
            print(f"  {rec['id']}: {found['before'][0]} -> {found['after'][0]} (cloudier scenes)")
        else:
            rec["chips"]["looked_harder"] = str(today)
        save()  # each one takes a minute or more, and the step's own time limit can end the run at any point
    print(f"chips: looked in cloudier scenes for {tried} of {len(todo)} places, {got} now have a pair")


def make_signs(today: dt.date, limit: int, workers: int = 4):
    """Water readings for places with no licence to mine, largest first, so a backlog clears over a few runs."""
    index = read_json(index_path(), {})
    todo = refresh.queue(index.values(), lambda r: signs.needs_reading(r, today), "signs")[:limit]
    outlines = gpd.read_file(os.path.join(OUT, "places", "latest.geojson"))
    polys = dict(zip(outlines["id"], outlines.geometry, strict=True))
    print(f"signs: {len(todo)} places to measure")

    def measure(rec):
        # A retake reads only recent pictures, or it would find the same clear day as before
        old = rec.get("signs") or {}
        since = str(today - dt.timedelta(days=refresh.DAYS)) if "water" in old else rec["first_seen"]
        try:
            return rec, patient(lambda: signs.reading(polys[rec["id"]], since, today), SIGNS_RETRY_WAITS)
        except LOST as e:
            print(f"  {rec['id']}: skipped, {type(e).__name__}: {str(e)[:120]}; tried again next run")
            return rec, False

    # Each reading spends most of its time waiting on Earth Search, so several run at once
    with ThreadPoolExecutor(workers) as pool:
        for n, (rec, got) in enumerate(pool.map(measure, [r for r in todo if r["id"] in polys]), 1):
            if got is not False:
                if got:
                    rec["signs"] = {**got, "ha": rec["ha"]}
                elif "water" in (rec.get("signs") or {}):
                    rec["signs"]["checked"] = str(today)  # no clear picture for a retake: keep the old reading
                else:
                    rec["signs"] = {"missing": True, "checked": str(today)}
                rec["likely_galamsey"] = signs.likely_galamsey(rec["licence"], rec["signs"].get("water"))
            if n % 20 == 0:
                write_json(index_path(), index)  # save as we go: a long run that dies keeps its readings
    write_json(index_path(), index)


def readings_as_of(window_end: dt.date, today: dt.date) -> tuple[list[dt.date], bool]:
    return reading_days(window_end, today - dt.timedelta(days=READING_LAG_DAYS))


def needs_point(point: dict | None, tiles: list[str], readings: int) -> bool:
    """A month is recomputed when a new reading has arrived for it, or when the tiles switched on change.

    Readings arrive about once a month, so most weekly runs skip the trend entirely. A month that lacks a reading for
    some tile is also redone, once, if it was made when the search for readings went back fewer days than now.
    """
    if not point or point.get("covered") != sorted(tiles):
        return True
    if "granules" in point and len(point["granules"]) < len(tiles) * readings and point.get("lookback_days", 0) < LOOKBACK_DAYS:
        return True
    had = point.get("readings", len(SETTLE_OFFSETS_MONTHS) if point.get("settled") else -1)
    return had < readings


def months_to_count(points: dict, tiles: list[str], start: str, today: dt.date) -> list[dt.date]:
    """The window ends (the 22nd of each month since `start`) whose point is missing or out of date."""
    months = []
    month = dt.date.fromisoformat(start + "-22")
    while days := readings_as_of(month, today)[0]:
        if needs_point(points.get(f"{month:%Y-%m}"), tiles, len(days)):
            months.append(month)
        month = (month.replace(day=1) + dt.timedelta(days=32)).replace(day=22)
    return months


def drop_stale(points: dict, tiles: list[str]) -> dict:
    """Points summed over a different set of tiles are not comparable, so they go until they can be redone."""
    return {k: p for k, p in points.items() if p.get("covered") == sorted(tiles)}


def trend(today: dt.date, start: str = "2024-01"):
    """Hectares newly cleared in the 365 days to the 22nd of each month, by licence class, summed over tiles.

    A point is provisional until all its later readings exist, and is recomputed as each one arrives.
    """
    path = os.path.join(DATA, "trend.json")
    series = read_json(path, {"method_version": METHOD_VERSION, "points": {}})
    if series.get("method_version") != METHOD_VERSION:
        series = {"method_version": METHOD_VERSION, "points": {}}
    enabled = enabled_tiles()
    tiles = sorted(enabled)
    months = months_to_count(series["points"], tiles, start, today)
    if not months:
        series["points"] = drop_stale(series["points"], tiles)
        write_json(path, series)
        return

    # Tile by tile, so one tile's granules stay cached while its months are worked through:
    # months M, M+2 and M+4 share granules with their neighbours, and 6 is the smallest FIFO that reads each once
    per_month: dict[dt.date, list] = {m: [] for m in months}
    used: dict[dt.date, list] = {m: [] for m in months}
    covered: dict[dt.date, list] = {m: [] for m in months}

    @functools.cache
    def granules(day: dt.date) -> dict:
        return nasa.latest_per_tile(BELT_BBOX, day, LOOKBACK_DAYS)

    for tile in tiles:
        recent: OrderedDict = OrderedDict()
        for m in months:
            entries = [g[tile] for g in map(granules, readings_as_of(m, today)[0]) if tile in g]
            if not entries:
                continue
            readings = []
            for e in entries:
                if e["title"] not in recent:
                    recent[e["title"]] = nasa.read_status_and_date(e)
                    if len(recent) > 6:
                        recent.popitem(last=False)
                readings.append(recent[e["title"]])
            mask, date = window_mask([(r[0], r[1]) for r in readings], m)
            g = cluster_polygons(mask, date, readings[0][2], readings[0][3]).to_crs(WORK_CRS)
            g["tile"] = tile
            per_month[m].append(g)
            used[m] += [e["title"] for e in entries]
            covered[m].append(tile)
        print(f"trend: {tile} done for {len(months)} months", flush=True)

    lic = licence_layer(today)
    forest = zone.load()
    for m in months:
        if not per_month[m]:
            continue
        c = zone.counted(per_month[m], enabled, forest)
        c["licence"] = licences.classify(c, lic)
        s = summary.summarise(c.drop(columns="geometry"), top=0)
        days, settled = readings_as_of(m, today)
        series["points"][m.strftime("%Y-%m")] = {
            "date": str(m), "total_ha": s["total_ha"], "no_licence_to_mine": s["no_licence_to_mine"],
            # A tile with no granule for the month leaves the point incomplete: drop_stale removes it and a later
            # run redoes it, rather than a lasting false dip in the chart
            "covered": sorted(covered[m]), "settled": settled, "readings": len(days),
            "lookback_days": LOOKBACK_DAYS, "granules": used[m]}
        print(f"trend {m:%Y-%m}: {s['total_ha']} ha{'' if settled else ' (provisional)'}")
    series["points"] = drop_stale(series["points"], tiles)
    write_json(path, series)


def do(a: argparse.Namespace, today: dt.date) -> dict:
    """Runs the step asked for, and returns what it adds to its entry in status.json."""
    match a.command:
        case "weekly":
            tiles, data_date = weekly(today)
            return {"data_date": data_date, "tiles": tiles}
        case "chips":
            make_chips(today, a.limit)
        case "signs":
            make_signs(today, a.limit, a.workers)
        case "trend":
            trend(today)
        case "rivers" if a.places:
            river_fields()
        case "rivers":
            for slug in [a.river] if a.river else list(rivers.config() if a.course else rivers.walks()):
                if a.course:
                    rivers.make_course(slug)
                else:
                    rivers.build(slug, today, os.path.join(a.cache, slug) if a.cache else None)
        case "spread":
            return {"places": spread.build(today, sorted(enabled_tiles()), licence_layer(today), a.workers)}
    return {}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("command", choices=["weekly", "chips", "signs", "trend", "rivers", "spread"])
    p.add_argument("--today", default=str(dt.date.today()))
    p.add_argument("--limit", type=int, default=60)
    p.add_argument("--workers", type=int, default=4)
    p.add_argument("--river", help="rivers: one river's slug (default: all in pipeline/rivers.json)")
    p.add_argument("--course", action="store_true", help="rivers: remake the course instead of the pictures")
    p.add_argument("--cache", help="rivers: a folder of crops to reuse and add to (default: none, all downloaded)")
    p.add_argument("--places", action="store_true",
                   help="rivers: only redo each place's rivers from the saved outlines (for new pictures between weekly runs)")
    a = p.parse_args()
    today = dt.date.fromisoformat(a.today)
    status_path = os.path.join(DATA, "status.json")
    mine = {**read_json(status_path, {}).get(a.command, {}),
            "last_attempt": dt.datetime.now(dt.UTC).isoformat(timespec="seconds")}

    def save():  # re-read first, so another command that finished meanwhile keeps its entry
        status = read_json(status_path, {})
        status[a.command] = mine
        status["method_version"] = METHOD_VERSION
        write_json(status_path, status)

    try:
        mine.update(do(a, today))
        if a.command in ("weekly", "spread") or (a.command == "rivers" and not a.places):
            mine["last_success"] = mine["last_attempt"]
        mine["outcome"] = "ok"
    except Exception as e:  # noqa: BLE001  recorded so the site can say the update is late, then CI fails
        mine["outcome"] = f"failed: {type(e).__name__}: {e}"
        save()
        traceback.print_exc()
        raise SystemExit(1)
    save()


if __name__ == "__main__":
    main()
