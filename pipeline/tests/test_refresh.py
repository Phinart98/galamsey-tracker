import datetime as dt

from tracker import refresh, signs
from tracker.run import needs_chips

TODAY = dt.date(2026, 10, 29)


def _pictured(ha_then=10.0, after="2026-10-01", **extra):
    return {"before": {"date": "2025-02-04"}, "after": {"date": after}, "ha": ha_then, **extra}


def test_a_place_that_grew_by_half_is_pictured_again():
    rec = {"active": True, "ha": 15.0, "last_seen": "2026-10-20", "chips": _pictured(10.0)}
    assert needs_chips(rec, TODAY)
    assert not needs_chips({**rec, "ha": 14.0}, TODAY)


def test_a_place_still_growing_after_three_months_is_pictured_again():
    rec = {"active": True, "ha": 10.5, "last_seen": "2026-10-20", "chips": _pictured(10.0, after="2026-07-20")}
    assert needs_chips(rec, TODAY)
    # Not growing since the picture: the old picture still shows it as it is
    assert not needs_chips({**rec, "last_seen": "2026-07-01"}, TODAY)
    # Less than three months since the picture
    assert not needs_chips({**rec, "chips": _pictured(10.0, after="2026-08-20")}, TODAY)


def test_a_retake_with_no_clear_picture_waits_three_months_before_the_next_try():
    rec = {"active": True, "ha": 10.5, "last_seen": "2026-10-20",
           "chips": _pictured(10.0, after="2026-06-01", checked="2026-09-01")}
    assert not needs_chips(rec, TODAY)


def test_pictures_made_before_sizes_were_kept_use_the_time_rule_only():
    rec = {"active": True, "ha": 50.0, "last_seen": "2026-10-20", "chips": {"before": {"date": "2025-02-04"}, "after": {"date": "2026-10-01"}}}
    assert not needs_chips(rec, TODAY)
    assert needs_chips({**rec, "chips": {**rec["chips"], "after": {"date": "2026-07-01"}}}, TODAY)


def test_new_places_come_before_retakes():
    new = {"id": "a", "active": True, "ha": 4.0, "chips": None}
    retake = {"id": "b", "active": True, "ha": 90.0, "last_seen": "2026-10-20", "chips": _pictured(10.0)}
    assert [r["id"] for r in refresh.queue([retake, new], lambda r: needs_chips(r, TODAY), "chips")] == ["a", "b"]


def test_a_water_reading_is_redone_when_the_place_grew_by_half():
    rec = {"active": True, "licence": "no licence", "ha": 6.0, "last_seen": "2026-10-20",
           "signs": {"water": 0.0, "scene": "2026-10-01", "ha": 4.0}}
    assert signs.needs_reading(rec, TODAY)
    assert not signs.needs_reading({**rec, "ha": 5.0}, TODAY)


def test_a_retake_keeps_the_before_picture_and_replaces_the_after(monkeypatch, tmp_path):
    import json

    import numpy as np

    from tracker import run

    old = {"before": {"date": "2025-02-04", "files": {"720.webp": "chips/a/before-720.webp"}},
           "after": {"date": "2026-06-01", "files": {"720.webp": "chips/a/after-720.webp"}}, "ha": 10.0}
    rec = {"id": "a", "active": True, "ha": 20.0, "first_seen": "2025-03-01", "last_seen": "2026-10-20",
           "lon": -2.0, "lat": 6.0, "chips": old}
    (tmp_path / "places").mkdir()
    (tmp_path / "places" / "index.json").write_text(json.dumps({"a": rec}))
    asked = []

    def clearest(lon, lat, half_km, start, end):
        asked.append((start, end))
        return dt.date(2026, 10, 22), np.full((8, 8, 3), 90, dtype=np.uint8)

    monkeypatch.setattr(run, "OUT", str(tmp_path))
    monkeypatch.setattr(run.chips, "clearest", clearest)
    run.make_chips(TODAY, limit=5)
    got = json.loads((tmp_path / "places" / "index.json").read_text())["a"]["chips"]
    assert len(asked) == 1  # only the after picture is searched for
    assert got["before"] == old["before"]
    assert got["after"]["date"] == "2026-10-22"
    assert got["ha"] == 20.0


def test_a_growth_retake_with_no_clear_picture_also_waits_three_months():
    # Grew by half, but last week's retake found no clear picture: wait, do not try every week
    rec = {"active": True, "ha": 16.0, "last_seen": "2026-10-20",
           "chips": _pictured(10.0, after="2026-06-01", checked="2026-10-22")}
    assert not needs_chips(rec, TODAY)
    assert needs_chips({**rec, "chips": _pictured(10.0, after="2026-06-01", checked="2026-07-01")}, TODAY)


def _retake(monkeypatch, tmp_path, rec, clear):
    """make_chips on one place that has pictures. clear(start, end) is the day of the picture found, or None."""
    import json

    import numpy as np

    from tracker import run
    old = {h: {"date": d, "files": {"720.webp": f"chips/a/{h}-720.webp"}} for h, d in (("before", rec.pop("before")), ("after", rec.pop("after")))}
    rec = {"id": "a", "active": True, "ha": 20.0, "lon": -2.0, "lat": 6.0, "chips": {**old, "ha": 10.0}, **rec}
    (tmp_path / "places").mkdir()
    (tmp_path / "places" / "index.json").write_text(json.dumps({"a": rec}))
    asked = []

    def clearest(lon, lat, half_km, start, end):
        asked.append((str(start), str(end)))
        day = clear(str(start), str(end))
        return day and (dt.date.fromisoformat(day), np.full((8, 8, 3), 90, dtype=np.uint8))

    monkeypatch.setattr(run, "OUT", str(tmp_path))
    monkeypatch.setattr(run.chips, "clearest", clearest)
    run.make_chips(TODAY, limit=5)
    return json.loads((tmp_path / "places" / "index.json").read_text())["a"]["chips"], asked


def test_a_growing_place_with_no_clear_day_since_it_last_grew_gets_the_clearest_since_its_old_picture(monkeypatch, tmp_path):
    rec = {"first_seen": "2025-11-01", "last_seen": "2026-10-19", "before": "2025-02-04", "after": "2026-04-30"}
    got, asked = _retake(monkeypatch, tmp_path, rec, lambda start, end: "2026-08-02" if start < "2026-08-02" else None)
    assert asked == [("2026-10-19", "2026-10-29"), ("2026-05-01", "2026-10-18")]
    assert got["after"]["date"] == "2026-08-02" and got["before"]["date"] == "2025-02-04"


def test_a_picture_from_before_the_place_last_grew_is_not_looked_for_again_every_week(monkeypatch, tmp_path):
    rec = {"first_seen": "2025-11-01", "last_seen": "2026-10-19", "before": "2025-02-04", "after": "2026-04-30"}
    got, _ = _retake(monkeypatch, tmp_path, rec, lambda start, end: "2026-05-10" if start < "2026-05-10" else None)
    assert got["after"]["date"] == "2026-05-10"
    again = {"active": True, "ha": 20.0, "first_seen": "2025-11-01", "last_seen": "2026-10-26", "chips": got}
    assert not needs_chips(again, TODAY + dt.timedelta(days=7))
    assert needs_chips(again, TODAY + dt.timedelta(days=91))


def test_a_recent_picture_from_just_before_the_place_last_grew_is_replaced_when_it_grows_by_half(monkeypatch, tmp_path):
    grew = TODAY - dt.timedelta(days=5)
    clear = str(grew - dt.timedelta(days=3))
    rec = {"first_seen": "2025-11-01", "last_seen": str(grew), "before": "2025-02-04", "after": "2026-04-30"}
    got, _ = _retake(monkeypatch, tmp_path, rec, lambda start, end: clear if start < clear else None)
    assert got["after"]["date"] == clear
    same = {"active": True, "ha": got["ha"], "first_seen": "2025-11-01", "last_seen": str(TODAY), "chips": got}
    assert not needs_chips(same, TODAY + dt.timedelta(days=7))
    assert needs_chips({**same, "ha": 2 * got["ha"]}, TODAY + dt.timedelta(days=30))


def test_an_old_picture_from_after_the_place_last_grew_does_not_hold_it_back_when_it_grows_again(monkeypatch, tmp_path):
    grew, clear = TODAY - dt.timedelta(days=150), str(TODAY - dt.timedelta(days=100))
    rec = {"first_seen": "2025-11-01", "last_seen": str(grew), "before": "2025-02-04", "after": "2026-04-30"}
    got, _ = _retake(monkeypatch, tmp_path, rec, lambda start, end: clear if start <= str(grew) <= end else None)
    assert got["after"]["date"] == clear
    again = {"active": True, "ha": 2 * got["ha"], "first_seen": "2025-11-01", "last_seen": str(TODAY), "chips": got}
    assert needs_chips(again, TODAY + dt.timedelta(days=30))


def test_a_before_picture_from_after_the_clearing_began_is_taken_again(monkeypatch, tmp_path):
    rec = {"first_seen": "2025-10-24", "last_seen": "2026-03-01", "ha": 10.0, "before": "2026-01-25", "after": "2026-10-01"}
    got, asked = _retake(monkeypatch, tmp_path, rec, lambda start, end: "2025-02-04")
    assert [end for _, end in asked] == ["2025-10-23"]  # only the before picture
    assert got["before"]["date"] == "2025-02-04" and got["after"]["date"] == "2026-10-01"
    assert got["ha"] == 10.0


def test_a_wrong_before_picture_with_no_clear_day_waits_three_months(monkeypatch, tmp_path):
    rec = {"first_seen": "2025-10-24", "last_seen": "2026-03-01", "ha": 10.0, "before": "2026-01-25", "after": "2026-10-01"}
    got, _ = _retake(monkeypatch, tmp_path, rec, lambda start, end: None)
    assert got["before"]["date"] == "2026-01-25" and "checked" not in got
    again = {"active": True, "ha": 10.0, "first_seen": "2025-10-24", "last_seen": "2026-03-01", "chips": got}
    assert not needs_chips(again, TODAY)
    assert needs_chips(again, TODAY + dt.timedelta(days=91))
