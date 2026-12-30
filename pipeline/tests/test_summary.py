import datetime as dt

import numpy as np
import pandas as pd
import pytest

from tracker.chips import hazy, usable_chip
from tracker.licences import LARGE_SCALE, NONE, PROSPECTING
from tracker.run import needs_chips
from tracker.summary import football_pitches, summarise


def _clusters():
    return pd.DataFrame([
        {"id": "a", "ha": 30.0, "licence": NONE, "district": "Wassa Amenfi East", "near": "Dadieso"},
        {"id": "b", "ha": 10.0, "licence": PROSPECTING, "district": "Wassa Amenfi East", "near": "Dadieso"},
        {"id": "c", "ha": 60.0, "licence": LARGE_SCALE, "district": "Obuasi Municipal", "near": "Obuasi"},
    ])


def test_football_pitches_uses_a_105_by_68_metre_pitch():
    assert football_pitches(0.714) == 1
    assert football_pitches(4046) == 5667


def test_summary_totals_and_licence_shares_add_up():
    s = summarise(_clusters(), top=2)
    assert s["total_ha"] == 100
    assert s["patches"] == 3
    assert s["by_licence"][NONE] == {"ha": 30, "share": 0.3}
    assert s["by_licence"][LARGE_SCALE] == {"ha": 60, "share": 0.6}
    assert sum(v["share"] for v in s["by_licence"].values()) == pytest.approx(1.0)


def test_summary_lists_every_licence_class_even_when_empty():
    s = summarise(_clusters(), top=2)
    assert s["by_licence"]["small-scale licence"] == {"ha": 0, "share": 0.0}
    assert s["by_licence"]["restricted lease"] == {"ha": 0, "share": 0.0}


def test_no_licence_to_mine_combines_no_licence_and_prospecting_only():
    assert summarise(_clusters(), top=2)["no_licence_to_mine"] == {"ha": 40, "share": 0.4}


def test_top_places_are_largest_first_and_districts_are_summed():
    s = summarise(_clusters(), top=2)
    assert [p["id"] for p in s["top_places"]] == ["c", "a"]
    assert s["top_districts"][0] == {"district": "Obuasi Municipal", "ha": 60}
    assert s["top_districts"][1] == {"district": "Wassa Amenfi East", "ha": 40}


def test_summary_without_place_names_skips_districts():
    s = summarise(_clusters().drop(columns=["district", "near"]), top=0)
    assert s["total_ha"] == 100 and s["top_districts"] == []


def test_empty_week_summarises_to_zero_not_an_error():
    s = summarise(_clusters().iloc[0:0], top=2)
    assert s["total_ha"] == 0 and s["top_places"] == [] and s["no_licence_to_mine"]["share"] is None


def test_chip_with_clouds_over_ten_percent_is_rejected():
    scl = np.full((10, 10), 4)
    scl[0:2, :] = 9             # 20% high-probability cloud
    assert not usable_chip(scl)


def test_clear_chip_is_usable_and_shadows_count_as_cloud():
    scl = np.full((10, 10), 5)
    scl[0, :] = 3               # 10% cloud shadow: at the limit, still usable
    assert usable_chip(scl)
    scl[1, 0] = 3
    assert not usable_chip(scl)


def test_chip_with_missing_data_is_rejected():
    scl = np.full((10, 10), 4)
    scl[:, 0:1] = 0             # 10% no data, more than the 2% allowed
    assert not usable_chip(scl)


def test_grey_haze_that_the_scene_cloud_mask_missed_is_rejected():
    fog = np.full((100, 100, 3), 130, "uint8")
    fog[:, :, 1] = 140
    assert hazy(fog)


def test_bright_mining_ground_and_some_grey_tailings_are_not_haze():
    rgb = np.zeros((100, 100, 3), "uint8")
    rgb[:] = (40, 70, 35)               # forest
    rgb[:50] = (220, 190, 110)          # yellow pits and bare soil
    rgb[50:65] = (150, 150, 145)        # 15% grey tailings
    assert not hazy(rgb)


def test_places_without_a_clear_picture_are_retried_after_three_days():
    today = dt.date(2026, 10, 25)
    assert needs_chips({"active": True, "ha": 5.0, "chips": None}, today)
    assert needs_chips({"active": True, "ha": 5.0, "chips": {"missing": True, "checked": "2026-10-22"}}, today)
    assert not needs_chips({"active": True, "ha": 5.0, "chips": {"missing": True, "checked": "2026-10-23"}}, today)
    assert not needs_chips({"active": True, "ha": 5.0, "chips": {"before": {"date": "2025-02-04"}, "after": {"date": "2026-10-20"}}}, today)
    assert needs_chips({"active": True, "ha": 1.0, "chips": None}, today)  # every place gets pictures
    assert not needs_chips({"active": False, "ha": 5.0, "chips": None}, today)


def test_json_files_write_missing_values_as_null_not_nan(tmp_path):
    import json

    from tracker.jsonio import write_json
    path = tmp_path / "x.json"
    write_json(str(path), {"near": float("nan"), "rows": [{"near_km": float("nan"), "ha": 2.5}]})
    text = path.read_text(encoding="utf-8")
    assert "NaN" not in text
    assert json.loads(text) == {"near": None, "rows": [{"near_km": None, "ha": 2.5}]}


def _added(patches, added, today="2027-01-06"):
    """new_areas for patches given as (tile, lon, ha), all at 7 N. The older tiles cover -2 to -1."""
    import geopandas as gpd
    from shapely.geometry import Point, box

    from tracker.summary import new_areas
    tiles = {"A": {"place": "Old"}, "B": {"place": "Suaman"}, "C": {"place": "Dormaa"}}
    c = gpd.GeoDataFrame({"tile": [t for t, *_ in patches], "ha": [ha for *_, ha in patches]}, crs=4326,
                         geometry=[Point(lon, 7).buffer(0.001) for _, lon, _ in patches]).to_crs("EPSG:32630")
    return new_areas(c, tiles, added, box(-2, 6, -1, 8), dt.date.fromisoformat(today))


NEW = {"B": "2027-01-04", "C": "2027-01-05"}


def test_land_an_older_tile_already_covered_is_not_counted_as_added():
    got = _added([("A", -1.5, 100.0), ("B", -1.9, 20.0), ("B", -2.5, 3.4), ("C", -2.6, 4.2)], NEW)
    assert got == {"since": "2027-01-04", "names": ["Dormaa", "Suaman"], "ha": 8, "places": 2}


def test_added_areas_are_news_for_ninety_days():
    assert _added([("B", -2.5, 3.0)], NEW, "2027-04-04")["places"] == 1
    assert _added([("B", -2.5, 3.0)], {"B": "2027-01-04"}, "2027-04-05") is None


def test_no_added_areas_when_no_tile_is_new():
    assert _added([("A", -1.5, 3.0)], {}) is None


def test_a_tile_is_added_on_the_day_a_run_first_counts_it():
    from tracker.summary import first_counted
    today = dt.date(2027, 1, 4)
    before = {"tiles": ["A"]}
    assert first_counted(["A", "B"], before, today) == {"A": None, "B": "2027-01-04"}
    assert first_counted(["A", "B"], None, today) == {"A": None, "B": None}  # the very first run


def test_a_tile_switched_off_for_a_while_is_not_new_when_it_comes_back():
    from tracker.summary import first_counted, new_tiles
    s = {"tiles": ["A", "B"], "added": {"A": None, "B": "2026-06-01"}}
    for tiles in ([], ["A", "B"]):
        s = {"tiles": tiles, "added": first_counted(tiles, s, dt.date(2027, 1, 4))}
    assert s["added"] == {"A": None, "B": "2026-06-01"}
    assert new_tiles(s["added"], dt.date(2027, 1, 4)) == []


def test_a_new_tile_that_is_switched_off_again_does_not_stop_the_run():
    got = _added([("B", -2.5, 3.0)], {**NEW, "GONE": "2027-01-01"})
    assert got["names"] == ["Dormaa", "Suaman"] and got["since"] == "2027-01-04"
