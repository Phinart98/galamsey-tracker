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
    points = {"here": (-2.5, 6.0), "abroad": (-3.2, 6.0), "quiet": (-2.0, 6.0)}
    (out / "places").mkdir(parents=True)
    (data / "places").mkdir(parents=True)
    (out / "places" / "index.json").write_text(json.dumps(
        {k: {"id": k, "active": True, "lon": x, "lat": y, "chips": None} for k, (x, y) in points.items()}))
    (data / "places" / "aliases.json").write_text(json.dumps({"abroad": "here", "old": "abroad", "older": "here"}))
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
    assert json.loads((data / "places" / "aliases.json").read_text()) == {"older": "here"}
    assert sorted(p.name for p in (out / "chips").iterdir()) == ["here", "quiet"]


def test_the_covered_land_is_written_in_lon_lat_with_its_tiles():
    import geopandas as gpd
    from shapely.geometry import Point, box, shape

    from tracker.run import WORK_CRS, covered
    square = gpd.GeoSeries([box(-3, 7, -2, 8)], crs=4326).to_crs(WORK_CRS).iloc[0]
    got = covered({"B": square}, {"B": {"limit": [-3.3, 7.0, -2.6, 7.45]}}, box(-4, 6, 0, 9))
    [feature] = got["features"]
    land = shape(feature["geometry"])
    assert got["type"] == "FeatureCollection" and feature["properties"] == {"tiles": ["B"]}
    assert land.contains(Point(-2.8, 7.3)) and not land.contains(Point(-2.4, 7.3))
    lon, lat = land.exterior.coords[0]
    assert (round(lon, 4), round(lat, 4)) == (lon, lat)
