import datetime as dt
import json

import geopandas as gpd
import numpy as np
import pytest
from pyproj import Transformer
from shapely.geometry import box

from tracker import licences, spread

FOREST, SOIL, SAND, CLOUD = (30, 50, 32), (210, 150, 90), (200, 195, 185), (240, 240, 240)


def land(soil=0.0, white=0.0, white_rgb=SAND, haze=0):
    """A 100 x 100 forest with a share of it dug up and a share of it white."""
    rgb = np.zeros((100, 100, 3), np.uint8)
    rgb[:] = FOREST
    rgb[:round(soil * 100)] = SOIL
    if white:
        rgb[-round(white * 100):] = white_rgb
    return np.clip(rgb.astype(int) + haze, 0, 255).astype(np.uint8)


def test_the_four_seasons_are_the_first_the_latest_and_two_evenly_between():
    ends = [[int(end[:4]) for _, end in spans] for spans in spread.seasons(dt.date(2026, 12, 27))]
    assert ends == [[2017, 2018], [2020, 2021], [2023, 2024], [2026, 2025]]
    assert spread.seasons(dt.date(2027, 4, 20))[3][0] == ("2026-11-01", "2027-03-31")
    assert spread.seasons(dt.date(2027, 3, 1))[3][0] == ("2025-11-01", "2026-03-31")  # this one is not over yet


def test_forest_that_became_a_mine_step_by_step_passes():
    assert spread.verdict([land(0.02), land(0.05), land(0.12), land(0.3)]) is None


@pytest.mark.parametrize(("four", "why"), [
    ([land(0.1), land(0.1), land(0.2), land(0.3)], "already"),
    ([land(), land(), land(0.05), land(0.1)], "only"),
    ([land(), land(0.2), land(0.1), land(0.3)], "went down"),
    ([land(), land(0.05), land(0.1), land(0.3, haze=60)], "hazy"),
])
def test_what_turns_a_square_down(four, why):
    assert why in spread.verdict(four)


def test_white_that_stays_is_mine_sand_and_white_that_goes_is_cloud():
    assert spread.verdict([land(), land(0.05), land(0.1, white=0.02), land(0.3, white=0.03)]) is None
    assert "cloud" in spread.verdict([land(white=0.03, white_rgb=CLOUD), land(0.05), land(0.1), land(0.3)])


def test_a_picture_with_a_gap_or_a_lost_colour_is_no_use():
    gap = land()
    gap[:5] = 0
    lost = land()
    lost[..., 2] = 0
    assert spread.score(gap) is None and spread.score(lost) is None


def test_the_same_ground_looks_the_same_in_a_hazy_and_a_clear_picture():
    a, b, *_ = spread.even([land(0.2), land(0.2, haze=25), land(0.2), land(0.2)])
    assert np.abs(a.astype(int) - b).max() <= 1
    assert abs(int(a[50, 50, 1]) - 56) <= 25  # forest stays dark green, not brightened with the soil


SQUARE = {"id": "a", "district": "Aowin", "lon": -2.0, "lat": 6.0}


def test_a_square_that_fails_now_never_fetches_the_pictures_between(monkeypatch):
    asked = []

    def picture(square, spans):
        asked.append(spans)
        return "2026-01-01", land(0.05)

    monkeypatch.setattr(spread, "picture", picture)
    assert spread.four_of(SQUARE, ["first", "a", "b", "latest"]) == (None, "only 5% bright now")
    assert asked == ["latest"]


def test_at_most_two_places_a_district_and_twelve_in_all():
    tried = [({"id": i, "district": "Aowin"}, ["x"]) for i in range(5)] + [({"id": 9, "district": "Kade"}, None)]
    assert [s["id"] for s, _ in spread.choose(tried)] == [0, 1]
    assert len(spread.choose([({"district": str(i)}, ["x"]) for i in range(20)])) == 12


# One tile, 40 km across, all seen, nothing bare
X, Y = 600000, 700000
GRID = {"seen": np.ones((500, 500), bool), "bare": np.zeros((500, 500), bool), "grid": np.array([32630, X, Y - 40000, X + 40000, Y])}
LL = Transformer.from_crs(32630, 4326, always_xy=True)


def patch(x, y, ha=20.0, likely=True, district="Aowin"):
    lon, lat = LL.transform(X + x, Y - y)
    return {"active": True, "lon": lon, "lat": lat, "ha": ha, "likely_galamsey": likely, "district": district}


def register(*rows):
    shapes = [box(X + x, Y - y - 500, X + x + 500, Y - y) for _, x, y in rows] or [box(0, 0, 1, 1)]
    return gpd.GeoDataFrame({"cls": [c for c, *_ in rows] or [licences.NONE]}, geometry=shapes, crs=32630).to_crs(4326)


def test_the_shortlist_takes_the_most_likely_galamsey_land_and_keeps_squares_apart():
    index = {"a": patch(10000, 10000), "b": patch(12000, 10000, 5), "c": patch(30000, 30000, 40), "d": patch(20000, 5000, 9)}
    got = spread.shortlist(index, register(), {"T": GRID})
    # c is one square, a and b another, not a dozen overlapping ones. d has too little land
    assert [s["likely_ha"] for s in got] == [40, 25]
    assert spread._metres(got[0], got[1]) > spread.APART_M


@pytest.mark.parametrize("spoil", ["lease", "other land", "bare", "unseen", "no district"])
def test_what_keeps_a_square_off_the_shortlist(spoil):
    index, reg, grid = {"a": patch(10000, 10000)}, register(), dict(GRID)
    if spoil == "lease":
        reg = register((licences.SMALL_SCALE, 9800, 9800))
    elif spoil == "other land":
        index["b"] = patch(10000, 10000, 10, likely=False)
    elif spoil == "bare":
        grid["bare"] = np.ones((500, 500), bool)
    elif spoil == "unseen":
        grid["seen"] = np.zeros((500, 500), bool)
    else:
        index["a"]["district"] = None
    assert spread.shortlist(index, reg, {"T": grid}) == []


def test_a_licence_to_explore_does_not_keep_a_square_off():
    assert spread.shortlist({"a": patch(10000, 10000)}, register((licences.PROSPECTING, 9800, 9800)), {"T": GRID})


@pytest.fixture
def folder(monkeypatch, tmp_path):
    monkeypatch.setattr(spread, "DIR", str(tmp_path))
    return tmp_path


def shots(*days):
    return [(d, land(0.1 * i)) for i, d in enumerate(days)]


def test_a_new_set_keeps_the_last_sets_pictures_for_the_site_still_live_and_drops_older_ones(folder):
    for year in (2026, 2027, 2028):
        spread.save([(SQUARE, shots("2018-01-02", "2020-01-02", "2023-01-02", f"{year}-01-02"))], dt.date(year, 4, 20))
    names = {f.name for f in folder.glob("*.webp")}
    assert "a-2028-01-02.webp" in names and "a-2027-01-02-s.webp" in names
    assert not any("2026" in n for n in names)
    place = json.loads((folder / "places.json").read_text())["places"][0]
    assert [s["date"][:4] for s in place["pictures"]] == ["2018", "2020", "2023", "2028"]
    assert all((folder / s[k]).exists() for s in place["pictures"] for k in ("file", "small"))


def test_a_lease_granted_since_marks_the_square_and_a_licence_to_explore_does_not(folder):
    lon, lat = LL.transform(X + 10000, Y - 10000)
    spread.save([({**SQUARE, "lon": lon, "lat": lat}, shots("a", "b", "c", "d"))], dt.date(2026, 4, 20))
    assert spread.licensed(register((licences.LARGE_SCALE, 12000, 10000))) == ["a"]
    assert spread.licensed(register((licences.PROSPECTING, 12000, 10000))) == []
    assert spread.licensed(register((licences.LARGE_SCALE, 14000, 10000))) == []


def test_too_few_places_keep_the_last_set(folder, monkeypatch, tmp_path):
    (tmp_path / "places").mkdir()
    (tmp_path / "places" / "index.json").write_text("{}")
    monkeypatch.setattr(spread, "OUT", str(tmp_path))
    monkeypatch.setattr(spread, "bare_then", lambda t: GRID)
    monkeypatch.setattr(spread, "shortlist", lambda *a: [SQUARE])
    monkeypatch.setattr(spread, "four_of", lambda *a: (shots("2018", "2020", "2023", "2026"), None))
    assert spread.build(dt.date(2026, 4, 20), ["T"], register()) == 0
    assert not (folder / "places.json").exists()


def test_no_answer_about_leases_when_the_set_was_not_restored(folder):
    assert spread.licensed(register((licences.LARGE_SCALE, 12000, 10000))) is None


class Scene:
    """A search result whose files are named after its day."""
    def __init__(self, day):
        self.id, self.datetime = day, dt.datetime.fromisoformat(day)
        self.assets = {a: type("Asset", (), {"href": f"https://{day}/{a}"}) for a in ("scl", "visual")}


@pytest.fixture
def season(monkeypatch, tmp_path):
    """season(pictures by day, broken files) stands in for the archive."""
    def fill(pictures, broken=()):
        def read(href, bbox):
            day, asset = href.removeprefix("https://").split("/")
            if href.removeprefix("https://") in broken:
                raise spread.RasterioIOError("broken")
            return np.full((1, 100, 100), 4, np.uint8) if asset == "scl" else np.moveaxis(pictures[day], -1, 0)

        monkeypatch.setattr(spread, "CACHE", str(tmp_path))
        monkeypatch.setattr(spread, "WAITS", (None,))
        monkeypatch.setattr(spread.chips, "_read", read)
        monkeypatch.setattr(spread.chips, "search", lambda bbox, start, end, most: [Scene(d) for d in pictures if start <= d <= end])
    return fill


def test_a_broken_file_only_loses_its_own_date(season):
    season({"2026-01-05": land(0.3), "2026-01-15": land(0.3), "2026-01-25": land(0.3, haze=5)}, {"2026-01-05/scl", "2026-01-15/visual"})
    assert spread.picture(SQUARE, [spread.dry(2026), spread.dry(2025)])[0] == "2026-01-25"


def test_many_broken_files_are_a_lost_connection_and_are_not_passed_over(season):
    days = [f"2026-01-{d:02}" for d in (1, 6, 11, 16)]
    season(dict.fromkeys(days, land(0.3)), {f"{d}/scl" for d in days[:3]})
    with pytest.raises(spread.RasterioIOError):
        spread.picture(SQUARE, [spread.dry(2026), spread.dry(2025)])


def test_the_latest_picture_is_this_seasons_if_usable_and_the_others_may_take_the_clearer_season(season):
    now, then = [spread.dry(2026), spread.dry(2025)], [spread.dry(2017), spread.dry(2018)]
    fair, clear, bad = land(0.3, haze=18), land(0.3), land(0.3, haze=40)
    assert spread.GOOD < spread.score(fair) <= spread.MAX_HAZE < spread.score(bad)
    season({"2026-01-25": fair, "2025-01-05": clear, "2017-01-27": fair, "2018-01-02": clear})
    assert spread.picture({**SQUARE, "id": "fair"}, now)[0] == "2026-01-25"
    assert spread.picture({**SQUARE, "id": "fair"}, then)[0] == "2018-01-02"
    for name, no_good in {"bad": bad, "cloudy": land(0.3, white=0.02, white_rgb=CLOUD, haze=10)}.items():
        season({"2026-01-25": no_good, "2025-01-05": clear})
        assert spread.picture({**SQUARE, "id": name}, now)[0] == "2025-01-05"


def test_a_clear_day_with_some_cloud_is_not_the_latest_picture(season):
    season({"2026-01-25": land(0.3, white=0.01, white_rgb=CLOUD), "2026-01-15": land(0.3, haze=15), "2025-01-05": land(0.3)})
    assert spread.picture(SQUARE, [spread.dry(2026), spread.dry(2025)])[0] == "2026-01-25"  # 1% is allowed
    season({"2026-01-25": land(0.3, white=0.02, white_rgb=CLOUD), "2026-01-15": land(0.3, haze=15), "2025-01-05": land(0.3)})
    assert spread.score(land(0.3, white=0.02, white_rgb=CLOUD)) > spread.GOOD - 20
    assert spread.picture({**SQUARE, "id": "b"}, [spread.dry(2026), spread.dry(2025)])[0] == "2026-01-15"


def test_two_sets_in_a_week_keep_the_pictures_of_the_one_still_live(folder):
    def make(day, now):
        spread.save([(SQUARE, shots("2018-01-02", "2020-01-02", "2023-01-02", now))], dt.date.fromisoformat(day))
        return {f.name for f in folder.glob("*.webp")}

    make("2026-04-20", "2026-01-01")
    make("2027-04-20", "2027-01-01")
    assert "a-2026-01-01.webp" in make("2027-04-22", "2027-02-02")
    assert "a-2026-01-01.webp" not in make("2027-06-01", "2027-03-03")


def test_a_run_that_could_not_read_many_squares_fails_and_keeps_the_last_set(folder, monkeypatch, tmp_path):
    def drop(*a):
        raise spread.RasterioIOError("connection")

    (tmp_path / "places").mkdir()
    (tmp_path / "places" / "index.json").write_text("{}")
    monkeypatch.setattr(spread, "OUT", str(tmp_path))
    monkeypatch.setattr(spread, "bare_then", lambda t: GRID)
    monkeypatch.setattr(spread, "shortlist", lambda *a: [{**SQUARE, "id": str(i)} for i in range(spread.MAX_SKIPPED + 1)])
    monkeypatch.setattr(spread, "four_of", drop)
    with pytest.raises(RuntimeError, match="could not be read"):
        spread.build(dt.date(2026, 4, 20), ["T"], register())
