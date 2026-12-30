import datetime as dt
import itertools
import os
from types import SimpleNamespace

import geopandas as gpd
import numpy as np
import pandas as pd
from shapely.geometry import LineString, Point

from tracker import rivers

CRS = "EPSG:32630"
# A river flowing due south for 20 km: downstream is -y, so its right bank is west (screen left on the page)
SOUTH = LineString([(600000, 620000), (600000, 600000)])


def test_a_point_west_of_a_south_flowing_river_is_on_its_right_bank_shown_on_the_left():
    assert rivers.offset(SOUTH, Point(599700, 610000)) == 300
    assert rivers.offset(SOUTH, Point(600400, 610000)) == -400


def test_a_band_row_runs_from_the_right_bank_to_the_left_across_two_kilometres():
    pts = rivers.band_points(SOUTH, 5000)
    assert len(pts) == 2 * rivers.HALF_M // rivers.STEP_M
    assert pts[0][0] < 600000 - 990 and pts[-1][0] > 600000 + 990   # west first
    assert np.allclose(pts[:, 1], 615000)


def test_the_guide_of_a_straight_river_is_the_river_and_the_picture_is_as_long():
    g = rivers.guide(SOUTH)
    assert abs(g.length - SOUTH.length) < 30
    assert rivers.km_left(SOUTH, g)[0] == 20.0
    assert rivers.km_left(SOUTH, g)[-1] == 0.0


def test_a_winding_river_is_longer_than_its_picture_and_km_left_counts_river_km():
    x = 600000 + 300 * np.sin(np.linspace(0, 40 * np.pi, 4000))
    wiggly = LineString(np.c_[x, np.linspace(620000, 600000, 4000)])
    g = rivers.guide(wiggly)
    left = rivers.km_left(wiggly, g)
    assert g.length < 0.8 * wiggly.length
    assert abs(left[0] - wiggly.length / 1000) < 0.1
    assert all(a >= b for a, b in itertools.pairwise(left))   # always fewer km to go further down


def test_a_sharp_kink_counts_as_one_jump_and_a_straight_line_none():
    kink = LineString([(0, 0), (0, 1000), (1000, 1000)])
    assert rivers.jumps(kink) == 1
    assert rivers.jumps(SOUTH) == 0


def test_bright_colourless_pixels_are_cloud_and_green_forest_is_not():
    rgb = np.zeros((40, 40, 3), np.uint8)
    rgb[:] = (40, 80, 40)
    rgb[20, 20] = (230, 230, 225)
    m = rivers.cloud_mask(rgb)
    assert m[20, 20] and m[20, 24]          # widened around the cloud
    assert not m[0, 0]


def test_the_newest_clear_day_is_used_and_the_previous_piece_keeps_its_day_if_nearly_as_new():
    days = [("2026-03-01", 0.99), ("2026-02-10", 0.98), ("2025-12-01", 0.995)]
    assert rivers.pick_day(days, prev=None) == "2026-03-01"
    assert rivers.pick_day(days, prev="2026-02-10") == "2026-02-10"   # same pass as the piece above: no seam
    assert rivers.pick_day(days, prev="2025-12-01") == "2026-03-01"   # three months older: newer wins


def test_with_no_clear_day_the_clearest_is_used_and_with_none_at_all_nothing():
    assert rivers.pick_day([("2026-03-01", 0.6), ("2026-01-01", 0.9)], prev=None) == "2026-01-01"
    assert rivers.pick_day([], prev=None) is None


def test_town_names_glued_together_in_osm_get_their_space_back():
    assert rivers.town_name("BimponAgya") == "Bimpon Agya"
    assert rivers.town_name("Dunkwa-on-Offin") == "Dunkwa-on-Offin"
    assert rivers.town_name("Twifo Praso") == "Twifo Praso"


def test_villages_are_marked_within_1_5_km_and_towns_within_5_km():
    s = gpd.GeoDataFrame({"name": ["Near", "Far", "Big", "Nameless"], "place": ["village", "village", "town", "village"]},
                         geometry=[Point(599000, 610000), Point(597000, 610000), Point(604000, 615000), Point(600100, 611000)],
                         crs=CRS)
    s.loc[3, "name"] = None
    got = rivers.towns(s, SOUTH)
    assert [t["name"] for t in got] == ["Big", "Near"]                 # in order down the river
    lon, lat = rivers.TO_LL.transform(599000, 610000)
    assert got[1] == {"name": "Near", "place": "village", "km": 10.0, "off_m": 1000, "water_m": 1000,
                      "lon": round(lon, 5), "lat": round(lat, 5)}


def test_a_village_is_kept_by_its_distance_from_the_water_not_from_the_middle_of_the_picture():
    s = gpd.GeoDataFrame({"name": ["Bend"], "place": ["village"]}, geometry=[Point(598000, 610000)], crs=CRS)
    water = LineString([(599000, 620000), (599000, 600000)])   # the river swings 1 km west of the picture's middle
    got = rivers.towns(s, SOUTH, water)
    assert got[0]["water_m"] == 1000 and got[0]["off_m"] == 2000


def test_a_place_within_1_km_of_a_river_gets_its_km_and_bank_and_the_nearest_river_first():
    east = LineString([(601500, 620000), (601500, 600000)])
    lines = {"west": (SOUTH, rivers.guide(SOUTH)), "east": (east, rivers.guide(east))}
    places = gpd.GeoSeries([Point(600800, 605000).buffer(50), Point(620000, 605000).buffer(50)], crs=CRS)
    got = rivers.river_places(places, lines)
    assert [r["slug"] for r in got[0]] == ["east", "west"]
    assert got[0][1]["off_m"] == -800 and abs(got[0][1]["km"] - 15) < 0.05 and got[0][1]["river_m"] == 750
    assert got[0][1]["in_picture"]
    assert got[1] == []


def test_the_zone_ends_where_the_river_leaves_it_for_good():
    assert rivers.zone_end_km([True, True, False, True, False, False]) == 2.0
    assert rivers.zone_end_km([True, True]) is None
    assert rivers.zone_end_km([False, False]) is None
    assert rivers.zone_end_km([True] * 5 + [False]) is None   # only its last step: the Bia, cut at the border


def test_the_main_stem_follows_the_named_branch_even_when_another_drains_more():
    r = pd.DataFrame({"NEXT_DOWN": [0, 1, 1, 2, 3], "UPLAND_SKM": [900, 800, 850, 500, 20]}, index=[1, 2, 3, 4, 5])
    # 1 is the mouth; 2 (named) and 3 (bigger, unnamed) join at it; the walk goes up 2, then 4, and stops above 30 km2
    assert rivers.main_stem(r, 1, named={2, 4}) == [1, 2, 4]
    assert rivers.main_stem(r, 1, named=set()) == [1, 3]


def test_tiles_cut_the_picture_into_5_km_pieces_with_a_shorter_last_one():
    assert rivers.tile_rows(1230) == [(0, 500), (500, 1000), (1000, 1230)]


def test_a_place_near_the_water_but_past_the_picture_edge_is_marked_outside_it():
    water = LineString([(599000, 620000), (599000, 600000)])   # the river 1 km west of the picture's middle
    got = rivers.river_places(gpd.GeoSeries([Point(598200, 610000).buffer(50)], crs=CRS), {"r": (water, SOUTH)})
    assert got[0][0]["river_m"] == 750 and got[0][0]["in_picture"] is False


def _course_file(path, coords):
    import json
    with open(path, "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {"streams_km": 0},
                   "geometry": {"type": "LineString", "coordinates": coords}}]}, f)


def test_weekly_places_use_the_course_saved_with_the_published_pictures_not_a_newer_one(tmp_path, monkeypatch):
    import json
    courses, out = tmp_path / "courses", tmp_path / "out"
    (out / "rivers" / "pra" / "202601200417").mkdir(parents=True)
    courses.mkdir()
    _course_file(courses / "pra.geojson", [[-1.0, 6.0], [-1.0, 5.8]])   # remade since the pictures
    _course_file(out / "rivers" / "pra" / "202601200417" / "course.json", [[-1.2, 6.0], [-1.2, 5.8]])
    (out / "rivers" / "pra.json").write_text(json.dumps({"version": "202601200417"}))
    monkeypatch.setattr(rivers, "COURSES", str(courses))
    monkeypatch.setattr(rivers, "OUT", str(out))
    course, _ = rivers.lines()["pra"]
    lon, _ = rivers.TO_LL.transform(*course.coords[0])
    assert abs(lon - -1.2) < 1e-6


def test_river_fields_are_redone_from_saved_outlines_by_id():
    shapes = gpd.GeoDataFrame({"id": ["a", "b"]}, geometry=[Point(599700, 610000).buffer(50),
                              Point(560000, 610000).buffer(50)], crs=CRS)
    got = rivers.places_by_id(shapes, {"south": (SOUTH, SOUTH)})
    assert got["a"][0]["slug"] == "south" and abs(got["a"][0]["km"] - 10.0) < 0.1
    assert got["b"] == []


def test_a_course_is_cut_at_its_start_and_its_end_and_loses_the_rivers_that_join_outside_the_cut():
    def ll(y):
        return list(rivers.TO_LL.transform(600300, y))
    joins = [{"name": "Above", "at": ll(619000)}, {"name": "On it", "at": ll(610000)}, {"name": "Below", "at": ll(601000)}]
    got, kept = rivers.trim(SOUTH, 2000, ll(603000), joins)
    assert round(got.length) == 15000
    assert [j["name"] for j in kept] == ["On it"]
    whole, every = rivers.trim(SOUTH, 0, None, joins)
    assert whole.length == SOUTH.length and len(every) == 3


def test_the_last_stretch_can_follow_the_mapped_river_itself_down_the_right_arm():
    # by its lagoon the Tano splits in two, and the course went down the arm without its name, across two wide loops
    def ll(x, y):
        return list(rivers.TO_LL.transform(x, y))
    course = LineString([(600000, 620000), (600000, 610000), (605000, 600000)])
    mapped = LineString([(599000, 615000), (600010, 610000), (599500, 605000), (600000, 600000), (600000, 595000)])
    for way in (mapped, mapped.reverse()):   # drawn from either end
        got = rivers.follow(course, way, ll(600000, 610000), ll(600000, 600000))
        assert got.coords[0] == (600000, 620000)
        assert Point(got.coords[-1]).distance(Point(600000, 600000)) < 5
        assert got.distance(Point(599500, 605000)) < 5             # the mapped bend, not the straight cut
        assert got.distance(Point(605000, 600000)) > 4000          # and nothing of the other arm
        assert abs(got.length - 10000 - 2 * (500**2 + 5000**2) ** 0.5) < 30


def test_counting_starts_where_the_river_first_enters_the_land_we_count():
    assert rivers.zone_start_km([False, False, True, False, True]) == 1.0
    assert rivers.zone_start_km([True, False]) is None
    assert rivers.zone_start_km([False, False]) is None


def test_the_border_line_starts_where_the_river_is_the_border_most_of_the_way_to_its_end():
    # two maps of one river drift apart here and there, and a river may end a few km inside Ghana
    assert rivers.border_from_km([False] * 10 + [True] * 9 + [False] + [True] * 10 + [False] * 4) == 5.0
    # touching the border once, far above, does not start it
    assert rivers.border_from_km([True] + [False] * 5 + [True] * 40) == 3.0
    # a mouth touches the coast, which is Ghana's edge too: too short to be a border
    assert rivers.border_from_km([False] * 10 + [True] * 3) is None
    assert rivers.border_from_km([True] * 10 + [False] * 10) is None   # it leaves the border for good
    assert rivers.border_from_km([]) is None


def test_a_joining_river_keeps_only_its_name():
    # the page writes "The Disue joins here", and OpenStreetMap writes it both ways
    assert rivers.river_name("River Disue") == "Disue"
    assert rivers.river_name("Anum River") == "Anum"
    assert rivers.river_name("Riverside") == "Riverside"
    assert rivers.river_name(None) is None


def test_a_river_counted_only_where_it_joins_gets_no_pictures():
    # "The Disue joins here", with its patches counted every week, but no walk of its own
    assert {"tano", "bia", "anum", "oda"} <= set(rivers.walks())
    assert "disue" in rivers.config() and "disue" not in rivers.walks()
    for slug, r in rivers.config().items():
        assert os.path.exists(os.path.join(rivers.COURSES, f"{slug}.geojson")), slug
        assert r.get("joins_to") is None or r["joins_to"] in rivers.walks(), slug


def test_the_walk_goes_up_the_arm_it_is_told_to_when_the_map_has_no_name_there():
    # the Mansi and the Opon meet near Bogoso. The Opon drains a little more and neither is named in OpenStreetMap
    r = pd.DataFrame({"NEXT_DOWN": [0, 1, 1, 2, 4], "UPLAND_SKM": [900, 520, 536, 500, 400]}, index=[1, 2, 3, 4, 5])
    assert rivers.down_from(r, 4) == {4, 2, 1}
    assert rivers.main_stem(r, 1, named=rivers.down_from(r, 4)) == [1, 2, 4, 5]   # and on to its source above the point


def _scenes(monkeypatch, scenes):
    """Satellite days for crop(), newest first: each is (green, usable pixels), read without the network. Returns the
    list of days read."""
    days = [dt.datetime(2026, 12, 20) - dt.timedelta(days=5 * i) for i in range(len(scenes))]
    items = [SimpleNamespace(id=str(i), datetime=d) for i, d in enumerate(days)]
    read = []

    def one(item, *_):
        read.append(item.id)
        green, ok = scenes[int(item.id)]
        rgb = np.zeros((100, 100, 3), np.uint8)
        rgb[..., 1] = green
        return rgb, ok & (np.asarray(green) > 0)

    monkeypatch.setattr(rivers.chips, "search", lambda *a, **k: items)
    monkeypatch.setattr(rivers, "_read_day", one)
    return read


def _crop():
    return rivers.crop(-2.6, 6.0, dt.date(2025, 12, 29), dt.date(2026, 12, 29), None)


def test_ground_missing_from_the_newest_days_is_looked_for_in_older_ones(monkeypatch):
    every = np.ones((100, 100), bool)
    half = np.where(np.arange(100) < 50, 80, 0) * np.ones((100, 1), int)   # the pass ends halfway across the crop
    read = _scenes(monkeypatch, [(half, every)] * 10 + [(np.full((100, 100), 90), every)] * 5)
    _, rgb = _crop()
    assert (rgb.max(axis=2) > 0).all()
    assert len(read) == 11   # and no further than needed


def test_two_passes_that_share_no_ground_still_fill_each_other(monkeypatch):
    every = np.ones((100, 100), bool)
    west = np.where(np.arange(100) < 50, 80, 0) * np.ones((100, 1), int)
    east = np.where(np.arange(100) < 50, 0, 80) * np.ones((100, 1), int)
    _scenes(monkeypatch, [(west, every), (east, every)])
    assert (_crop()[1].max(axis=2) > 0).all()


def test_a_corner_missing_from_a_clear_day_is_filled(monkeypatch):
    every = np.ones((100, 100), bool)
    corner = np.full((100, 100), 80)
    corner[:15, :15] = 0   # outside the middle, so the day still counts as clear
    _scenes(monkeypatch, [(corner, every), (np.full((100, 100), 90), every)])
    day, rgb = _crop()
    assert day == "2026-12-20"
    assert (rgb.max(axis=2) > 0).all()


def test_ground_seen_only_under_cloud_is_shown_with_its_cloud_not_black(monkeypatch):
    every = np.ones((100, 100), bool)
    west = np.where(np.arange(100) < 50, 80, 0) * np.ones((100, 1), int)
    _scenes(monkeypatch, [(west, every), (np.full((100, 100), 200), ~every)])
    assert (_crop()[1].max(axis=2) > 0).all()


def test_a_roof_that_always_looks_like_cloud_does_not_send_the_search_through_every_scene(monkeypatch):
    roof = np.ones((100, 100), bool)
    roof[48:53, 48:53] = False   # shiny metal or pale sand: never "clear", on any day
    read = _scenes(monkeypatch, [(np.full((100, 100), 80), roof)] * 30)
    _crop()
    assert len(read) == rivers.TRIES


def test_a_crop_under_cloud_all_season_is_looked_for_further_back(monkeypatch):
    every = np.ones((100, 100), bool)
    read = _scenes(monkeypatch, [(np.full((100, 100), 200), ~every)] * 12 + [(np.full((100, 100), 80), every)] * 5)
    day, _ = _crop()
    assert len(read) == 13 and day == "2026-10-21"


def test_a_clear_whole_day_is_enough(monkeypatch):
    read = _scenes(monkeypatch, [(np.full((100, 100), 80), np.ones((100, 100), bool))] * 5)
    _crop()
    assert len(read) == 1


def test_a_place_past_the_end_of_a_walk_is_not_on_its_picture():
    # 900 m beyond the last row, on the river's own line: nearest to the end, but the picture stops before it
    lines = {"r": (SOUTH, SOUTH)}
    past, on = rivers.river_places(gpd.GeoSeries([Point(600000, 599100).buffer(50), Point(600000, 600050).buffer(50)], crs=CRS), lines)
    assert past[0]["in_picture"] is False
    assert on[0]["in_picture"] is True


def test_a_village_past_the_end_of_a_walk_is_left_out():
    s = gpd.GeoDataFrame({"name": ["Past", "End"], "place": ["village", "village"]},
                         geometry=[Point(600000, 599100), Point(600200, 599900)], crs=CRS)
    assert [t["name"] for t in rivers.towns(s, SOUTH)] == ["End"]
