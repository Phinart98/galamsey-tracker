"""Year-by-year test pictures for the squares in areas.json (stage 2a): one dry-season Sentinel-2 picture a year, 2016 to
2026, and one Landsat picture from about 2002. Finished pictures are kept, so a stopped run carries on.

Run from the repo root: uv run --project pipeline python spike/years.py
"""
import collections
import concurrent.futures as cf
import datetime as dt
import json
import os
import sys
import threading
import time

import numpy as np
import rasterio
import requests
from PIL import Image
from pystac_client.exceptions import APIError
from rasterio.errors import RasterioIOError
from rasterio.warp import transform_bounds
from rasterio.windows import from_bounds

sys.path.insert(0, "pipeline")
from tracker import chips  # noqa: E402

OUT = "pipeline/out/checks/years"
PC = "https://planetarycomputer.microsoft.com/api"
HALF_KM, TRIES, WORKERS = 2.5, 10, 4
YEARS = range(2016, 2027)
_tok, _lock = {}, threading.Lock()
_searches = threading.Semaphore(4)  # Earth Search refuses bursts of searches; reading pictures is a different server


def sign(collection, href):
    with _lock:
        t, exp = _tok.get(collection, (None, 0))
        if exp < time.time():
            for wait in (3, 10, 20, 0):
                try:
                    r = requests.get(f"{PC}/sas/v1/token/{collection}", timeout=20)
                    r.raise_for_status()
                    break
                except requests.RequestException:
                    if not wait:
                        raise
                    time.sleep(wait)
            t = r.json()["token"]
            _tok[collection] = (t, time.time() + 1800)
    return f"{href}?{t}"


def pc_search(collection, bbox, start, end, cloud, **query):
    body = {"collections": [collection], "bbox": bbox, "datetime": f"{start}/{end}", "limit": 200,
            "query": {"eo:cloud_cover": {"lt": cloud}, **query}}
    for wait in (5, 15, 30, 0):
        try:
            r = requests.post(f"{PC}/stac/v1/search", json=body, timeout=90)
            r.raise_for_status()
            return sorted(r.json()["features"], key=lambda f: f["properties"]["eo:cloud_cover"])
        except requests.RequestException:
            if not wait:
                raise
            time.sleep(wait)


def judge(scl_href, visual_href, bbox):
    """(picture or None, reason, cloud share), by the same rules as chips.scene."""
    try:
        scl = chips._read(scl_href, bbox)[0]
        cloud = round(float(np.isin(scl, chips.CLOUDY_SCL).mean()), 3)
        if (scl == 0).mean() > chips.MAX_NODATA:
            return None, "gaps", cloud
        if not chips.usable_chip(scl):
            return None, "cloud", cloud
        rgb = np.moveaxis(chips._read(visual_href, bbox), 0, -1)
    except RasterioIOError:
        return None, "unreadable", None
    if (rgb.sum(axis=2) == 0).mean() > chips.MAX_NODATA:
        return None, "gaps", cloud
    return (None, "hazy", cloud) if chips.hazy(rgb) else (rgb, "ok", cloud)


def sentinel(area, year):
    bbox = chips._bbox(area["lon"], area["lat"], HALF_KM)
    start, end = dt.date(year - 1, 11, 1), dt.date(year, 3, 31)
    tried = []
    with _searches:
        for wait in (5, 15, 30, 0):
            try:
                scenes = chips.search(bbox, start, end, 40)[:TRIES]
                break
            except APIError:
                if not wait:
                    raise
                time.sleep(wait)
    es = [(i.datetime.date().isoformat(), i.assets["scl"].href, i.assets["visual"].href, "earth-search")
          for i in scenes]
    for src in (es, None):
        if src is None:
            src = [(f["properties"]["datetime"][:10], f["assets"]["SCL"]["href"], f["assets"]["visual"]["href"], "planetary")
                   for f in pc_search("sentinel-2-l2a", bbox, start, end, 60)]
            known = {t["date"] for t in tried if t["why"] != "unreadable"}
            src = [s for s in src if s[0] not in known][:TRIES]
        for date, scl, vis, where in src:
            if where == "planetary":
                scl, vis = sign("sentinel-2-l2a", scl), sign("sentinel-2-l2a", vis)
            rgb, why, cloud = judge(scl, vis, bbox)
            tried.append(dict(date=date, source=where, why=why, cloud=cloud))
            if rgb is not None:
                return rgb, tried
    if any(t["why"] == "unreadable" for t in tried):
        raise RuntimeError("some scenes could not be read")  # a connection fault must not count as a missing year
    return None, tried


def landsat_band(feature, name, bbox):
    for wait in (3, 10, 0):
        try:
            href = sign("landsat-c2-l2", feature["assets"][name]["href"])
            with rasterio.Env(**chips.HTTP), rasterio.open(href) as s:
                return s.read(1, window=from_bounds(*transform_bounds(4326, s.crs, *bbox), s.transform), boundless=True, fill_value=0)
        except RasterioIOError:
            if not wait:
                raise
            time.sleep(wait)


def landsat(area):
    """The clearest dry-season crop of 1999 to 2003: every scene's cloud mask is read first, colours only for the best one.
    Brightness is set from clear ground alone, because a stretch that includes cloud turns the land black."""
    bbox = chips._bbox(area["lon"], area["lat"], HALF_KM)
    found = [f for f in pc_search("landsat-c2-l2", bbox, "1999-11-01", "2003-05-30", 80,
                                  platform={"in": ["landsat-5", "landsat-7"]})
             if int(f["properties"]["datetime"][5:7]) in (11, 12, 1, 2, 3)]
    tried = []
    for f in found:
        qa = landsat_band(f, "qa_pixel", bbox).astype("uint16")
        inside = (qa != 1) & (qa != 0)
        bad = (((qa >> 1) | (qa >> 3) | (qa >> 4)) & 1).astype(bool)
        if inside.mean() >= 0.98:
            tried.append((float(bad[inside].mean()), f, inside & ~bad))
    tried.sort(key=lambda t: t[0])
    recs = [{"date": f["properties"]["datetime"][:10], "source": f["properties"]["platform"], "cloud": round(c, 3)} for c, f, _ in tried]
    if not tried or tried[0][0] > 0.3:
        return None, recs
    _, f, clear = tried[0]
    refl = np.stack([landsat_band(f, n, bbox) for n in ("red", "green", "blue")], -1).astype("float32") * 0.0000275 - 0.2
    lo, hi = np.percentile(refl[clear], 1, axis=0), np.percentile(refl[clear], 99.5, axis=0)
    rgb = (np.clip((refl - lo) / np.maximum(hi - lo, 0.08), 0, 1) ** (1 / 1.3) * 255).astype("uint8")
    return rgb, recs[1:] + recs[:1]  # the one used goes last, as for Sentinel-2


def job(area, year):
    name = f"{OUT}/{area['n']}-{year or 'landsat'}"
    if os.path.exists(name + ".json"):
        return json.load(open(name + ".json"))
    t = time.monotonic()
    try:
        rgb, tried = sentinel(area, year) if year else landsat(area)
    except Exception as e:  # a dropped connection: say so and leave it for the next run
        print(name, "FAILED, run again:", repr(e)[:120], flush=True)
        return None
    if rgb is not None:
        Image.fromarray(rgb).save(name + ".png")
    rec = dict(area=area["n"], year=year, ok=rgb is not None, seconds=round(time.monotonic() - t), tried=tried)
    json.dump(rec, open(name + ".json", "w"))
    print(name, "ok " + str(tried[-1]) if rec["ok"] else f"NOTHING after {len(tried)}", rec["seconds"], "s", flush=True)
    return rec


if __name__ == "__main__":
    areas = json.load(open(f"{OUT}/areas.json", encoding="utf8"))
    jobs = [(a, y) for y in (YEARS if "landsat" not in sys.argv else (None,)) for a in areas]
    with cf.ThreadPoolExecutor(WORKERS) as pool:
        recs = [r for r in pool.map(lambda j: job(*j), jobs) if r]
    print(len(recs), "of", len(jobs), "finished")
    print(collections.Counter(t.get("why") for r in recs if r["year"] for t in r["tried"]))
    for a in areas:
        got = [r["year"] for r in recs if r["area"] == a["n"] and r["ok"] and r["year"]]
        print(a["n"], a["near"], "missing", sorted(set(YEARS) - set(got)))
