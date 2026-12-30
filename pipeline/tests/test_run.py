import pytest

from tracker.run import check_granules


def test_every_tile_with_a_granule_in_the_last_weeks_is_used():
    got = {"A": {"title": "a"}, "B": {"title": "b-older"}, "C": {"title": "not switched on"}}
    assert check_granules(["A", "B"], got) == {"A": {"title": "a"}, "B": {"title": "b-older"}}


def test_a_tile_with_no_granule_at_all_stops_the_run_so_its_places_are_not_dropped():
    with pytest.raises(RuntimeError, match="B"):
        check_granules(["A", "B"], {"A": {"title": "a"}})


def test_a_place_outside_ghana_leaves_the_index_the_seeds_the_redirects_and_its_pictures(monkeypatch, tmp_path):
    import json

    import geopandas as gpd
    from pyproj import Transformer
    from shapely.geometry import Point, box

    from tracker import run

    ghana = box(-3, 5, 0, 8)
    out, data = tmp_path / "out", tmp_path / "data"
    monkeypatch.setattr(run, "OUT", str(out))
    monkeypatch.setattr(run, "DATA", str(data))
    points = {"here": (-2.5, 6.0), "abroad": (-3.2, 6.0), "abroad 2": (-3.3, 6.0), "quiet": (-2.0, 6.0)}
    (out / "places").mkdir(parents=True)
    (data / "places").mkdir(parents=True)
    (out / "places" / "index.json").write_text(json.dumps(
        {k: {"id": k, "active": True, "lon": x, "lat": y, "chips": None} for k, (x, y) in points.items()}))
    (data / "places" / "aliases.json").write_text(json.dumps(
        {"abroad": "here", "old": "abroad", "older": "here", "lost": "abroad 2", "loster": "lost"}))
    for k in points:
        (out / "chips" / k).mkdir(parents=True)
        (out / "chips" / k / "before.webp").write_bytes(b"x")

    seeds = gpd.GeoSeries([Point(p) for p in points.values()], crs=4326).to_crs(run.WORK_CRS)
    previous = gpd.GeoDataFrame({"id": list(points), "first_seen": "2026-01-01"}, geometry=seeds, crs=run.WORK_CRS)
    clusters = gpd.GeoDataFrame({"id": ["here"], "ha": [2.0], "first_seen": "2026-01-01", "last_seen": "2026-05-01",
                                 "licence": "no licence", "near": "Town", "near_km": 1.0, "district": "Suaman", "tile": "T30NVM",
                                 "seed": [seeds.iloc[0]]}, geometry=[seeds.iloc[0].buffer(80)], crs=run.WORK_CRS)
    to_ll = Transformer.from_crs(run.WORK_CRS, 4326, always_xy=True).transform
    run.write_places(clusters, previous, {}, to_ll, [[]], ghana)

    index = json.loads((out / "places" / "index.json").read_text())
    assert {k: v["active"] for k, v in index.items()} == {"here": True, "quiet": False}
    assert sorted(gpd.read_file(out / "places" / "seeds.geojson").id) == ["here", "quiet"]
    assert index["here"]["in_ghana"] is True and "in_ghana" not in index["quiet"]
    # "abroad" merged into a place that counts, so links to it still lead there. Only a chain that ends abroad goes
    assert json.loads((data / "places" / "aliases.json").read_text()) == {"abroad": "here", "old": "here", "older": "here"}
    assert sorted(p.name for p in (out / "chips").iterdir()) == ["here", "quiet"]


def test_the_covered_land_is_written_in_lon_lat_with_its_tiles():
    import geopandas as gpd
    from shapely.geometry import Point, box, shape

    from tracker.run import WORK_CRS, covered
    square = gpd.GeoSeries([box(-3, 7, -2, 8)], crs=4326).to_crs(WORK_CRS).iloc[0]
    districts = gpd.GeoDataFrame({"district": ["In", "Half", "Out"]}, crs=4326, geometry=[
        box(-2.9, 7.1, -2.7, 7.3), box(-2.8, 7.1, -2.4, 7.3), box(-2.4, 7.1, -2.2, 7.3)])
    got = covered({"B": square}, {"B": {"limit": [-3.3, 7.0, -2.6, 7.45]}}, box(-4, 6, 0, 9), districts)
    [feature] = got["features"]
    land = shape(feature["geometry"])
    assert got["type"] == "FeatureCollection" and feature["properties"]["tiles"] == ["B"]
    assert land.contains(Point(-2.8, 7.3)) and not land.contains(Point(-2.4, 7.3))
    lon, lat = land.exterior.coords[0]
    assert (round(lon, 4), round(lat, 4)) == (lon, lat)
    # How much of each district is counted, so the site can say where we do not measure
    shares = feature["properties"]["districts"]
    assert shares["In"] == 1 and abs(shares["Half"] - 0.5) < 0.01 and shares["Out"] == 0


def test_a_month_that_is_over_keeps_its_record_when_what_we_count_changes(monkeypatch, tmp_path):
    import datetime as dt
    import json

    from tracker import run
    monkeypatch.setattr(run, "DATA", str(tmp_path))
    (tmp_path / "summary").mkdir()

    def save(today="2027-01-04", **s):
        run.save_summary({"data_date": "2026-12-30", "method_version": "1", "tiles": ["A"], **s}, dt.date.fromisoformat(today))
        return [json.loads((tmp_path / "summary" / f).read_text())["total_ha"] for f in ("latest.json", "2026-12.json")]

    assert save(total_ha=1) == [1, 1]
    assert save(total_ha=2) == [2, 2]  # the same rule, a week later
    assert save(total_ha=3, method_version="2") == [3, 2]
    assert save(total_ha=4, tiles=["A", "B"]) == [4, 2]
    # Still in the month: the record follows, or a change early in a month would freeze it at its first week
    assert save("2026-12-31", total_ha=5, method_version="2") == [5, 5]


def test_the_trend_counts_each_month_by_the_same_rule_as_the_weekly_run(monkeypatch, tmp_path):
    import datetime as dt
    import json

    import geopandas as gpd
    from shapely.geometry import Point, box

    from tracker import run

    def patches(mask, tile, *_):  # each tile: one patch that counts, one abroad, and one beyond tile B's limit
        points = gpd.GeoSeries([Point(-2.8, 7.2), Point(-3.4, 7.2), Point(-2.5, 7.3)] if tile == "B"
                               else [Point(-1.5, 7.2)], crs=4326).to_crs(run.WORK_CRS)
        return gpd.GeoDataFrame({"ha": [2.0, 30.0, 400.0] if tile == "B" else [1.0]}, geometry=points.buffer(80), crs=run.WORK_CRS)

    monkeypatch.setattr(run, "DATA", str(tmp_path))
    monkeypatch.setattr(run, "enabled_tiles", lambda: {"B": {"limit": [-3.5, 7.0, -2.6, 7.45]}, "A": {}})
    monkeypatch.setattr(run.nasa, "latest_per_tile", lambda *_: {t: {"title": t} for t in "AB"})
    monkeypatch.setattr(run.nasa, "read_status_and_date", lambda e: (None, e["title"], None, None))
    monkeypatch.setattr(run, "window_mask", lambda readings, m: (None, readings[0][1]))
    monkeypatch.setattr(run, "cluster_polygons", patches)
    monkeypatch.setattr(run, "licence_layer", lambda today: None)
    monkeypatch.setattr(run.licences, "classify", lambda c, lic: ["no licence"] * len(c))
    monkeypatch.setattr(run.zone, "load", lambda: box(-3, 7, -1, 8))
    run.trend(dt.date(2024, 3, 5))
    points = json.loads((tmp_path / "trend.json").read_text())["points"]
    assert {m: (p["total_ha"], p["covered"]) for m, p in points.items()} == {
        "2024-01": (3, ["A", "B"]), "2024-02": (3, ["A", "B"])}


def test_first_seen_days_lost_before_2027_come_back_once(monkeypatch, tmp_path):
    import json

    import geopandas as gpd
    from shapely.geometry import Point

    from tracker import run
    (tmp_path / "places").mkdir()
    (tmp_path / "places" / "first-seen.json").write_text(json.dumps({"a": "2025-10-23", "b": "2026-05-01", "gone": "2025-01-01"}))
    monkeypatch.setattr(run, "DATA", str(tmp_path))
    path = tmp_path / "seeds.geojson"
    gpd.GeoDataFrame({"id": ["a", "b", "c"], "first_seen": ["2026-01-02", "2026-03-01", "2026-02-01"]},
                     geometry=[Point(0, 0)] * 3, crs=4326).to_file(path, driver="GeoJSON")
    saved = run.read_seeds(str(path))
    assert saved.first_seen.tolist() == ["2026-01-02", "2026-03-01", "2026-02-01"]  # text, as everywhere else
    assert run.restore_first_seen(saved).first_seen.tolist() == ["2025-10-23", "2026-03-01", "2026-02-01"]


def test_a_month_with_a_reading_missing_for_one_tile_is_counted_again():
    from tracker.run import needs_point
    point = {"covered": ["A", "B"], "settled": True, "readings": 3, "granules": ["g"] * 6}
    assert not needs_point(point, ["A", "B"], 3)
    short = {**point, "granules": ["g"] * 5}
    assert needs_point(short, ["A", "B"], 3)
    # Made with the longer search, it stays short because NASA has nothing for that tile: once is enough
    assert not needs_point({**short, "lookback_days": 45}, ["A", "B"], 3)


def test_the_trend_looks_as_far_back_for_a_reading_as_the_weekly_run(monkeypatch, tmp_path):
    import datetime as dt

    from tracker import run
    asked = []
    monkeypatch.setattr(run, "DATA", str(tmp_path))
    monkeypatch.setattr(run, "enabled_tiles", lambda: {"A": {}})
    monkeypatch.setattr(run.nasa, "latest_per_tile", lambda bbox, day, back=12: asked.append(back) or {})
    monkeypatch.setattr(run, "licence_layer", lambda today: None)
    monkeypatch.setattr(run.zone, "load", lambda: None)
    run.trend(dt.date(2024, 2, 5))
    assert set(asked) == {run.LOOKBACK_DAYS}
