"""The choice of newsroom pictures for the News page. No network: fetch is replaced."""
import json
import os

import numpy as np
import pytest
from PIL import Image

from tracker import newspics


def plain(w=900, h=600):
    return Image.fromarray(np.full((h, w, 3), 120, np.uint8))


@pytest.mark.parametrize("title", [
    "Galamsey: Two reportedly killed in clash", "Pit collapses at Samreboi", "Two bodies found in mine", "Miner drowns", "Boy, 9, dies in pit",
    "Three perish in galamsey pit at Bole District", "Miner loses his life", "Mine caves in", "Gunmen attack miners", "Suspected miner lynched"])
def test_no_picture_when_someone_was_hurt(title):
    assert newspics.refuse(title, plain()) == "someone was hurt or killed"


def test_diesel_is_not_a_death():
    assert newspics.refuse("NAIMOS seizes diesel on River Pra", plain()) is None


def test_a_plain_picture_may_be_shown_and_an_icon_may_not():
    assert newspics.refuse("NAIMOS destroys 92 machines on Tano River", plain()) is None
    assert newspics.refuse("NAIMOS destroys 92 machines on Tano River", plain(200, 200)) == "too small"


def test_a_face_is_refused_and_an_arrest_is_checked_more_carefully(monkeypatch):
    asked = []
    monkeypatch.setattr(newspics, "faces", lambda img, careful=False: asked.append(careful) or 1)
    assert newspics.refuse("Raid on River Pra", plain()) == "shows a face"
    assert newspics.refuse("Five arrested on River Pra", plain()) == "shows a face"
    assert asked == [False, True]


REPORT = {"title": "Raid on River Pra", "outlet": "3News", "link": "https://3news.com/a", "image": "https://3news.com/a.jpg"}
FILM = {"about": "A film", "link": "https://www.youtube.com/watch?v=abc", "minutes": 4}


def test_wanted():
    news = {"reports": [REPORT, {**REPORT, "link": "https://news.mongabay.com/b", "outlet": "Mongabay"},
                        {**REPORT, "link": "https://3news.com/none", "image": None}]}
    found = newspics.wanted(news, [FILM, {"about": "No picture", "link": "https://x.org/c"}])
    assert set(found) == {REPORT["link"], FILM["link"]}
    assert found[FILM["link"]]["image"] == "https://i.ytimg.com/vi/abc/maxresdefault.jpg"
    assert found[FILM["link"]]["chosen"] and not found[REPORT["link"]]["chosen"]


@pytest.mark.parametrize("removed", [REPORT["link"], REPORT["image"]])
def test_a_removed_story_or_picture_is_not_wanted(removed):
    assert newspics.wanted({"reports": [REPORT], "removed": [removed]}, []) == {}


@pytest.mark.parametrize("url", ["http://8.8.8.8/a.jpg", "file:///etc/passwd", "https://127.0.0.1/a", "https://10.0.0.1/a",
                                 "https://169.254.169.254/latest", "https://[::1]/a", "https:///a"])
def test_only_the_open_web(url):
    with pytest.raises(ValueError):
        newspics.check_public(url)
    newspics.check_public("https://8.8.8.8/a.jpg")


def test_every_redirect_is_checked(monkeypatch):
    class Moved:
        is_redirect, headers = True, {"Location": "https://127.0.0.1/secret"}
        def __enter__(self): return self
        def __exit__(self, *a): return None
    monkeypatch.setattr(newspics.requests, "get", lambda *a, **k: Moved())
    with pytest.raises(ValueError, match="public"):
        newspics.fetch("https://8.8.8.8/a.jpg")


def test_build_keeps_old_choices_and_clears_what_is_gone(monkeypatch, tmp_path):
    out, data = tmp_path / "news", tmp_path / "data"
    data.mkdir()
    monkeypatch.setattr(newspics, "DIR", str(out))
    monkeypatch.setattr(newspics, "INDEX", str(out / "pictures.json"))
    monkeypatch.setattr(newspics, "DATA", str(data))
    monkeypatch.setattr(newspics, "REPORTING", str(data / "reporting.json"))
    fetched = []

    def fetch(url):
        fetched.append(url)
        if "broken" in url:
            raise OSError("no answer")
        return plain()
    monkeypatch.setattr(newspics, "fetch", fetch)

    def run(reports, removed=(), chosen=()):
        (data / "news.json").write_text(json.dumps({"reports": reports, "removed": list(removed)}))
        (data / "reporting.json").write_text(json.dumps(list(chosen)))
        fetched.clear()
        return newspics.build(workers=2)

    hurt = {**REPORT, "link": "https://3news.com/h", "title": "Miner killed"}
    broken = {**REPORT, "link": "https://3news.com/x", "image": "https://3news.com/broken.jpg"}
    first = run([REPORT, hurt, broken])
    assert first[REPORT["link"]]["w"] == 800 and "no" in first[hurt["link"]] and broken["link"] not in first
    assert len([f for f in os.listdir(out) if f.endswith(".webp")]) == 1

    assert run([REPORT, hurt, broken]) == first
    assert fetched == [broken["image"]]  # only the one that failed is tried again

    # A headline the word rule now catches loses the picture it had, and one it no longer catches is looked at again
    index = json.loads((out / "pictures.json").read_text())
    index[hurt["link"]] = {**index[REPORT["link"]], "image": hurt["image"]}
    index[REPORT["link"]] = {"image": REPORT["image"], "no": newspics.WAS_HURT}
    (out / "pictures.json").write_text(json.dumps(index))
    assert run([REPORT, hurt]) == {k: first[k] for k in (REPORT["link"], hurt["link"])}

    # Chosen by a person, a refused picture is shown. As a plain report again, it is judged again
    picked = {"about": "Chosen", "link": hurt["link"], "image": hurt["image"]}
    assert "file" in run([REPORT], chosen=[picked])[hurt["link"]]
    assert run([REPORT, hurt]) == {k: first[k] for k in (REPORT["link"], hurt["link"])}

    os.remove(out / first[REPORT["link"]]["file"])
    run([REPORT])
    assert fetched == [REPORT["image"]]  # a lost copy is made again

    assert run([REPORT], removed=[REPORT["image"]]) == {}
    assert not [f for f in os.listdir(out) if f.endswith(".webp")]
