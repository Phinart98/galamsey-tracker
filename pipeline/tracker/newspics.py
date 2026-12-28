"""Small copies of the newsrooms' own pictures, shown beside the link to each story on the News page.

The newsroom's address for a picture comes from data/news.json (apps/site/scripts/collect-news.mjs reads it from the
story's page) or, for the stories in apps/site/src/data/reporting.json, was chosen by a person. A copy is made because some
newsrooms do not let other sites load their pictures, and because the originals are up to 3 MB each.

A picture found by the program is left out when the headline is about someone hurt or killed, and when a face can be
found in it, so the page never shows a victim or accuses a person by their face. The choice and the copy are kept in
pipeline/out/news, so each picture is fetched once. To take a picture down, add its address to `removed` in data/news.json.
"""
import hashlib
import io
import ipaddress
import os
import re
import socket
import threading
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import parse_qs, urljoin, urlparse

import cv2
import numpy as np
import requests
from PIL import Image, ImageOps

from tracker.config import DATA, OUT, REPO
from tracker.jsonio import read_json, write_json

DIR = os.path.join(OUT, "news")
INDEX = os.path.join(DIR, "pictures.json")
REPORTING = os.path.join(REPO, "apps", "site", "src", "data", "reporting.json")
WIDTH = 800
MIN_WIDTH = 300  # smaller ones are logos and icons
MAX_BYTES = 15_000_000
AGENT = "Mozilla/5.0 (compatible; news-link-checker)"
STILL = "https://i.ytimg.com/vi/{}/maxresdefault.jpg"
# Mongabay's photos often belong to someone else and need their permission
NOT_FROM = {"Mongabay"}
# Every death, cave-in and attack that reports.mjs accepts as a report must be here too
HURT = re.compile(r"\b(dead|die[sd]?\b|dying|deaths?|deadly|fatal|kill|drown|shot\b|shoot|gunm[ae]n|gunfire|gunpoint|open(s|ed)? fire"
                  r"|murder|lynch|beaten|assault|attack|ambush|clash|abduct|kidnap|perish|crushed|los(es?|t|ing) (his|her|their) li(fe|ves)"
                  r"|claims? (\w+ )?li(fe|ves)|trapped|cav(e|es|ed|ing)[ -]in\b|bod(y|ies)\b|corpse|injur|wound|(?<!bridge )collaps|buried)",
                  re.IGNORECASE)
WAS_HURT = "someone was hurt or killed"
ARREST = re.compile(r"arrest|\bnab|suspect|swoop|detain|custody|remand|\bheld\b|jail|nationals|foreigners", re.IGNORECASE)
cv2.ocl.setUseOpenCL(False)  # the same answers on every computer, whatever graphics chip it has
_finders = None
_one_at_a_time = threading.Lock()  # OpenCV's finders give errors or wrong answers when threads share them


def faces(img: Image.Image, careful: bool = False) -> int:
    """How many faces the finder sees. `careful` also counts weaker signs of one."""
    global _finders
    grey = img.convert("L")
    grey = grey.resize((1000, max(1, round(1000 * grey.height / grey.width))))
    y = cv2.equalizeHist(np.asarray(grey))
    # The profile finder knows one side only, so the picture is also shown to it mirrored
    with _one_at_a_time:
        if _finders is None:
            _finders = [cv2.CascadeClassifier(cv2.data.haarcascades + f"haarcascade_{n}.xml")
                        for n in ("frontalface_alt2", "profileface")]
        views = [(_finders[0], y), (_finders[1], y), (_finders[1], cv2.flip(y, 1))]
        return sum(len(f.detectMultiScale(v, 1.08, 2 if careful else 4, minSize=(18, 18))) for f, v in views)


def refuse(title: str, img: Image.Image) -> str | None:
    """Why a picture may not be shown beside this headline, or None when it may."""
    if HURT.search(title):
        return WAS_HURT
    if img.width < MIN_WIDTH:
        return "too small"
    if faces(img, careful=bool(ARREST.search(title))):
        return "shows a face"
    return None


def check_public(url: str):
    """The address comes from someone else's page, so it may only lead to the open web, never to this machine or its network."""
    p = urlparse(url)
    if p.scheme != "https" or not p.hostname:
        raise ValueError("not a public https address")
    for info in socket.getaddrinfo(p.hostname, p.port or 443, type=socket.SOCK_STREAM):
        if not ipaddress.ip_address(info[4][0]).is_global:
            raise ValueError("not a public https address")


def fetch(url: str) -> Image.Image:
    for _ in range(5):
        check_public(url)
        with requests.get(url, headers={"User-Agent": AGENT}, timeout=40, stream=True, allow_redirects=False) as r:
            if r.is_redirect:
                url = urljoin(url, r.headers["Location"])
                continue
            r.raise_for_status()
            data = r.raw.read(MAX_BYTES + 1, decode_content=True)
        break
    else:
        raise ValueError("too many redirects")
    if len(data) > MAX_BYTES:
        raise ValueError("over the size limit")
    return ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")


def save(img: Image.Image, link: str) -> dict:
    img.thumbnail((WIDTH, WIDTH), Image.LANCZOS)
    name = hashlib.sha256(link.encode()).hexdigest()[:16] + ".webp"
    os.makedirs(DIR, exist_ok=True)
    img.save(os.path.join(DIR, name), format="WEBP", quality=72)
    return {"file": name, "w": img.width, "h": img.height}


def wanted(news: dict, reporting: list) -> dict[str, dict]:
    """Every story whose picture may be tried, by its link."""
    removed = set(news.get("removed", []))
    found = {r["link"]: {"image": r["image"], "title": r["title"], "chosen": False}
             for r in news.get("reports", []) if r.get("image") and r["outlet"] not in NOT_FROM}
    for r in reporting:
        # `minutes` marks a film. Its picture is the one its channel gave it on YouTube
        image = STILL.format(parse_qs(urlparse(r["link"]).query)["v"][0]) if r.get("minutes") else r.get("image")
        if image:
            found[r["link"]] = {"image": image, "title": r["about"], "chosen": True}
    return {link: w for link, w in found.items() if link not in removed and w["image"] not in removed}


def build(workers: int = 4) -> dict:
    want = wanted(read_json(os.path.join(DATA, "news.json"), {}), read_json(REPORTING, []))
    # A choice stands until the newsroom's address for the picture or our word rule changes, or its copy is lost
    index = {k: v for k, v in read_json(INDEX, {}).items()
             if k in want and v["image"] == want[k]["image"] and v.get("chosen", False) == want[k]["chosen"]
             and (v.get("no") == WAS_HURT) == (not want[k]["chosen"] and bool(HURT.search(want[k]["title"])))
             and ("file" not in v or os.path.exists(os.path.join(DIR, v["file"])))}

    def one(item):
        link, w = item
        try:
            img = fetch(w["image"])
            why = None if w["chosen"] else refuse(w["title"], img)
            return link, {"image": w["image"], **({"chosen": True} if w["chosen"] else {}), **({"no": why} if why else save(img, link))}
        except Exception as e:  # noqa: BLE001  one picture never stops the rest: it is tried again next week
            print(f"news picture skipped, {type(e).__name__}: {link}")
            return link, None

    new = [(k, w) for k, w in want.items() if k not in index]
    with ThreadPoolExecutor(workers) as ex:
        index.update({link: v for link, v in ex.map(one, new) if v})
    write_json(INDEX, dict(sorted(index.items())))
    keep = {v["file"] for v in index.values() if "file" in v}
    for f in os.listdir(DIR):
        if f.endswith(".webp") and f not in keep:
            os.remove(os.path.join(DIR, f))
    print(f"news pictures: {len(new)} new looked at, {len(keep)} shown, {len(index) - len(keep)} left out")
    return index


if __name__ == "__main__":
    build()
