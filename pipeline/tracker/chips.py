"""Before/after Sentinel-2 true-colour images of a place, small enough for phones on prepaid data."""
import datetime as dt
import io
import threading
import time
from collections.abc import Callable

import numpy as np
import rasterio
from PIL import Image
from pystac_client import Client
from rasterio.errors import RasterioIOError
from rasterio.warp import transform_bounds
from rasterio.windows import from_bounds

EARTH_SEARCH = "https://earth-search.aws.element84.com/v1"
# c1-l2a (reprocessed) has almost nothing before 2019, so older dates fall back to l2a
COLLECTIONS = ("sentinel-2-c1-l2a", "sentinel-2-l2a")
CLOUDY_SCL = (3, 8, 9, 10)   # cloud shadow, medium and high cloud probability, thin cirrus
MAX_CLOUD = 0.10  # over the picture itself
CLOUD = (0, 30)  # percent, over the whole 110 km scene
MAX_NODATA = 0.02
WIDTHS = (720,)
# A stalled read with no timeout hung a local run for 85 minutes (2026-10-25). Every read now gives
# up after a minute, and each place gets a few minutes before it waits for next week's retry.
HTTP = {"GDAL_HTTP_TIMEOUT": "60", "GDAL_HTTP_CONNECTTIMEOUT": "20", "GDAL_HTTP_MAX_RETRY": "2",
        "GDAL_HTTP_RETRY_DELAY": "5", "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR"}
PLACE_BUDGET_S = 180
MAX_BROKEN = 5  # Earth Search has a few broken files, but more than this one after another is our connection
# The scene cloud mask misses thick haze and broken cloud. Those look bright and grey, while mining
# ground is bright but yellow or orange. Measured on 120 images: clear ones score 0 to 0.13 (grey
# tailings), cloudy ones 0.22 (broken cloud), 0.34 and 0.91 (fog) (spike log section 14).
MAX_GREY = 0.18
# In mostly cloudy scenes the one small cloud a picture may have can sit right on the place. Of 16 pictures from such
# scenes, the 3 with cloud on the place scored 0.17 to 0.19 over the middle half, the rest 0.08 or less (29 Dec 2026).
MAX_GREY_MIDDLE = 0.12


def usable_chip(scl: np.ndarray) -> bool:
    nodata = float((scl == 0).mean())
    cloudy = float(np.isin(scl, CLOUDY_SCL).mean())
    return nodata <= MAX_NODATA and cloudy <= MAX_CLOUD + 1e-9


def hazy(rgb: np.ndarray, most: float = MAX_GREY) -> bool:
    v = rgb.astype(np.int16)
    low = v.min(axis=2)
    grey = (low >= 90) & (v.max(axis=2) - low < 35)
    return float(grey.mean()) > most


def middle(rgb: np.ndarray) -> np.ndarray:
    """The middle half of a picture, each way: the place itself and the ground around it."""
    h, w = rgb.shape[0] // 4, rgb.shape[1] // 4
    return rgb[h:rgb.shape[0] - h, w:rgb.shape[1] - w]


def _bbox(lon: float, lat: float, half_km: float) -> list[float]:
    d = half_km / 111.32
    return [lon - d, lat - d, lon + d, lat + d]


def _read(href: str, bbox: list[float]) -> np.ndarray:
    with rasterio.Env(**HTTP), rasterio.open(href) as src:
        b = transform_bounds(4326, src.crs, *bbox)
        return src.read(window=from_bounds(*b, src.transform), boundless=True, fill_value=0)


def unique_scenes(per_collection) -> list:
    """Scenes from all collections, least cloudy first, each once: both collections hold the same scenes
    (c1 reprocessed), and a repeat would use up one of a place's few tries on a scene already read."""
    seen, out = set(), []
    for item in (i for items in per_collection for i in items):  # c1 first, so its copy is the one kept
        # A tile is passed over at most once a day, so the day and the tile name one scene
        key = (item.datetime.date(), item.properties.get("grid:code") or item.properties.get("s2:mgrs_tile"))
        if key not in seen:
            seen.add(key)
            out.append(item)
    return sorted(out, key=lambda i: i.properties.get("eo:cloud_cover", 100))


_local = threading.local()


def _catalogue() -> Client:
    """One connection to Earth Search per thread, opened on first use (its landing page is one request per open)."""
    if not hasattr(_local, "cat"):
        _local.cat = Client.open(EARTH_SEARCH, timeout=60)
    return _local.cat


def search(bbox: list[float], start, end, max_items: int, cloud: tuple[int, int] = CLOUD) -> list:
    """Sentinel-2 scenes over bbox between start and end, least cloudy first, no repeats. `cloud` is the least and
    most cloud over the whole scene, in percent."""
    cat = _catalogue()
    return unique_scenes([cat.search(collections=[c], bbox=bbox, datetime=f"{start}/{end}",
                                     query={"eo:cloud_cover": {"gte": cloud[0], "lt": cloud[1]}}, max_items=max_items).items()
                          for c in COLLECTIONS])


def first_good(items, read: Callable, deadline: float = float("inf")):
    """(item, what `read` gives) for the first item it gives something for, or None. A broken file is passed over: one
    once ended a whole run (2026-10-25). Raises RasterioIOError (an OSError) when the connection looks lost, so the
    place is not marked as having no clear day: many failures in a row, or nothing read at all."""
    lost, in_a_row, any_read = None, 0, False
    for item in items:
        if time.monotonic() > deadline:
            break
        try:
            got = read(item)
        except RasterioIOError as e:
            lost, in_a_row = e, in_a_row + 1
            if in_a_row > MAX_BROKEN:
                raise
            continue
        if got is not None:
            return item, got
        in_a_row, any_read = 0, True
    if lost and not any_read:
        raise lost
    return None


def clearest(lon: float, lat: float, half_km: float, start: dt.date, end: dt.date, max_items: int = 40,
             cloud: tuple[int, int] = CLOUD, clear_middle: bool = False):
    """The least cloudy usable true-colour crop between start and end, as (date, HxWx3 uint8) or None. Raises when the
    connection fails (first_good)."""
    deadline = time.monotonic() + PLACE_BUDGET_S
    bbox = _bbox(lon, lat, half_km)
    found = first_good(search(bbox, start, end, max_items, cloud), lambda item: scene(item, bbox, clear_middle), deadline)
    return found and (found[0].datetime.date(), found[1])


def scene(item, bbox: list[float], clear_middle: bool = False) -> np.ndarray | None:
    """The true-colour crop of one scene, or None if it is cloudy, hazy or has gaps. `clear_middle` also refuses a cloud
    over the place itself."""
    if not usable_chip(_read(item.assets["scl"].href, bbox)[0]):
        return None
    rgb = np.moveaxis(_read(item.assets["visual"].href, bbox), 0, -1)
    if (rgb.sum(axis=2) == 0).mean() > MAX_NODATA or hazy(rgb):
        return None
    if clear_middle and hazy(middle(rgb), MAX_GREY_MIDDLE):
        return None
    return rgb


def encode(rgb: np.ndarray) -> dict[str, bytes]:
    """WebP keyed like '720.webp'. One size only: a chip holds 160 real pixels across, so a smaller copy adds no
    detail, and two files per place (before and after) keep the pictures under Cloudflare Pages' 20,000-file limit."""
    out = {}
    img = Image.fromarray(rgb)
    for w in WIDTHS:
        resized = img.resize((w, round(img.height * w / img.width)), Image.LANCZOS)
        buf = io.BytesIO()
        resized.save(buf, format="WEBP", quality=72)
        out[f"{w}.webp"] = buf.getvalue()
    return out
