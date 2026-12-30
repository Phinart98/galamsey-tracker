import datetime as dt
from types import SimpleNamespace

import numpy as np
import pytest
from rasterio.errors import RasterioIOError

from tracker import chips


def _item(name):
    return SimpleNamespace(datetime=dt.datetime(2026, 12, 1), assets={"scl": SimpleNamespace(href=f"{name}/scl"), "visual": SimpleNamespace(href=f"{name}/rgb")})


def test_a_scene_whose_file_cannot_be_read_is_skipped_not_fatal(monkeypatch):
    def read(href, bbox):
        if href.startswith("broken"):
            raise RasterioIOError("not recognized as being in a supported file format")
        if href.endswith("scl"):
            return np.full((1, 4, 4), 4, dtype=np.uint8)
        return np.full((3, 4, 4), 60, dtype=np.uint8)

    monkeypatch.setattr(chips, "_read", read)
    day = dt.date(2026, 12, 1)
    monkeypatch.setattr(chips, "search", lambda *a: [_item("broken"), _item("good")])
    assert chips.clearest(-2.0, 6.0, 0.8, day, day)[1].shape == (4, 4, 3)


def test_a_network_failure_on_one_place_skips_it_and_the_run_carries_on(monkeypatch, tmp_path):
    import datetime as dt
    import json

    from tracker import run

    rec = {"active": True, "ha": 10.0, "lon": -2.0, "lat": 6.0, "first_seen": "2026-05-01", "last_seen": "2026-09-01"}
    (tmp_path / "places").mkdir()
    (tmp_path / "places" / "index.json").write_text(json.dumps({"a": {**rec, "id": "a", "ha": 20.0}, "b": {**rec, "id": "b"}}))
    calls = []

    def clearest(lon, lat, half_km, start, end, **harder):
        calls.append(1)
        if len(calls) == 1:
            raise ConnectionError("Failed to resolve 'earth-search.aws.element84.com'")

    monkeypatch.setattr(run, "OUT", str(tmp_path))
    monkeypatch.setattr(run.chips, "clearest", clearest)
    run.make_chips(dt.date(2026, 10, 25), limit=10)
    index = json.loads((tmp_path / "places" / "index.json").read_text())
    assert "chips" not in index["a"]  # untouched, so it is tried again next run
    assert index["b"]["chips"] == {"missing": True, "checked": "2026-10-25", "looked_harder": "2026-10-25"}


def test_encode_makes_one_720_webp():
    # Two files per place (before and after) keeps the pictures under Cloudflare Pages' 20,000-file limit
    out = chips.encode(np.full((40, 40, 3), 90, dtype=np.uint8))
    assert sorted(out) == ["720.webp"]
    assert all(blob[8:12] == b"WEBP" for blob in out.values())


def test_the_same_scene_from_both_collections_is_tried_once_least_cloudy_first():
    import datetime as dt
    from types import SimpleNamespace

    from tracker import chips

    def item(day, tile, cloud):
        return SimpleNamespace(datetime=dt.datetime(2026, 1, day, 10, 30), properties={"grid:code": tile, "eo:cloud_cover": cloud})
    c1 = [item(5, "MGRS-30NXM", 20), item(9, "MGRS-30NXM", 2)]
    old = [item(5, "MGRS-30NXM", 21), item(7, "MGRS-30NXM", 9)]
    got = chips.unique_scenes([c1, old])
    assert [(i.datetime.day, i.properties["eo:cloud_cover"]) for i in got] == [(9, 2), (7, 9), (5, 20)]


def test_copies_of_one_scene_a_moment_apart_across_a_minute_still_count_once():
    import datetime as dt
    from types import SimpleNamespace

    from tracker import chips
    c1 = SimpleNamespace(datetime=dt.datetime(2026, 1, 5, 10, 39, 59), properties={"grid:code": "MGRS-30NXM", "eo:cloud_cover": 5})
    old = SimpleNamespace(datetime=dt.datetime(2026, 1, 5, 10, 40, 1), properties={"grid:code": "MGRS-30NXM", "eo:cloud_cover": 5})
    assert chips.unique_scenes([[c1], [old]]) == [c1]


def test_the_search_asks_for_scenes_between_two_amounts_of_cloud(monkeypatch):
    from types import SimpleNamespace

    asked = []

    def search(**kw):
        asked.append((kw["query"], kw["max_items"]))
        return SimpleNamespace(items=list)

    monkeypatch.setattr(chips, "_catalogue", lambda: SimpleNamespace(search=search))
    chips.clearest(-2.0, 6.0, 0.8, "2026-01-01", "2026-02-01")
    chips.clearest(-2.0, 6.0, 0.8, "2026-01-01", "2026-02-01", max_items=100, cloud=(30, 80))
    assert asked[0] == ({"eo:cloud_cover": {"gte": 0, "lt": 30}}, 40)
    assert asked[-1] == ({"eo:cloud_cover": {"gte": 30, "lt": 80}}, 100)


class HarderRun:
    """make_chips on made-up places. `clear` is what each search finds, as (place, half, "normal" or "harder")."""

    def __init__(self, monkeypatch, tmp_path, places, clear=()):
        import json

        from tracker import run
        self.run, self.path, self.calls, self.clock = run, tmp_path / "places" / "index.json", [], 0.0
        base = {"active": True, "lat": 6.0, "first_seen": "2026-05-01", "last_seen": "2026-09-01"}
        index = {k: {**base, "id": k, "lon": -float(n), **rec} for n, (k, rec) in enumerate(places.items(), 1)}
        names = {rec["lon"]: k for k, rec in index.items()}
        self.path.parent.mkdir()
        self.path.write_text(json.dumps(index))

        def clearest(lon, lat, half_km, start, end, **kw):
            key = (names[lon], "before" if str(end) < "2026-05-01" else "after", "harder" if kw else "normal")
            self.calls.append(key)
            self.clock += 60 if kw else 1
            return (end, np.full((8, 8, 3), 90, dtype=np.uint8)) if key in clear else None

        monkeypatch.setattr(run, "OUT", str(tmp_path))
        monkeypatch.setattr(run.chips, "clearest", clearest)
        monkeypatch.setattr(run.time, "monotonic", lambda: self.clock)

    def on(self, day):
        import datetime as dt
        import json
        self.calls.clear()
        self.run.make_chips(dt.date.fromisoformat(day), limit=100)
        return {k: rec["chips"] for k, rec in json.loads(self.path.read_text()).items()}

    def harder(self):
        return [c[:2] for c in self.calls if c[2] == "harder"]


def test_cloudier_scenes_are_searched_last_and_only_for_the_missing_half(monkeypatch, tmp_path):
    r = HarderRun(monkeypatch, tmp_path, {"a": {"ha": 9.0}, "b": {"ha": 5.0}}, clear={
        ("a", "after", "normal"), ("a", "before", "harder"), ("b", "before", "normal"), ("b", "after", "normal")})
    got = r.on("2026-10-05")
    assert r.calls == [("a", "before", "normal"), ("a", "after", "normal"), ("b", "before", "normal"), ("b", "after", "normal"),
                       ("a", "before", "harder")]
    assert got["a"]["ha"] == 9.0 and set(got["a"]) == {"before", "after", "ha"}
    assert (tmp_path / got["a"]["before"]["files"]["720.webp"]).exists()


def test_a_place_with_no_before_picture_at_all_is_not_searched_for_the_other_half(monkeypatch, tmp_path):
    r = HarderRun(monkeypatch, tmp_path, {"a": {"ha": 9.0}})
    r.on("2026-10-05")
    assert r.harder() == [("a", "before")]


def test_a_place_waits_four_weeks_between_searches_in_cloudier_scenes(monkeypatch, tmp_path):
    r = HarderRun(monkeypatch, tmp_path, {"a": {"ha": 9.0}})
    assert r.on("2026-10-05")["a"] == {"missing": True, "checked": "2026-10-05", "looked_harder": "2026-10-05"}
    assert r.on("2026-10-26")["a"] == {"missing": True, "checked": "2026-10-26", "looked_harder": "2026-10-05"}
    assert r.harder() == []
    assert r.on("2026-11-02")["a"]["looked_harder"] == "2026-11-02"


def test_the_search_in_cloudier_scenes_stops_after_half_an_hour_and_starts_with_places_never_tried(monkeypatch, tmp_path):
    missing = {"missing": True, "checked": "2026-09-01"}
    places = {"tried": {"ha": 900.0, "chips": {**missing, "looked_harder": "2026-08-01"}},
              **{f"p{n:02d}": {"ha": 100.0 - n, "chips": missing} for n in range(40)}}
    r = HarderRun(monkeypatch, tmp_path, places)
    got = r.on("2026-10-05")
    assert [c[0] for c in r.harder()] == [f"p{n:02d}" for n in range(30)]  # a minute each
    assert got["p30"] == got["p39"] == {"missing": True, "checked": "2026-10-05"}
    assert got["tried"]["looked_harder"] == "2026-08-01"


def test_a_dropped_connection_in_the_cloudier_search_leaves_the_place_for_next_run(monkeypatch, tmp_path):
    r = HarderRun(monkeypatch, tmp_path, {"a": {"ha": 9.0}})
    found = r.run.chips.clearest

    def drops(*a, **kw):
        if kw:
            raise ConnectionError("dropped")
        return found(*a)

    monkeypatch.setattr(r.run.chips, "clearest", drops)
    assert r.on("2026-10-05")["a"] == {"missing": True, "checked": "2026-10-05"}


def test_a_cloud_over_the_place_itself_is_refused_only_when_a_clear_middle_is_asked_for(monkeypatch):
    # 100 x 100: a grey cloud of 20 x 25 is 5% of the picture, but 20% of its middle half
    def picture(row, col):
        rgb = np.full((3, 100, 100), 60, dtype=np.uint8)
        rgb[:, row:row + 20, col:col + 25] = 200
        return lambda href, bbox: np.full((1, 100, 100), 4, dtype=np.uint8) if href.endswith("scl") else rgb

    monkeypatch.setattr(chips, "_read", picture(40, 40))
    assert chips.scene(_item("cloud on the place"), []) is not None
    assert chips.scene(_item("cloud on the place"), [], clear_middle=True) is None
    monkeypatch.setattr(chips, "_read", picture(0, 0))
    assert chips.scene(_item("cloud in a corner"), [], clear_middle=True) is not None


def test_the_search_in_cloudier_scenes_asks_for_a_clear_middle(monkeypatch, tmp_path):
    from tracker import run

    asked = []
    monkeypatch.setattr(chips, "search", lambda *a: [_item("one")])
    monkeypatch.setattr(chips, "scene", lambda item, bbox, clear_middle=False: asked.append(clear_middle))
    rec = {"id": "a", "lon": -2.0, "lat": 6.0, "first_seen": "2026-05-01", "last_seen": "2026-09-01", "chips": {"missing": True}}
    run.find_picture(rec, "before", run.dt.date(2026, 12, 29))
    run.look_harder([(rec, {"before": None, "after": None})], run.dt.date(2026, 12, 29), lambda: None)
    assert asked == [False, True]


def test_files_that_fail_one_after_another_are_the_connection_not_the_weather(monkeypatch):
    import datetime as dt

    clear = np.full((8, 8, 3), 60, dtype=np.uint8)

    def look(*days):
        """What clearest gives when each day is "broken", "cloudy" or "clear"."""
        items = [SimpleNamespace(datetime=dt.datetime(2026, 12, 1), day=day) for day in days]

        def scene(item, bbox, clear_middle=False):
            if item.day == "broken":
                raise RasterioIOError("timed out")
            return clear if item.day == "clear" else None
        monkeypatch.setattr(chips, "search", lambda *a: items)
        monkeypatch.setattr(chips, "scene", scene)
        return chips.clearest(-2.0, 6.0, 0.8, dt.date(2026, 11, 1), dt.date(2026, 12, 1))

    few, many = ["broken"] * chips.MAX_BROKEN, ["broken"] * (chips.MAX_BROKEN + 1)
    assert look(*few, "clear")[1] is clear  # a few broken files are passed over
    assert look(*few, "cloudy") is None
    assert look(*["broken", "cloudy"] * 6, "clear")[1] is clear  # and so are more, when others between them can be read
    with pytest.raises(OSError):  # which leaves the place for the next run
        look(*many, "clear")
    with pytest.raises(OSError):  # the connection went after some cloudy days, so the rest are not known to be cloudy
        look(*["cloudy"] * 7, *["broken"] * 3)
    assert look("broken") is None  # one damaged file is no lost connection, so find_newer goes on to its wider search
    monkeypatch.setattr(chips, "PLACE_BUDGET_S", -1)
    assert look("clear") is None  # out of time, with nothing broken


def test_time_running_out_on_a_file_that_would_not_load_is_not_a_cloudy_place(monkeypatch):
    clock = iter([0, 200])  # the first file stalls until the time is up

    def stalls(item):
        raise RasterioIOError("timed out")
    monkeypatch.setattr(chips.time, "monotonic", lambda: next(clock))
    with pytest.raises(OSError):
        chips.first_good(["a", "b"], stalls, deadline=180)


def test_a_run_cut_short_keeps_its_pictures_even_when_the_twentieth_place_had_none(monkeypatch, tmp_path):
    places = {f"p{n:02d}": {"ha": 100.0 - n} for n in range(25)}
    r = HarderRun(monkeypatch, tmp_path, places, clear={
        (k, half, "normal") for k in places if k != "p19" for half in ("before", "after")})
    found = r.run.chips.clearest

    def killed(lon, *a, **kw):
        if lon == -23.0:
            raise KeyboardInterrupt
        return found(lon, *a, **kw)
    monkeypatch.setattr(r.run.chips, "clearest", killed)
    import datetime as dt
    import json
    with pytest.raises(KeyboardInterrupt):
        r.run.make_chips(dt.date(2026, 10, 5), limit=100)
    saved = json.loads(r.path.read_text())
    assert "after" in saved["p18"]["chips"] and saved["p19"]["chips"]["missing"]
