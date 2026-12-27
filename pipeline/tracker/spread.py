"""The same land over the years: four dated pictures of one 5 km square, from its first clear dry season (2017 or 2018) to the latest.

    uv run python -m tracker.run spread     # once a year, after the dry season (spread.yml)

No square is chosen by hand. The shortlist is every 5 km square with enough Likely galamsey land, no mining lease
touching it and hardly any bare ground in 2017 and 2018. Then the pictures decide (`verdict`): hardly any bright ground
at first, a lot now, and no real step back in between. The marks were set on eight squares and tried unchanged on twelve
others (docs/validation/2026-10-data-spike.md).

The class map that comes with old scenes is only good enough for the shortlist: some early 2020 ones call a whole square
bare, and some from 2017 and 2018 miss white clouds. So cloud and haze are measured from each picture itself.

Output, kept on the `spread-state` release: pipeline/out/spread/places.json, the pictures beside it, and bare/ (the bare
ground of 2017 and 2018 per tile, which never changes, so it is made once).
"""
import datetime as dt
import io
import itertools
import json
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import geopandas as gpd
import numpy as np
import rasterio
from PIL import Image
from pyproj import Transformer
from pystac_client.exceptions import APIError
from rasterio.enums import Resampling
from rasterio.errors import RasterioIOError
from shapely.geometry import box

from tracker import chips, places
from tracker.config import CACHE, OUT, WORK_CRS
from tracker.jsonio import read_json, write_json
from tracker.licences import NO_LICENCE_TO_MINE

DIR = os.path.join(OUT, "spread")
HALF_M, STEP_M = 2500, 1000   # half a square's side, and how far apart the squares tried are
FIRST = 2017                  # the first dry season with free Sentinel-2 pictures everywhere (2016 has almost none)

# The shortlist
MAX_BARE, MIN_LIKELY_HA, MAX_OTHER, MIN_SEEN = 0.05, 15, 0.25, 0.9
APART_M, TRY = 8000, 48
# The pictures: bright ground is red over MARK once the forest is brought to FOREST
FOREST = np.array([38.0, 56.0, 40.0])
MARK, MAX_THEN, MIN_NOW, MAX_DIP = 120, 0.05, 0.12, 0.03
# How good each picture must be. Clear ones have a haze of 7 to 52. Mine sand is as white as cloud, but it stays
MAX_HAZE, MAX_WHITE = 55, 0.01
CLEAR, FINALISTS, GOOD = 0.02, 6, 45
KEEP, PER_DISTRICT, FEWEST = 12, 2, 4
MAX_SKIPPED = 5  # squares of the 48 that a lost connection may leave unjudged
KEEP_DAYS = 14   # how long a replaced set's pictures stay: the live site links to them until a publish works
SIZES = {"": 810, "-s": 240}  # the large picture, and the small one that picks it
WAITS = (3, 10, 25, None)
MAX_BROKEN = 2  # files of one square and season that may fail: more than that is the connection, not the files
_searches = threading.Semaphore(3)  # Earth Search refuses bursts


def dry(year: int) -> tuple[str, str]:
    """The dry season that ends in `year`: clear skies, and the same colours every year."""
    return f"{year - 1}-11-01", f"{year}-03-31"


def seasons(today: dt.date) -> list[list[tuple[str, str]]]:
    """For each of the four pictures, the dry season wanted and the one to use if that has nothing clear."""
    last = today.year if today.month >= 4 else today.year - 1
    a, b = (round(FIRST + (last - FIRST) * k / 3) for k in (1, 2))
    return [[dry(FIRST), dry(FIRST + 1)], [dry(a), dry(a + 1)], [dry(b), dry(b + 1)], [dry(last), dry(last - 1)]]


def patient(fn, *args):
    """fn(*args), tried again after a wait when the connection drops."""
    for wait in WAITS:
        try:
            return fn(*args)
        except (RasterioIOError, APIError):
            if wait is None:
                raise
            time.sleep(wait)


# --- judging a picture from the picture itself ---

def forest_of(rgb: np.ndarray) -> np.ndarray:
    """The darker, not darkest, part of the picture: forest, wherever at least half of it still stands."""
    v = rgb.astype("float32").mean(axis=2)
    lo, hi = np.percentile(v, (20, 60))
    return (v >= lo) & (v <= hi)


def faults(rgb: np.ndarray) -> tuple[float, float] | None:
    """(share that is white, haze over the forest), or None if part is missing or a colour is lost to zero."""
    v = rgb.astype("int16")
    lo, hi = v.min(axis=2), v.max(axis=2)
    if (hi == 0).mean() > 0.01 or (lo == 0).mean() > 0.2:
        return None
    return float(((lo >= 130) & (hi - lo < 30)).mean()), float(np.median(lo[forest_of(rgb)]))


def score(rgb: np.ndarray) -> float | None:
    """For choosing between dates, lower is better: 1% of white counts like 10 steps of haze."""
    f = faults(rgb)
    return None if f is None else f[0] * 1000 + f[1]


def usable(rgb: np.ndarray) -> bool:
    """Good enough to stand as the latest picture: some haze is fine, but cloud would count as bright ground."""
    white, haze = faults(rgb)
    return white <= MAX_WHITE and haze <= MAX_HAZE


def level(rgb: np.ndarray) -> np.ndarray:
    """Each colour shifted so the forest is the same green in every picture, whatever the light that day."""
    v = rgb.astype("float32")
    return v + (FOREST - np.median(v[forest_of(rgb)], axis=0)).astype("float32")


def bright(rgb: np.ndarray) -> float:
    return float((level(rgb)[..., 0] > MARK).mean())


def refused(when: int, rgb: np.ndarray) -> str | None:
    """What one picture alone rules out. `when` is 0 for the first picture and 3 for the latest."""
    f, b = faults(rgb), bright(rgb)
    if f is None or f[1] > MAX_HAZE:
        return "hazy or damaged picture"
    if when == 0 and b > MAX_THEN:
        return f"already {b:.0%} bright at first"
    if when == 3 and b < MIN_NOW:
        return f"only {b:.0%} bright now"
    return None


def verdict(four: list[np.ndarray]) -> str | None:
    """Why these four pictures are not used, or None if they are."""
    for when, rgb in enumerate(four):
        if why := refused(when, rgb):
            return why
    white = [faults(rgb)[0] for rgb in four]
    if max(white[:3]) > max(MAX_WHITE, white[3]):
        return "cloud in an older picture"  # white that has gone again was not mine sand
    b = [bright(rgb) for rgb in four]
    if any(q < p - MAX_DIP for p, q in itertools.pairwise(b)):
        return "bright ground went down between two pictures"
    return None


def even(four: list[np.ndarray]) -> list[np.ndarray]:
    """The four as shown: same forest green, and one brightness for all, so a colour means the same in each."""
    base, levelled = FOREST.mean(), [level(rgb) for rgb in four]
    top = max(base + 60, *(np.percentile(v.max(axis=2), 99.5) for v in levelled))
    return [np.clip(np.where(v > base, base + (v - base) * (235 - base) / (top - base), v), 0, 255).astype("uint8")
            for v in levelled]


# --- the shortlist ---

def bare_then(tile: str) -> dict:
    """Ground bare in most clear looks of the first two dry seasons, at 80 m, from the class map (SCL)."""
    path = os.path.join(DIR, "bare", f"{tile}.npz")
    if os.path.exists(path):
        with np.load(path) as z:
            return dict(z)
    looks, grid = [], None
    for item in _tile_scenes(tile, [dry(FIRST), dry(FIRST + 1)]):
        try:
            a, grid = patient(_class_map, item.assets["scl"].href)
        except RasterioIOError:  # a broken file: the next date will do
            continue
        looks.append(a)
        if len(looks) == 6:
            break
    if len(looks) < 3:
        raise RuntimeError(f"{tile}: only {len(looks)} looks at {FIRST} and {FIRST + 1}")
    a = np.stack(looks)
    clear = np.isin(a, (2, 4, 5, 6, 7)).sum(0)
    out = {"bare": ((a == 5).sum(0) * 2 >= clear) & (clear >= 2), "seen": clear >= 2, "grid": np.array(grid)}
    os.makedirs(os.path.dirname(path), exist_ok=True)
    np.savez_compressed(path, **out)
    print(f"spread: {tile} bare ground in {FIRST} and {FIRST + 1} from {len(looks)} dates", flush=True)
    return out


def _class_map(href: str):
    with rasterio.Env(**chips.HTTP), rasterio.open(href) as src:
        return src.read(1, out_shape=(1373, 1373), resampling=Resampling.nearest), (src.crs.to_epsg(), *src.bounds)


def _tile_scenes(tile: str, spans) -> list:
    """One tile's scenes, whole and clear ones first, one per day."""
    query = {"grid:code": {"eq": f"MGRS-{int(tile[1:3])}{tile[3:]}"}, "eo:cloud_cover": {"lt": 70}}

    def find(collection, start, end):
        with _searches:
            return list(chips._catalogue().search(collections=[collection], datetime=f"{start}/{end}", max_items=60, query=query).items())

    found = [i for c in chips.COLLECTIONS for s in spans for i in patient(find, c, *s) if _free(i, "scl")]
    days = {i.datetime.date(): i for i in reversed(found)}
    return sorted(days.values(), key=lambda i: i.properties.get("s2:nodata_pixel_percentage", 0) + i.properties["eo:cloud_cover"])


def _free(item, asset: str) -> bool:
    """Some old scenes are only in a bucket that charges the reader."""
    return item.assets[asset].href.startswith("https")


def shortlist(index: dict, licences: gpd.GeoDataFrame, bare: dict[str, dict]) -> list[dict]:
    """Squares worth making pictures of, most Likely galamsey land first, none near another."""
    rows = [p for p in index.values() if p.get("active")]
    pts = gpd.GeoSeries(gpd.points_from_xy([p["lon"] for p in rows], [p["lat"] for p in rows]), crs=4326)
    ha = np.array([p["ha"] for p in rows])
    likely = np.array([bool(p.get("likely_galamsey")) for p in rows])
    leases, found = mining_leases(licences), []
    for g in bare.values():
        epsg, left, _, right, top = g["grid"]
        px = (right - left) / g["seen"].shape[0]
        n, step = round(2 * HALF_M / px), round(STEP_M / px)
        here, held = pts.to_crs(int(epsg)), leases.to_crs(int(epsg)).sindex
        x, y = here.x.values, here.y.values
        back = Transformer.from_crs(int(epsg), 4326, always_xy=True)
        for r in range(0, g["seen"].shape[0] - n, step):
            for c in range(0, g["seen"].shape[1] - n, step):
                cx, cy = left + c * px + HALF_M, top - r * px - HALF_M
                near = (abs(x - cx) < HALF_M) & (abs(y - cy) < HALF_M)
                good = ha[near & likely].sum()
                if good < MIN_LIKELY_HA or 1 - good / ha[near].sum() > MAX_OTHER:
                    continue
                cells = (slice(r, r + n), slice(c, c + n))
                seen = g["seen"][cells].sum()
                if seen < MIN_SEEN * n * n or g["bare"][cells].sum() / seen > MAX_BARE:
                    continue
                if len(held.query(_square(cx, cy), "intersects")):
                    continue
                districts = [rows[i]["district"] for i in np.flatnonzero(near & likely) if rows[i].get("district")]
                if districts:  # without one there is no way to say where it is
                    lon, lat = back.transform(cx, cy)
                    found.append({"lon": round(lon, 5), "lat": round(lat, 5), "likely_ha": round(float(good)),
                                  "district": max(sorted(set(districts)), key=districts.count)})
    found.sort(key=lambda s: (-s["likely_ha"], s["lon"], s["lat"]))
    picked = []
    for s in found:
        if all(_metres(s, p) >= APART_M for p in picked):
            picked.append({"id": f"{round(s['lat'] * 1000)}n{round(-s['lon'] * 1000)}w", **s})
        if len(picked) == TRY:
            break
    print(f"spread: {len(found)} squares possible, {len(picked)} to try", flush=True)
    return picked


def mining_leases(licences: gpd.GeoDataFrame) -> gpd.GeoDataFrame:
    return licences[~licences.cls.isin(NO_LICENCE_TO_MINE)]


def _square(x: float, y: float):
    return box(x - HALF_M, y - HALF_M, x + HALF_M, y + HALF_M)


def _metres(a: dict, b: dict) -> float:
    return float(np.hypot((a["lon"] - b["lon"]) * 110700, (a["lat"] - b["lat"]) * 110600))


def licensed(licences: gpd.GeoDataFrame) -> list[str] | None:
    """Squares a mining lease touches now. The set is made once a year, so the weekly run asks again: the site
    says these squares have no licence to mine, and takes one down as soon as that is no longer so. None when the set
    could not be restored this week: the last answer then stands, or a square with a lease would come back."""
    path = os.path.join(DIR, "places.json")
    if not os.path.exists(path):
        return None
    found = read_json(path, {}).get("places", [])
    held = mining_leases(licences).to_crs(WORK_CRS).sindex
    at = Transformer.from_crs(4326, WORK_CRS, always_xy=True)
    return [p["id"] for p in found if len(held.query(_square(*at.transform(p["lon"], p["lat"])), "intersects"))]


# --- the pictures ---

def picture(square: dict, spans) -> tuple[str, np.ndarray] | None:
    """(day, the untouched crop) of the best date in the wanted season, or the other one if that has nothing clear.
    The latest picture is there to show the land now, so a usable one of this season beats a clearer one a year old.
    Crops are kept in the cache, so a run cut short by a dropped connection carries on where it stopped."""
    cached = os.path.join(CACHE, "spread", f"{square['id']}-{spans[0][1][:4]}")
    if os.path.exists(cached + ".json"):
        return read_json(cached + ".json", {})["date"], np.asarray(Image.open(cached + ".png"))
    bbox, best = chips._bbox(square["lon"], square["lat"], HALF_M / 1000), None
    latest = spans[0] > spans[-1]  # only the latest picture falls back to an earlier season (seasons)

    def find(start, end):
        with _searches:
            return [i for i in chips.search(bbox, start, end, 40) if _free(i, "scl") and _free(i, "visual")]

    def read(item, asset):
        """The crop, or None for a broken file: the next date will do."""
        try:
            return patient(chips._read, item.assets[asset].href, bbox)
        except RasterioIOError:
            broken.append(item.id)
            if len(broken) > MAX_BROKEN:
                raise
            return None

    for start, end in spans:
        clear, broken = [], []
        for item in patient(find, start, end):
            if (classes := read(item, "scl")) is None:
                continue
            scl = classes[0]
            cloud = float(np.isin(scl, chips.CLOUDY_SCL).mean())
            if (scl == 0).mean() <= chips.MAX_NODATA and cloud <= CLEAR:
                clear.append((cloud, item))
        for _, item in sorted(clear, key=lambda c: c[0])[:FINALISTS]:
            if (bands := read(item, "visual")) is None:
                continue
            rgb = np.moveaxis(bands, 0, -1)
            s = score(rgb)
            if s is None:
                continue
            rank = (latest and not usable(rgb), s)
            if best is None or rank < best[0]:
                best = rank, item.datetime.date().isoformat(), rgb
        if best and (not best[0][0] if latest else best[0][1] <= GOOD):
            break
    if best is None:
        return None
    os.makedirs(os.path.dirname(cached), exist_ok=True)
    Image.fromarray(best[2]).save(cached + ".png")
    write_json(cached + ".json", {"date": best[1]})
    return best[1:]


def four_of(square: dict, wanted) -> tuple[list | None, str | None]:
    """The square's four (day, crop) pictures, or why it has none. Latest and first come first: they rule out most
    squares, and then the two in between are never fetched."""
    got = {}
    for when in (3, 0, 1, 2):
        got[when] = picture(square, wanted[when])
        if got[when] is None:
            return None, "no clear picture"
        if why := refused(when, got[when][1]):
            return None, why
    four = [got[when] for when in range(4)]
    why = verdict([rgb for _, rgb in four])
    return (None, why) if why else (four, None)


def choose(tried: list[tuple[dict, list | None]]) -> list[tuple[dict, list]]:
    """The squares that passed, in shortlist order, a few to a district."""
    kept, per = [], {}
    for square, four in tried:
        d = square["district"]
        if four and per.get(d, 0) < PER_DISTRICT and len(kept) < KEEP:
            per[d] = per.get(d, 0) + 1
            kept.append((square, four))
    return kept


def encode(rgb: np.ndarray, width: int) -> bytes:
    buf = io.BytesIO()
    Image.fromarray(rgb).resize((width, width), Image.LANCZOS).save(buf, format="WEBP", quality=75)
    return buf.getvalue()


def save(kept: list[tuple[dict, list]], today: dt.date):
    """Pictures first, then the list that names them. A replaced set's pictures stay for two weeks at least: the live
    site links to them until a publish works, and this may run twice before one does."""
    path = os.path.join(DIR, "places.json")
    last, new = read_json(path, {}), []
    os.makedirs(DIR, exist_ok=True)
    for square, four in kept:
        shots = []
        for (day, _), rgb in zip(four, even([rgb for _, rgb in four]), strict=True):
            for end, width in SIZES.items():
                with open(os.path.join(DIR, f"{square['id']}-{day}{end}.webp"), "wb") as f:
                    f.write(encode(rgb, width))
            shots.append({"date": day, "file": f"{square['id']}-{day}.webp", "small": f"{square['id']}-{day}-s.webp"})
        new.append({**square, "pictures": shots})
    def files(places):
        return sorted(s[k] for p in places for s in p["pictures"] for k in ("file", "small"))

    since = str(today - dt.timedelta(days=KEEP_DAYS))
    replaced = [r for r in last.get("replaced", []) if r["on"] >= since]
    if last.get("places"):
        replaced.append({"on": str(today), "files": files(last["places"])})
    write_json(path, {"made": str(today), "places": new, "replaced": replaced})
    used = set(files(new)).union(*(r["files"] for r in replaced))
    for f in os.listdir(DIR):
        if f.endswith(".webp") and f not in used:
            os.remove(os.path.join(DIR, f))


def build(today: dt.date, tiles, licences: gpd.GeoDataFrame, workers: int = 4) -> int:
    """Makes the year's set and returns how many places it has, or 0 when too few passed and the last set stays."""
    with open(os.path.join(OUT, "places", "index.json"), encoding="utf-8") as f:
        index = json.load(f)
    with ThreadPoolExecutor(workers) as pool:
        bare = dict(zip(tiles, pool.map(bare_then, tiles), strict=True))
    squares, wanted, skipped = shortlist(index, licences, bare), seasons(today), []

    def attempt(square):
        try:
            four, why = four_of(square, wanted)
        except (OSError, APIError) as e:  # one square's bad connection must not end the run
            four, why = None, f"skipped, {type(e).__name__}"
            skipped.append(square["id"])
        print(f"  {square['id']} {square['district']}: {why or 'passes, ' + ', '.join(day for day, _ in four)}", flush=True)
        return square, four

    with ThreadPoolExecutor(workers) as pool:
        kept = choose(list(pool.map(attempt, squares)))
    if len(skipped) > MAX_SKIPPED:  # not a fair choice: fail, so the last set stays and the next date tries again
        raise RuntimeError(f"spread: {len(skipped)} of {len(squares)} squares could not be read")
    if len(kept) < FEWEST:
        print(f"::warning::spread: only {len(kept)} places passed, so the last set stays")
        return 0
    cache = os.path.join(CACHE, "places")
    at = gpd.GeoDataFrame(geometry=gpd.points_from_xy([s["lon"] for s, _ in kept], [s["lat"] for s, _ in kept]), crs=4326).to_crs(WORK_CRS)
    near, km, _ = places.name(at, places.settlements(cache), places.districts(cache))
    for (square, _), n, k in zip(kept, near, km, strict=True):
        square.update({"near": n, "near_km": k})
    save(kept, today)
    print(f"spread: {len(kept)} places")
    return len(kept)
