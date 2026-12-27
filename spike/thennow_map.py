"""Bare ground "then" (dry seasons 2017 and 2018) and "now" (2025 and 2026) over all eight areas, from the class map (SCL) that comes
with every Sentinel-2 scene, read at 80 m. A cell is bare if most of its clear looks say so. Finished tiles are kept.

Run from the repo root: uv run --project pipeline python spike/thennow_map.py
"""
import concurrent.futures as cf
import json
import os
import sys
import threading
import time

import numpy as np
import rasterio
from pystac_client.exceptions import APIError
from rasterio.enums import Resampling

sys.path.insert(0, "pipeline")
from tracker import chips

OUT = "pipeline/out/checks/thennow"
os.makedirs(OUT, exist_ok=True)
EPOCHS = {"then": [("2016-11-01", "2017-03-31"), ("2017-11-01", "2018-03-31")], "now": [("2024-11-01", "2025-03-31"), ("2025-11-01", "2026-03-31")]}
LOOKS, SIZE, BARE = 6, 1373, 5
_searches = threading.Semaphore(3)


def scenes(tile, spans):
    code = f"MGRS-{int(tile[1:3])}{tile[3:]}"
    out = []
    for start, end in spans:
        for wait in (5, 15, 30, 60, 0):
            try:
                with _searches:
                    out += chips._catalogue().search(collections=["sentinel-2-c1-l2a"], datetime=f"{start}/{end}", max_items=60,
                                                     query={"grid:code": {"eq": code}, "eo:cloud_cover": {"lt": 70}}).items()
                    out += chips._catalogue().search(collections=["sentinel-2-l2a"], datetime=f"{start}/{end}", max_items=60,
                                                     query={"grid:code": {"eq": code}, "eo:cloud_cover": {"lt": 70}}).items()
                break
            except APIError:
                if not wait:
                    raise
                time.sleep(wait)
    # least empty first (a tile at the edge of a pass is part blank), then least cloudy
    seen = {i.datetime.date(): i for i in reversed(out)}
    return sorted(seen.values(), key=lambda i: i.properties.get("s2:nodata_pixel_percentage", 0) + i.properties["eo:cloud_cover"])


def job(tile, epoch):
    name = f"{OUT}/{tile}-{epoch}.npz"
    if os.path.exists(name):
        return
    t, looks, used = time.monotonic(), [], []
    for item in scenes(tile, EPOCHS[epoch]):
        for wait in (3, 10, 0):
            try:
                with rasterio.Env(**chips.HTTP), rasterio.open(item.assets["scl"].href) as s:
                    looks.append(s.read(1, out_shape=(SIZE, SIZE), resampling=Resampling.nearest))
                    grid = (s.crs.to_epsg(), *s.bounds)
                used.append(item.datetime.date().isoformat())
                break
            except rasterio.errors.RasterioIOError:
                time.sleep(wait)
        if len(looks) == LOOKS:
            break
    if len(looks) < 3:
        print(tile, epoch, "FAILED, only", len(looks), "looks", flush=True)
        return
    a = np.stack(looks)
    clear = np.isin(a, (2, 4, 5, 6, 7)).sum(0)
    bare = (a == BARE).sum(0)
    np.savez_compressed(name, bare=np.where(clear > 0, bare / np.maximum(clear, 1), 0).astype("float32"), clear=clear.astype("uint8"),
                        grid=np.array(grid), dates=np.array(used))
    print(tile, epoch, used, f"{(clear == 0).mean():.1%} never clear", round(time.monotonic() - t), "s", flush=True)


if __name__ == "__main__":
    tiles = [k for k, v in json.load(open("pipeline/tiles.json", encoding="utf8")).items() if v.get("enabled")]
    with cf.ThreadPoolExecutor(4) as pool:
        for f in [pool.submit(job, t, e) for e in EPOCHS for t in tiles]:
            try:
                f.result()
            except Exception as e:
                print("FAILED", repr(e)[:120], flush=True)
