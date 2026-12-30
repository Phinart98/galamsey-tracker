import geopandas as gpd
import pandas as pd
from shapely.geometry import Point, box

from tracker import places


def test_towns_for_all_of_ghana_are_downloaded_once_and_then_read_from_the_cache(monkeypatch, tmp_path):
    downloads = []

    def download(url, path):
        downloads.append(url)
        open(path, "wb").close()

    towns = gpd.GeoDataFrame({"name": ["Dunkwa", "Bolgatanga"], "place": ["town", "town"]},
                             geometry=[Point(-1.78, 5.96), Point(-0.85, 10.79)], crs=4326)
    monkeypatch.setattr(places, "_download", download)
    monkeypatch.setattr(places, "_read_osm_places", lambda pbf: towns)
    first = places.settlements(str(tmp_path))
    again = places.settlements(str(tmp_path))
    assert sorted(first.name) == sorted(again.name) == ["Bolgatanga", "Dunkwa"]
    assert len(downloads) == 1
    assert not (tmp_path / "ghana.osm.pbf").exists()  # the 100 MB extract is not kept


def test_towns_near_count_clearing_within_a_kilometre_and_keep_same_named_villages_apart():
    crs = "EPSG:32630"
    towns = gpd.GeoDataFrame({"name": ["Nkwanta", "Nkwanta", "Bogoso"], "place": ["village", "village", "town"]},
                             geometry=[Point(600000, 600000), Point(650000, 650000), Point(700000, 700000)], crs=crs)
    districts = gpd.GeoDataFrame({"district": ["West", "East"]}, crs=crs, geometry=[
        Point(600000, 600000).buffer(20000), Point(650000, 650000).buffer(20000)])
    clusters = gpd.GeoDataFrame({"id": ["a", "b", "c", "d"], "ha": [4.0, 9.0, 2.0, 3.0],
                                 "licence": ["no licence", "large-scale lease", "prospecting only", "no licence"]}, crs=crs, geometry=[
        Point(600500, 600000).buffer(100),  # 500 m from the first Nkwanta
        Point(601500, 600000).buffer(600),  # centre 1.5 km away but its edge is within 1 km
        Point(650000, 650900).buffer(50),   # second Nkwanta
        Point(703000, 700000).buffer(50),   # 3 km from Bogoso: not near
    ])
    t = places.towns_near(clusters, towns, districts)
    assert t[["name", "district", "patches"]].values.tolist() == [["Nkwanta", "West", 2], ["Nkwanta", "East", 1]]
    # Only the part of a patch inside the 1 km ring counts: all of a, a sliver of b
    assert 4.0 < t.ha.iloc[0] < 6.0 and t.ha.iloc[1] == 2.0
    # The part with no licence to mine, for the studio's posts: a only (b is in a lease), and c (prospecting)
    assert t.no_licence_ha.tolist() == [4.0, 2.0]
    assert t.ids.iloc[0] == ["b", "a"]  # largest first, for the picture
    assert round(t.lat.iloc[0], 3) and round(t.lon.iloc[0], 3)


def test_a_village_mapped_twice_counts_once_and_a_town_off_the_district_outlines_takes_the_nearest():
    crs = "EPSG:32630"
    towns = gpd.GeoDataFrame({"name": ["Nsuaem", "Nsuaem", "Takyikrom"], "place": ["village", "village", "village"]},
                             geometry=[Point(600000, 600000), Point(601100, 600000), Point(700000, 700000)], crs=crs)
    districts = gpd.GeoDataFrame({"district": ["West", "Lakeside"]}, crs=crs, geometry=[
        Point(600000, 600000).buffer(20000), Point(700000, 695000).buffer(4000)])
    clusters = gpd.GeoDataFrame({"id": ["a", "b"], "ha": [4.0, 2.0]}, crs=crs, geometry=[
        Point(600500, 600000).buffer(100), Point(700300, 700000).buffer(50)])
    t = places.towns_near(clusters, towns, districts)
    assert t[["name", "district", "ha"]].values.tolist() == [["Nsuaem", "West", 4.0], ["Takyikrom", "Lakeside", 2.0]]


def test_the_town_and_village_names_are_downloaded_again_after_three_months(monkeypatch, tmp_path):
    import os
    import time
    downloads = []

    def download(url, path):
        downloads.append(url)
        open(path, "wb").close()

    towns = gpd.GeoDataFrame({"name": ["Dunkwa"], "place": ["town"]}, geometry=[Point(-1.78, 5.96)], crs=4326)
    monkeypatch.setattr(places, "_download", download)
    monkeypatch.setattr(places, "_read_osm_places", lambda pbf: towns)
    places.settlements(str(tmp_path))
    cached = tmp_path / "settlements_ghana.geojson"
    old = time.time() - (places.NAMES_MAX_AGE_DAYS + 1) * 86400
    os.utime(cached, (old, old))
    places.settlements(str(tmp_path))
    assert len(downloads) == 2


def test_old_names_are_kept_when_the_new_download_fails(monkeypatch, tmp_path):
    import os
    import time
    towns = gpd.GeoDataFrame({"name": ["Dunkwa"], "place": ["town"]}, geometry=[Point(-1.78, 5.96)], crs=4326)
    monkeypatch.setattr(places, "_download", lambda url, path: open(path, "wb").close())
    monkeypatch.setattr(places, "_read_osm_places", lambda pbf: towns)
    places.settlements(str(tmp_path))
    old = time.time() - (places.NAMES_MAX_AGE_DAYS + 1) * 86400
    os.utime(tmp_path / "settlements_ghana.geojson", (old, old))

    def fail(url, path):
        raise OSError("no network")
    monkeypatch.setattr(places, "_download", fail)
    assert list(places.settlements(str(tmp_path)).name) == ["Dunkwa"]


def test_ghana_has_no_holes_where_the_district_outlines_do_not_quite_meet():
    # Four districts round a gap, as near 5.74 N 0.88 W, and one apart from them
    around = [box(0, 0, 3, 1), box(0, 2, 3, 3), box(0, 1, 1, 2), box(2, 1, 3, 2), box(9, 9, 10, 10)]
    ghana = places.country(gpd.GeoDataFrame({"district": list("abcde")}, geometry=around, crs=4326))
    assert ghana.contains(Point(1.5, 1.5)) and ghana.contains(Point(9.5, 9.5))
    assert not ghana.contains(Point(5, 5))
    assert ghana.area == 10


def test_a_patch_in_a_gap_between_districts_gets_the_nearest_one():
    crs = "EPSG:32630"
    districts = gpd.GeoDataFrame({"district": ["West", "East"]}, geometry=[box(0, 0, 5000, 9000), box(5400, 0, 9000, 9000)], crs=crs)
    clusters = gpd.GeoDataFrame(geometry=[Point(x, 4000).buffer(50) for x in (4000, 5100, 5300, 30000)], crs=crs)
    towns = gpd.GeoDataFrame({"name": ["T"], "place": ["town"]}, geometry=[Point(0, 0)], crs=crs)
    _, _, district = places.name(clusters, towns, districts)
    assert district.tolist()[:3] == ["West", "West", "East"] and pd.isna(district.tolist()[3])


def _saved_names(monkeypatch, tmp_path, n=4):
    """A saved list of n towns, old enough to be downloaded again."""
    import os
    import time

    def towns(n):
        return gpd.GeoDataFrame({"name": [f"T{i}" for i in range(n)], "place": "town"},
                                geometry=[Point(-1.78, 5 + i / 10) for i in range(n)], crs=4326)
    monkeypatch.setattr(places, "_download", lambda url, path: open(path, "wb").close())
    monkeypatch.setattr(places, "_read_osm_places", lambda pbf: towns(n))
    places.settlements(str(tmp_path))
    old = time.time() - (places.NAMES_MAX_AGE_DAYS + 1) * 86400
    os.utime(tmp_path / "settlements_ghana.geojson", (old, old))
    return towns


def test_old_names_are_kept_when_the_new_file_is_damaged(monkeypatch, tmp_path):
    _saved_names(monkeypatch, tmp_path)

    def damaged(pbf):
        gpd.read_file(__file__)  # what the real reader raises for a file that is not a map
    monkeypatch.setattr(places, "_read_osm_places", damaged)
    assert len(places.settlements(str(tmp_path))) == 4


def test_old_names_are_kept_when_the_new_list_has_lost_most_of_them(monkeypatch, tmp_path):
    towns = _saved_names(monkeypatch, tmp_path)
    monkeypatch.setattr(places, "_read_osm_places", lambda pbf: towns(1))
    assert len(places.settlements(str(tmp_path))) == 4
    monkeypatch.setattr(places, "_read_osm_places", lambda pbf: towns(3))
    assert len(places.settlements(str(tmp_path))) == 3


def test_a_download_that_stops_halfway_leaves_nothing_behind(monkeypatch, tmp_path):
    import pytest

    def halfway(url, path):
        with open(path, "wb") as f:
            f.write(b"half")
        raise OSError("dropped")
    monkeypatch.setattr(places, "_download", halfway)
    with pytest.raises(OSError):
        places.settlements(str(tmp_path))
    assert list(tmp_path.iterdir()) == []
