import geopandas as gpd
import pytest
from shapely.geometry import Point, box

from tracker.zone import counted, inside, limited, load, outline

CRS = "EPSG:32630"


def squares(tile, *corners, side=200):
    """Square patches of one tile, from their lon/lat middles: (lon, lat, ha)."""
    mid = gpd.GeoSeries([Point(lon, lat) for lon, lat, _ in corners], crs=4326).to_crs(CRS)
    return gpd.GeoDataFrame({"ha": [ha for *_, ha in corners], "tile": tile},
                            geometry=mid.buffer(side / 2, cap_style="square"), crs=CRS)


def test_patches_count_only_when_they_sit_in_the_forest_zone():
    zone = gpd.GeoSeries([box(0, 0, 1000, 1000)], crs=CRS).to_crs(4326).iloc[0]
    patches = gpd.GeoDataFrame({"ha": [5.0, 3.0, 2.0]}, crs=CRS, geometry=[
        box(100, 100, 300, 300),      # inside
        box(5000, 5000, 5200, 5200),  # outside
        box(900, 100, 1400, 300),     # straddles the edge, more than half outside
    ])
    assert inside(patches, zone).ha.tolist() == [5.0]


@pytest.mark.parametrize("name, lon, lat, counts", [
    ("Suaman", -3.0152, 6.1494, True),
    ("Dormaa Municipal", -2.8916, 7.2584, True),
    ("Dormaa East", -2.7998, 7.3602, True),
    ("Cote d'Ivoire, by the Tano", -2.7927, 5.5969, False),
    ("Cote d'Ivoire, further south", -2.9937, 5.4334, False),
    ("Between two districts whose outlines do not quite meet", -0.8915, 5.7406, True),
    ("Togo", 0.75, 7.2, False),
])
def test_only_land_in_ghana_is_in_the_zone(name, lon, lat, counts):
    assert load().contains(Point(lon, lat)) is counts


def test_a_limited_tile_keeps_only_patches_inside_its_limit():
    patches = squares("B", (-2.8, 7.3, 1.0), (-2.5, 7.3, 2.0), (-2.8, 7.5, 3.0))
    assert limited(patches, [-3.3, 7.0, -2.6, 7.45]).ha.tolist() == [1.0]


def test_a_tile_with_no_limit_keeps_every_patch():
    assert limited(squares("A", (-2.8, 7.3, 1.0), (-2.5, 7.5, 2.0)), None).ha.tolist() == [1.0, 2.0]


def test_a_limited_tile_cannot_win_a_patch_beyond_its_limit():
    """Two tiles see the same patch, and the limited tile's copy is the larger. Removed too late, both would go."""
    full = squares("A", (-2.5, 7.2, 4.0), side=200)
    limit = squares("B", (-2.5, 7.2, 4.4), (-2.8, 7.2, 1.0), side=210)
    tiles = {"A": {}, "B": {"limit": [-3.3, 7.0, -2.6, 7.45]}}
    got = counted([full, limit], tiles, box(-3.3, 7, -2, 8))
    assert list(zip(got.tile, got.ha)) == [("A", 4.0), ("B", 1.0)]
    assert got.index.tolist() == [0, 1]


def test_counted_leaves_out_patches_beyond_the_forest():
    got = counted([squares("A", (-2.5, 7.2, 4.0), (-2.5, 7.9, 9.0))], {"A": {}}, box(-3, 7, -2, 7.5))
    assert got.ha.tolist() == [4.0]
    assert got.index.tolist() == [0]


def test_the_outline_is_the_tiles_within_their_limits_and_the_forest():
    square = {t: gpd.GeoSeries([box(*b)], crs=4326).to_crs(CRS).iloc[0]
              for t, b in {"A": (-2, 6, -1, 7), "B": (-3, 7, -2, 8)}.items()}
    shape = outline(square, {"A": {}, "B": {"limit": [-3.3, 7.0, -2.6, 7.45]}}, box(-4, 6.5, 0, 9))
    assert shape.contains(Point(-1.5, 6.8))
    assert not shape.contains(Point(-1.5, 6.3))  # in tile A, outside the forest
    assert shape.contains(Point(-2.8, 7.3))
    assert not shape.contains(Point(-2.3, 7.3))  # in tile B, beyond its limit
    assert not shape.contains(Point(-2.8, 7.7))
    assert not shape.contains(Point(-0.5, 6.8))  # in no tile
