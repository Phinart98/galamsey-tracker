# Data spike log (M1), started 2026-10-24

Purpose: prove every data source against a known answer before any pipeline or CI work.
Scripts live in `spike/`. Raw downloads go in `spike/data/` (not committed).

## 1. OPERA products over the southern mining belt (bbox -3.2,5.0 to -0.5,7.5)
Script: `spike/probe_cmr.py`. Granules acquired 2026-09-01 to 2026-10-24, from the NASA CMR search.

| Product | Granules | Cadence seen | Latency (acquisition to CMR update) | Access |
|---|---|---|---|---|
| `OPERA_L2_RTC-S1_V1` (terrain-corrected Sentinel-1, 30 m) | 1003 | passes about every 6 days per track, S1C and S1D both present | median 11 h, max 34 h | Earthdata login (ASF) |
| `OPERA_L3_DIST-ALERT-HLS_V1` (vegetation disturbance, 30 m) | 282 | near daily (HLS) | about 2 days (from file names) | Earthdata login (LP DAAC) |
| `OPERA_L3_DSWX-S1_V1` (surface water from radar, 30 m) | 371 | about every 6 days | median 36 h | Earthdata login (PO.DAAC) |
| `OPERA_L3_DSWX-HLS_V1` (surface water from optical) | 297 | near daily | median 68 h | Earthdata login |
| `OPERA_L3_DIST-ALERT-S1_V1` | **0** | none | none | **not in CMR** |

Findings:
- **DIST-ALERT-S1 does not exist in CMR over Ghana.** The research report's claim was wrong. The only
  ready-made radar comparator we lose is this one. DIST-ALERT-HLS remains.
- **DSWx-S1 is a new candidate signal.** Galamsey pits fill with water. "Surface water where there
  was none a year ago, away from rivers and reservoirs" is a mining signature that radar sees through
  cloud. Add it to the M1 checks.
- Every OPERA file needs a free NASA Earthdata login. Unauthenticated GETs return 401.

## 2. Sentinel-2 clear scenes (Earth Search, `sentinel-2-c1-l2a`)
Script: `spike/probe_s2_clouds.py`. Tiles 30NWM, 30NVM, 30NWN, 30NVL, 2023-01 to 2026-10. Scene-level cloud.

| Month | Scenes per tile per month under 30% cloud | under 10% cloud |
|---|---|---|
| Jan | 4.9 | 1.5 |
| Feb | 3.1 | 1.3 |
| Mar | 2.4 | 0.5 |
| Apr | 2.2 | 0.8 |
| May | 1.4 | 0.1 |
| Jun | 0.2 | 0.1 |
| Jul | 0.4 | 0.1 |
| Aug | 0.1 | 0.0 |
| Sep | 0.4 | 0.1 |
| Oct | 1.2 | 0.4 |
| Nov | 3.0 | 0.4 |
| Dec | 4.2 | 1.2 |

Findings:
- From June to September optical is effectively blind at scene level. Per-pixel Cloud Score+
  composites may recover some views (still to test), but the product cannot depend on optical
  for those months.
- Consequence for the site: in rainy months the bulletin runs on radar. Before/after images always
  show their real capture date ("latest clear view: 14 May").

## 3. Validation datasets
- **Barenblitt et al. 2021** (Mendeley `s4rfcckr39`, CC BY 4.0). Downloaded.
  - `MiningConversion_2007-2017Vec`: 53,793 polygons. The `classifica` field is the conversion year.
    Hectares by year: 2007 333, 2008 455, 2009 413, 2010 1701, 2011 1763, 2012 2081, 2013 2344,
    2014 5783, 2015 5263, 2016 3115, 2017 3443. The years add up to about 26,700 ha.
  - `FullConversiontoMiningExtent2019`: 7,622 polygons, 34,216 ha. `MineType` 1 covers 29,199 ha and
    `MineType` 2 covers 5,017 ha (presumably artisanal and industrial, still to check).
  - Neither file adds up to the paper's headline of about 47,000 ha. That gap needs explaining before
    we cite either number.
- **Forkuor et al. 2020** reports 102, 60 and 33 km² of new mining for 2015/16-2016/17,
  2016/17-2017/18 and 2017/18-2018/19 over its own study area.
  - That is about 2x Barenblitt's figure for roughly the same years, so the two published sources
    disagree on totals.
  - Plan: reproduce Forkuor's method against Forkuor's own numbers, and use Barenblitt for
    **spatial agreement** (does our detector find the same places), not for totals.
- **SmallMinesDS** (Hugging Face `ellaampy/SmallMinesDS`, **CC BY-SA 4.0**, updated 2025-10-09).
  Used only to score our detector, so no published output is derived from it.

## Next (needs an Earthdata login)
1. RTC-S1: build annual-minimum VH stacks for 2015-2019 over Forkuor's study area, apply +1.65 dB,
   and compare with 102/60/33 km² and with Barenblitt polygons.
2. DIST-ALERT-HLS and DSWx-S1: do they flag known 2024-2026 sites?
3. Measure memory and time per 50 km tile on a 16 GB machine.

Note: OPERA RTC-S1 coverage starts in 2016 (per the research report). Reproducing Forkuor's
2015/16 pair may need Planetary Computer `sentinel-1-rtc` or ASF HyP3 RTC instead. Still to check.

## 4. Access confirmed (2026-10-25)
Earthdata login works for ASF (RTC-S1), LP DAAC (DIST-ALERT-HLS) and PO.DAAC (DSWx-S1). ASF needs a
one-time app authorisation in the browser.

RTC-S1 coverage over Amansie and Offin (CMR counts):

| Year | Granules | Note |
|---|---|---|
| 2015 | 0 | no coverage |
| 2016 | 120 | |
| 2017 | 219 | |
| 2018 to 2021 | about 360 per year | S1A and S1B together |
| 2022 to 2024 | 174 to 208 | S1A only |
| 2025 | 294 | S1C added |
| 2026 | 354 | S1D added; a new track T139 appears |

Sample counts differ by about 3x between years. An annual minimum falls as the sample count rises, so
the detector keeps one track at a fixed 12-day spacing (31 acquisitions in each year from 2017 to 2019).

## 5. Forkuor reproduction, first pass (FAILS the gate as-is)
Script: `spike/forkuor.py`.
- **Method:** VH annual minimum in dB after a 3x3 mean, track T147, threshold ±1.65 dB.
- **Area:** -1.80,5.90 to -1.45,6.25 (Amansie and Obuasi, about 1,500 km²).
- **Runtime:** 37 min for 93 acquisitions, about 24 s per date over home broadband. Almost all of
  it is network time.

| Pair | Rise ≥ +1.65 dB | Fall ≤ -1.65 dB |
|---|---|---|
| 2017 to 2018 | 33.4 km² | 27.7 km² |
| 2018 to 2019 | 10.6 km² | 75.8 km² |

**Compared with Barenblitt in the same area** (`compare_barenblitt.py`, `objects.py`). Barenblitt maps
813 ha mined by 2017 and 796 ha newly mined in 2018 to 2019.
- **Pixel level:** precision 6% (rise) and 3% (fall) against all Barenblitt mining. Recall of new
  2018-19 mining is 12% (rise) and 19% (either direction).
- **Clusters, rise, 2017 to 2018:**
  - at least 2 ha: 39% touch known mining;
  - at least 5 ha: 50% touch known mining;
  - found 61 of 313 Barenblitt mine patches.
- **Fall direction:** mostly noise (5 to 22% touch mining). The large 2019 fall is probably a
  wetness effect. My earlier reasoning that ponds lower backscatter does not hold as a standalone
  rule.

**Reading:** a single per-pixel annual-minimum threshold does not work as a primary detector here.
Large rising clusters carry real signal (about half land on known mining), but recall is low and
false alarms are many. Two caveats work in the method's favour:
- Barenblitt is Landsat-based and may under-map small pits.
- Forkuor's study area was river corridors, not whole landscapes.

Even so, the gate is not met. Do not wire this into a pipeline.

Next candidates:
- (a) Context filters: river-corridor restriction, minimum cluster size, two-year persistence,
  DSWx-S1 new-water and DIST-ALERT-HLS agreement.
- (b) A supervised classifier on per-pixel radar features (annual min, mean and std of VV and VH, and
  their year-on-year change), plus dry-season Sentinel-2 indices where available. Labels come from
  Barenblitt and SmallMinesDS, evaluated with spatial cross-validation. This is the approach recent
  work uses (Gallwey 2020, SmallMinesDS 2025, the annah-belle repo).

## 6. Your idea: "see it for yourself" before/after imagery (2026-10-25)
Google Earth has no public API for historical imagery (the Earth API shut down in 2015), and its
terms forbid automated download and republishing. Sentinel-2 at 10 m works instead.
`spike/before_after.py` picks the clearest dry-season scene for each period from Earth Search and crops it.
- **Collection fallback:** `sentinel-2-c1-l2a` has almost no scenes before 2019, so we fall back to
  `sentinel-2-l2a`. This recovers clear 2016-2018 scenes.
- **Offin at Dunkwa, 2017-01-27 vs 2026-01-25** (`data/offin_dunkwa.png`): the river was already brown
  in 2017. The new pits and scars along the river to the NE and E are plainly visible.

## 7. DIST-ALERT-HLS hotspots, eye-checked (tile 30NXM, latest granule 2026-10-22)
`spike/hotspots.py`:
- **Rule:** confirmed loss of at least 50% (VEG-DIST-STATUS 6 or 8) within the last 365 days, as
  8-connected clusters of at least 1 ha. VEG-DIST-DATE counts days since 2020-12-31.
- **Result:** 1,534 clusters covering 4,046 ha. 28% are within 90 m of Barenblitt's 2019 mining.

The top 5, checked by eye with before/after chips (`data/hotspots_sheet.png`):

| # | Lat, lon | Size | What it is |
|---|---|---|---|
| 1 | 6.206, -1.721 | 124 ha | **Industrial**: tailings dams and an engineered pit. Obuasi, AngloGold Ashanti. Not galamsey. |
| 2 | 5.488, -1.851 | 27 ha | Engineered open pit with haul roads. Industrial-style (Bogoso/Prestea area). Ambiguous. |
| 3 | 5.856, -1.919 | 25 ha | Galamsey: patchwork pit ponds expanding |
| 4 | 5.813, -2.013 | 17 ha | Galamsey: new pits pushing into forest |
| 5 | 5.832, -1.911 | 17 ha | Galamsey: pit fields expanding |

Findings:
- DIST-ALERT finds real mining, and an eye-check of a before/after pair is quick and decisive.
- **It cannot tell galamsey from licensed large-scale mines.** We need a large-scale mine mask: the
  Minerals Commission lease boundaries if obtainable, or industrial footprints from Tang & Werner
  2023 / Maus v2. Masked hotspots are labelled "industrial mine expansion", never galamsey.
- Some hotspots will be farm clearing. That is what the monthly eye-check measures.

## 8. River colour (NDTI) on the Pra (fails as a trend measure)
`spike/river_colour.py`:
- **Method:** points every 100 m along the OSM centreline, grouped into 10 km reaches. Each value is
  the dry-season median of NDTI = (red - green)/(red + green), using only SCL water pixels.
- **Scenes:** up to 4 per tile per season.
- **Runtime:** 35 min for 4 seasons on home broadband.

Results:
- **Season medians:** 2016/17 roughly 0.04-0.10 (very few samples), 2019/20 roughly 0.15-0.19,
  2022/23 roughly 0.11-0.12, 2025/26 roughly 0.10-0.16. Every value from 2019 onward reads as turbid.
- **Scene noise exceeds year-to-year change.** Within one season, scene medians range from 0.084 to
  0.215 (2019/20). The uniform 2022 dip sits inside that noise. It is not a processing error: the
  offset is -0.1 with baseline 05.xx for all three seasons checked.
- **Too few water pixels.** SCL rarely classes brown water as water: most cells have fewer than 30
  samples, 2016 has almost none, and reaches 10-22 are missing. The mask keeps the clearer pixels,
  which biases the index.
- The OSM name for the Offin is not "Offin" (try "Ofin"). Birim is split across two name variants.

**Reading:** a year-on-year colour trend per reach is not reliable with this method.

What a v1 can honestly show:
- **Before/after river images.** They are compelling and checkable.
- **A coarse status** per reach (brown vs clear, with the image date and the sample count).

A trend chart needs a fixed water mask (DSWx-HLS or JRC surface-water occurrence, centre of the
channel only), many more scenes per season, and a stable reference water body. That is research,
not v1.

## 9. Licence context from the Minerals Commission cadastre (2026-10-25)
`spike/licences.py`:
- **Source:** the public GeoJSON behind ghana.revenuedev.org/map, 1,067 active licences. 2 are
  unparseable and the rest are repaired with `make_valid`.
- **Classed by the minerals each licence covers.** Restricted Mining Leases cover granite (116),
  sand, gravel, limestone and salt, which is not a right to dig for gold, so they count as
  "no licence".
- **Each cluster gets** the class covering the largest share of its area (at least 25%). Ties go to
  the more permissive licence.

Results for tile 30NXM (1,534 clusters, 4,046 ha, data up to 2026-10-22):

| Licence class | Clusters | Hectares | Share |
|---|---|---|---|
| No licence | 1,123 | 2,849 | 70% |
| Prospecting only (mining not allowed) | 189 | 482 | 12% |
| Large-scale lease | 211 | 656 | 16% |
| Small-scale licence | 11 | 59 | 1% |

Top 5 checks:
- #1 and #2 are large-scale leases (AngloGold Ashanti; Abosso Goldfields).
- #3 and #5 are prospecting-only.
- #4 is a small-scale licence (54% of its area; 34% is in a large-scale lease).

The earlier eye-check called #4 "galamsey". That was wrong in law even though it was right by
appearance. Hence the two-axis model: does it look like mining, and is mining licensed here.

## 10. Place names (2026-10-25)
`spike/places.py`:
- **Districts:** geoBoundaries GHA ADM2 (260 districts, 2019, Ghana Statistical Service, CC BY 4.0).
- **Settlements:** OSM place=city|town|village. Prefer a town within 15 km, otherwise a village
  within 8 km.
- **Result:** all 1,534 clusters are named. Examples: #1 "near Obuasi, Obuasi Municipal", #2 "near
  Damang, Prestea/Huni Valley", #3-#5 "near Dadieso, Wassa Amenfi East".

## 11. Year-on-year: DIST-ANN is NOT usable for a trend; same-date DIST-ALERT is
`spike/annual.py`. DIST-ANN-HLS tile 30NXM, confirmed loss of at least 50%, patches of at least 1 ha:

| Year | Hectares |
|---|---|
| 2023 | 5,890 |
| 2024 | 5,682 |
| 2025 | 2,615 |

The 2025 drop is an artefact, and so is the size of 2023:
- **2023 starts with a backlog.** January 2023 holds about 4x any other month, because the product
  starts on 2023-01-01.
- **The 2025 file is premature.** It was produced on 2026-01-09: December 2025 has 32 sampled pixels
  against 1,652 for December 2024, because late alerts were not yet confirmed.
- **The status codes changed.** Codes 9 and 10 appear only from 2024 onward.

`spike/rolling.py`: the trailing 12 months from the DIST-ALERT granule nearest 22 October each year,
the same rule as the weekly clusters, so the confirmation lag is identical every year.

| 12 months to | Hectares | No licence |
|---|---|---|
| 2024-10-22 | 3,834 | 2,646 (69%) |
| 2025-10-22 | 4,509 | 3,548 (79%) |
| 2026-10-22 | 4,007 | 2,885 (72%) |

**Reading:** no clear trend in this tile over three years. About 4,000 ha are newly cleared each
year, roughly three-quarters of it outside any licence to mine.
- For the site: a same-date rolling series, computed monthly. A backfill from 2024-01 is possible
  from the DIST-ALERT archive.
- Never use DIST-ANN totals in a chart without checking that year's lag and status codes.
- This is one tile, and cloud-driven observation counts also vary by year. State both on /method.

## 12. "Mining signs" score: new water fails; plain DIST clusters are already precise in the belt
`spike/mining_signs.py`, new water from DSWx-S1:
- Water in at least 2 of the looks between 2026-08-23 and 2026-10-22, and never water in at least
  2 looks over the same window in 2025.
- Only 163 ha of new water in the whole tile. Hotspots #3, #4 and #5 got 0 ha despite visible pit
  ponds, and the largest hit was AngloGold's tailings dam (7.7 ha).
- **Reading:** galamsey ponds are mostly smaller than 30 m pixels, or sit in masked terrain. Dropped
  as a signal.

DIST layer features per cluster (`data/dist_features_30NXM.csv`). The 5 known mining sites have high
loss (VEG-ANOM-MAX 75-84 vs a median of 70) and long duration (78-196 days, ongoing). They are kept
as descriptors, not as a score.

**Development check by eye (Claude, not Philip):** random before/after pairs from tile 30NXM.
- **12 random clusters of at least 3 ha** (seed 7):
  - 10 had a clear pair, and **all 10 show mining**: pit fields, ponds, orange exposed ground, and
    2 engineered industrial pits (54, 172).
  - Sheet: `data/sample12_sheet.png`.
- **9 random clusters of 1-3 ha** (seed 11):
  - **8 show mining.** 1 (cluster 1069) is cloud-covered in the after image and cannot be judged.
    None is clearly farm clearing.
  - Sheet: `data/sample_small_sheet.png`.
- **Together with the top 5: 23 of 24 judgeable-or-not patches show mining.**

Context: of 1,534 clusters, 333 are at least 3 ha, and they hold 50% of the area.

**Reading:** inside the core mining belt, DIST confirmed-loss clusters of at least 1 ha are
overwhelmingly mining, so a hand-weighted score adds fragility without adding accuracy. Instead:
- report all clusters as "land cleared", with the measured share from a random check;
- keep the licence class as the second axis;
- run the same random check (about 20 pairs) per tile before that tile is switched on, because
  farm clearing is likely more common at the belt's edges.

The pre-launch check for the public figure stays a human (Philip) task: a single session of about
100 pairs.

## 13. The monthly trend needs three readings per point (2026-10-25)

The first backfill read one DIST-ALERT granule per month (the one nearest the 22nd) and counted
confirmed loss first seen in the 365 days before it. The series dipped to about 2,450 ha from
December 2025 to March 2026, then jumped by 1,560 ha in April. A rolling 12-month total should not
move like that.

**Cause: two lags in DIST-ALERT, at opposite ends of the window.** Tile 30NXM, confirmed heavy-loss
pixels (every 7th sampled) by the month they were first seen:

| First seen | Read Nov 2025 | Dec 2025 | Jan 2026 | Mar 2026 | Apr 2026 | Jul 2026 |
|---|---|---|---|---|---|---|
| Nov 2024 | 2,192 | | | 16 | | |
| Mar 2025 | 2,835 | 2,910 | 2,789 | 2,005 | | 10 |
| Nov 2025 | 43 | 594 | 1,162 | 1,867 | 1,883 | 1,986 |
| Mar 2026 | | | | 108 | 2,666 | 3,261 |

- **Late confirmation:** a pixel is dated to its first detection but only reaches "confirmed" weeks
  or months later, especially in the rainy season. The newest months of any reading are undercounted.
- **Expiry:** about a year after first detection, a pixel drops out of the product. So a reading
  taken long after the window loses its oldest months.

**Fix (method 2026.10.2):** each point unions three readings, on the 22nd of the window's month and of
the months 2 and 4 later, keeping only pixels first seen inside the window. The first reading
supplies the old months before they expire, and the later ones the late confirmations, which
settle to within about 5% by month 4. A point under 4 months old is marked `"settled": false`, and
the weekly run recomputes it until it settles.

**Consequence for the site:** year-on-year claims compare settled points only. Provisional points
are drawn differently and labelled "still being confirmed".

**Result of the backfill (tile 30NXM, 34 points, 20 minutes):** totals are 10 to 65% higher than the
single-reading series, because late confirmations are now counted. The series still swings with
the seasons: clear dry-season skies in December and January let NASA confirm a burst of clearing,
and that burst leaves the window exactly a year later (for example 6,780 ha to 22 December 2024,
then 3,885 ha to 22 December 2025). So the site only compares a month with the same month a year
before. Latest settled pair: 4,740 ha to 22 June 2026 against 4,864 ha to 22 June 2025, about the
same. The share with no licence to mine rose from about 79% in 2024 to 83 to 86% since.

## 14. Haze that the Sentinel-2 cloud mask misses (2026-10-25)

Two of the first 37 image pairs had an after-picture the scene classification (SCL) called clear,
but which was fog (Assin Nsuta, 22 October 2026) or broken cloud (Kwabenakwa). A pair like that is
worse than no pair.

**Test:** the share of pixels that are bright and grey in the true-colour image (every channel at
least 90 and the channels within 35 of each other). Over all 74 pictures: median 0.002. Clear
pictures go up to 0.14 (grey mine tailings at Tarkwa) and 0.12 (a small cloud in a corner at
Damang, still usable). The fogged ones score 0.34 and 0.91.

**Rule:** a picture with more than 25% bright grey pixels is skipped, and the next clearest is
tried. The two places were re-imaged.

**Update the same day:** the five-tile check (section 15) found a third bad picture, broken cloud
with shadows over Eastern Region, scoring 0.22, just under the cut-off. Re-measured over all 120
accepted pictures: the highest clear one is 0.13 (Tarkwa tailings). The cut-off is now **0.18**. A
broader "grey" (darker pixels, wider spread) was tried and rejected: clear pictures of bare ground
scored up to 0.49 on it.

## 15. By-eye check of five more tiles (2026-10-25)

`uv run python -m tracker.check_tile <tile>`: 20 random patches per tile (10 of at least 3 ha, 10 of
1 to 3 ha, seed 7), with before/after pairs, judged by Claude from contact sheets
(`pipeline/out/checks/<tile>/`).

| Tile | Main districts (from the data) | Showed mining | Not mining |
|---|---|---|---|
| 30NWM | Aowin, Wassa Amenfi Central, West and East | 18 of 18 | none (2 no pair) |
| 30NXN | Ahafo Ano South East, Atwima Mponua, Bekwai, Amansie West | 18 of 20 | a building site; a farm field at 7.2 N |
| 30NYM | Atiwa West, Abuakwa South, Kwaebibirem, Denkyembour | 16 of 19 | 2 construction sites by the Accra-Kumasi highway; 1 unclear |
| 30NYN | Atiwa West and East, Kwahu Afram Plains South, Asante Akim North | 13 of 17 | 4 farms or savanna, all north of 6.9 N |
| 30NWN | Atwima Mponua, Asutifi North, Juaboso, Dormaa | 16 of 19 | 2 farm or logging clearings; 1 unclear |

With 30NXM (23 of 24): **104 of 117, 89%.** All five were switched on. The false hits are farms at the
northern edge and construction near towns. A simple "ignore the north" rule would be wrong: a large
pit field sits at 7.24 N in 30NWN. A farm filter could be tested on these 117 labelled patches later.

## 16. Water: clearing upstream of treatment plants (2026-10-25)

`spike/water.py`: HydroBASINS level 12 (Lehner and Grill 2013, free for commercial use), plants from
OpenStreetMap `man_made=water_works`, each snapped to the basin within 2 km that drains the most
area, then every basin upstream of it. Clearing from 15 southern tiles (overlaps removed): 7,940
patches, 22,166 ha.

| Plant | River | Upstream area | Cleared upstream, 12 months to 22 Oct 2026 |
|---|---|---|---|
| Daboase | Pra | 22,853 km2 | **9,025 ha** |
| Weija | Densu | 2,632 km2 | 233 ha |
| Kwanyako | Ayensu | 1,715 km2 | 158 ha |
| Barekese | Offin | 1,538 km2 | 125 ha |
| Owabi | Owabi | 123 km2 | 3 ha |

The upstream areas match published catchments (Pra about 23,000 km2, Densu about 2,600 km2), which
checks the snapping. **Reading:** the Pra carries the story. About 40% of all clearing in the 15
southern tiles drains past Daboase. The Accra link (Weija) is real but small, and much of Accra's
water comes from the Volta at Kpong, which galamsey barely touches. Which towns each plant supplies
must be sourced before anything is published.

## 17. Which satellites, and how often (2026-10-25)

DIST-ALERT granule names for tile 30NXM, 23 October 2025 to 22 October 2026: 102 readings on 97
days. Sentinel-2A 23, Sentinel-2B 25, Sentinel-2C 28, Landsat 8 13, Landsat 9 13. So three quarters
of the readings come from the European satellites. Gap between reading days: median 3, mean 3.8,
longest 32. Readings per month fall from 9 to 12 in the dry season to 3 to 5 from June to September.

## 18. Six-tile trend and the 2025 to 2026 fall (2026-10-25)

`uv run python -m tracker.run trend` over six tiles took 67 minutes from scratch (download bound once
the tile dedupe was indexed: 463 s to 0.2 s, same 6,130 patches). A run with no new reading takes 4 s.
Settled points (hectares cleared in the 12 months before each point, three readings):
June 2024 18,270; December 2024 28,055 (peak); October 2025 27,863; May 2026 18,348. May 2025 to
May 2026 is -25%, but May 2026 is about the same as May 2024 (21,885 vs 21,401 per-tile sums).

`spike/trend_by_tile.py`, May points per tile (ha, tile overlaps counted twice):

| Tile | May 2024 | May 2025 | May 2026 | 2025 to 2026 |
|---|---|---|---|---|
| 30NWM Wassa Amenfi, Aowin | 4,073 | 5,060 | 5,229 | +3% |
| 30NWN Juaboso, Asutifi | 1,474 | 2,454 | 1,773 | -28% |
| 30NXM Dunkwa-on-Offin | 4,528 | 4,855 | 4,661 | -4% |
| 30NXN Amansie West, Atwima | 5,131 | 6,706 | 4,788 | -29% |
| 30NYM Atiwa, Kibi | 1,601 | 2,849 | 2,568 | -10% |
| 30NYN Atiwa, Kwahu | 4,594 | 7,277 | 2,866 | -61% |

No-data shares are flat across years (0 to 4.4%, the 4.4% is a tile edge) and every reading exists,
so the fall is not a data gap. 30NYN gives 60% of the fall, and 3,486 ha of its May 2025 point was
first seen 22 Feb to 22 May 2025: dry season, when fire and farm clearing also remove plants, in the
tile with the most farm false hits (s15). Outside evidence: no independent satellite figure for
2025 or 2026 yet (the Forestry Commission's survey ends December 2024 and still rising); NAIMOS
operations ran through the period; the government says things improved, A Rocha Ghana disputes
official counts. **Decision pending:** do not publish a year-on-year sentence until the 30NYN
early-2025 patches are checked by eye (`spike/spike_2025_check.py`).

## 19. Towns and villages near cleared land (2026-10-25)

`spike/towns_near.py`: OSM named cities, towns and villages inside the six tiles: 3,352. With any
active patch within 1 km of the place's point: 665. With at least 5 ha: 256; 20 ha: 27; 50 ha: 5.
Patches within 1 km of a named place: 1,171 of 6,130 (19%), 3,430 of 16,711 ha. Clearing first seen
in the last 90 days near a place: only 13, because recent clearing is confirmed late, so a "new
near you" line would mislead. OSM is uneven (30NWM has 244 places, 30NYM 1,067), so counts are a
floor. Usable public form: "at least 665 towns and villages have land cleared within 1 km of them".

Also found: the settlements cache was keyed by file name only, so the five newer tiles had no town
names (3,058 of 6,130 places named). Settlements now come from Geofabrik's Ghana extract (Overpass
returned 502 and its mirrors timed out), cached once for all of Ghana: 6,754 named places.

## 20. The early-2025 jump in 30NYN was farm and fire clearing, not mining (2026-10-25)

`spike/spike_2025_check.py T30NYN`: 1,016 patches (3,486 ha) in the May 2025 point were first seen
22 Feb to 22 May 2025. A random 20 (seed 11, half at least 3 ha), each before / soon after / now
(sheets in `pipeline/out/checks/spike-2025-T30NYN/`). **1 of 20 showed mining** (patch 12 at 6.41 N,
yellow pits by a stream, in the south of the tile). The other 19: field blocks in savanna that are
green again a year later, patchy burnt or cleared bush, and one Lake Volta shoreline exposed by a
falling lake level. They sit in the Afram Plains and northern Kwahu, north of the forest.

**Reading:** the May 2025 to May 2026 fall (s18) is mostly one dry season of savanna farm and fire
clearing leaving the 12-month window, so it is not a galamsey trend and must not be published as
one. In the current window the same strip (30NYN north of 6.8 N) is only 443 of 16,711 ha (3%), so
the headline is barely affected, but the trend swings with these dry-season pulses. Also: the
newest small patches across the belt look mostly like farm blocks (mockup review, 2026-10-25),
so the 104 of 117 figure (largest plus a random sample of the latest snapshot) may overstate the
share for small, recent patches. **To do:** mask savanna and lake shore out of the tiles (an
ecological-zone or forest-zone boundary, and the maximum water extent), then redo the trend and a
season-aware random check before any trend sentence or mining share is published.

## 21. Forest-zone mask (2026-10-25)

RESOLVE Ecoregions 2017 (CC BY 4.0) splits southern Ghana into Eastern Guinean forests and the Guinean
forest-savanna mosaic (plus mangroves). On the 23 Oct 2026 snapshot, 5,889 of 6,130 patches (15,964 of
16,711 ha, 96%) lie in the forest ecoregion. The 747 ha outside are the Afram Plains and northern
Ashanti savanna (Kwahu Afram Plains South 176 ha, Asante Akim North 114, Sekyere Afram Plains North 96,
Sekyere Central 88, Mampong 75) and the coastal plain around Kasoa, Weija, Winneba and Gomoa. Of the 40
largest patches it drops 4: the two that look like farm or plantation blocks (60 ha Asante Akim North,
the site's lead picture until now, and 48 ha Sekyere Central) and two coastal ones. Of the 20 early-2025
30NYN patches (s20) it keeps 5, including the one that showed mining, and drops 15 of the 19 that did
not. Pipeline method 2026.10.3 counts only patches whose representative point is in the zone
(`pipeline/forest_zone.geojson`, made by `spike/forest_zone.py`, simplified to about 100 m, 9 KB).

## 22. Small, recent patches inside the forest zone (2026-10-25)

`spike/recent_check.py`: of the 141 active patches under 3 ha first seen since 26 Apr 2026 (inside the
forest zone, 23 Oct snapshot), a random 20 (seed 13), each before (the clearest picture in the 15 months
before first seen) and now. Sheets in `pipeline/out/checks/recent-small/`. Judged by eye at the centre
of each 1.6 km picture, where a 1 to 3 ha patch is a small square.

- **Signs of mining, 8:** yellow and pale pits, ponds or a muddy river channel at the patch (2 and 11
  Abomosu, 5 Bopa, 8 Kwawu, 20 Enchi), and a band of pits and ponds along a valley (7 and 14 Akim Oda,
  the same band, and 16 Manso).
- **A long cleared band, mining or road works, 3:** an orange band of uneven width through forest
  (13 and 15 Ekoso, the same band) and a straight pale band (10 Kuntanase). They could be river-channel
  mining or a new road.
- **Farm blocks, 4:** square field blocks at Agogo (4, 6), Achiase (17) and a Lake Volta peninsula at
  Sempoakurom (9). Agogo and Sempoakurom are at the north-east edge of the forest zone.
- **Cannot tell, 5:** no clear picture since first seen (1, 18, 19), or nothing visible at the centre
  (3, 12).

**Reading:** for small, recent patches the share with signs of mining is 8 of 20 for sure and at most
11 of 20, far below the 104 of 117 for the largest and a random draw of all patches (s12, s15). These
patches are 141 of 5,889 and a small part of the area, so the headline area is barely affected, but
the site must not present "newest" patches as mining, and any published mining share must say which
patches it covers. The forest zone still lets some farm land in at its north-east edge (Asante Akim
North and the Lake Volta shore). Next: an area-weighted, season-aware random check across all tiles
before any share is published.

## 23. Water plants on the live tiles (2026-10-25)

`spike/water_live.py` repeats s16 on the live data (six tiles, forest zone, 23 Oct snapshot: 5,889
patches, 15,964 ha) and on the 15 southern tiles with the forest zone applied (6,886 patches, 18,894 ha).

| Plant | River | Live six tiles | 15 tiles, forest zone |
|---|---|---|---|
| Daboase | Pra | **8,946 ha (56% of live)** | 9,025 ha |
| Weija | Densu | 214 ha | 217 ha |
| Kwanyako | Ayensu | 146 ha | 146 ha |
| Barekese | Offin | 125 ha | 125 ha |
| Owabi | Owabi | 3 ha | 3 ha |

**Reading:** the six live tiles hold almost all the clearing upstream of every plant, so the water
figures can be published from the live data. More than half of all the clearing the site counts drains
past Daboase. The forest zone dropped nothing upstream of Daboase. The Pra basin upstream of Daboase
(HydroBASINS, simplified to 500 m, 6.5 KB) is written to `pipeline/out/water/pra_basin.geojson` for the
home page map. Before publishing, the figure should come from the weekly run, not this spike.

## 24. Trend inside the forest zone (2026-10-25)

Method 2026.10.3 backfill, six tiles, 51 minutes. Rolling 12-month totals to the 22nd: 15,524 ha (Jan 2024),
a peak of 25,693 ha (Dec 2024), 23,686 ha (Oct 2025), 17,341 ha (May 2026, the latest settled point).
May to May: 20,441 to 17,341 ha, 15% lower. The swing is smaller than before the zone (s18) but the
late-2024 peak and the fall after it have not been checked by eye, so the site still prints no direction.
To do before any trend sentence: an eye check of patches that entered and left the window around the peak.

## 25. How old are Google's pictures of our places? (2026-10-26)

Google Earth web, opened with the site's link for the lead place and five of the largest, picture date from
the status bar (screenshots in `.playwright-mcp/earth-*.png`, not committed).

| Place | Google Earth picture | First seen by us |
|---|---|---|
| Kibi (48 ha) | 17 Dec 2024 | 24 Oct 2025 |
| Obuasi (124 ha) | 28 Dec 2022 | 3 Nov 2025 |
| Kunso (46 ha) | 9 Jan 2026 | 14 Nov 2025 |
| Kunso (41 ha) | 13 Dec 2025 | 14 Nov 2025 |
| Babianiha (38 ha) | 28 Dec 2024 | 25 Oct 2025 |
| Sompre (38 ha) | 12 Feb 2026 | 27 Oct 2025 |

**Reading:** for 3 of 6, Google's picture was taken before the clearing began, one almost four years before.
At Kibi it shows standing forest where our 22 Oct 2026 picture shows 48 ha cleared. So the note beside the
Google links ("can be years older, so they may show forest where the land has since been cleared") is right,
and Google pictures must stay a close-up aid, never the evidence.

## 26. What share of the cleared AREA is mining? Area-weighted, season-split random check (2026-10-26)

`spike/share_check.py` (seed 26): 40 active patches from the 23 Oct 2026 snapshot (six tiles, forest zone),
drawn with chance proportional to hectares, so the share that shows mining estimates the share of cleared
area. 20 first seen in the dry season (Nov to Mar: 5,070 patches, 13,527 ha, 85% of the area) and 20 in the
wet season (819 patches, 2,436 ha, 15%). Sheets in `pipeline/out/checks/share/`. Judged by Claude at the
centre of each 1.6 km picture.

| | Signs of mining | Farm fields | Road or long strip | Other or cannot tell |
|---|---|---|---|---|
| Dry season | 17 | 1 (20 Owinso) | 0 | 2 (11 Nkaseim red laterite cut with a camp, 12 Jacobu edge of town) |
| Wet season | 13 | 3 (24 Agogo, 27 Breman Brakwa, 36 Ntotroso) | 3 (22 Akwatia new road, 23 Manso and 37 Asamankese orange bands) | 1 (39 Kasapin, cloud) |

Mining includes three inside the large licensed mine near Ntotroso and Kyekyewere (14, 34, 35).

**Reading:** weighted by area, 0.85 x 17/20 + 0.15 x 13/20 = **about 82% of the cleared area shows signs
of mining**, with a rough 95% range of 68% to 96% (40 patches). It is lower in the wet season, when more
of the new clearing is farm blocks and long orange bands (road works or river-channel mining). This agrees
with the earlier 104 of 117 (s12, s15), which leaned on large patches, and with s22, where small new
patches were less often mining. A publishable form: "about 4 in 5 hectares of the cleared land showed signs
of mining in a random check". Still Claude's judgement only; Philip's one-time check is the second opinion.

## 27. An automatic "mining signs" mark, without machine learning (2026-10-27)

Friends asked which places are probably galamsey. Licence alone is not enough: in the s26 sample, cleared land
with no licence to mine showed mining in 22 of 32 patches (69%), 14 of 17 at 3 ha or more. So we tested plain
measurements from one clear Sentinel-2 scene after each patch was first seen (`spike/signs_features.py`):
bare ground (NDVI < 0.3), a bare-soil index, open water at or within 60 m of the patch (MNDWI > 0), how green
it is now, and shape (elongation, compactness).

**Labelled patches:** 122 judged by eye (s22, s26, and per-patch verdicts read again from the s15 tile sheets
for 30NXN, 30NYM, 30NYN, 30NWN; unclear ones left out). 108 could be measured: 94 mining, 14 not (five
northern farms now outside the forest zone have no outline; a few had no clear scene).

**Stage 1 (`spike/signs_rule.py`, 200 random half splits, thresholds tuned on one half, scored on the other):**
the best combined rule (green now <= 0.2) gave held-out precision of about 90% at the median but 81% at the
10th percentile, barely better than marking everything (87%). It fails the 9-in-10 bar.

**What stood out:** all 14 non-mining patches (farm blocks, a housing layout, earthworks and a building site by
the Accra-Kumasi highway, a laterite cut) had no open water at all. "Any open water at or within 60 m" marked
75 patches, all 75 mining (recall 80%). Because this rule was noticed after looking, it needs a fresh test:
30 new random patches with no licence to mine, judged blind before the water readings are opened
(`spike/signs_holdout.py`, seed 31). Risks to watch: farms beside open rivers, and patches next to someone
else's ponds. Result below.

**Blind batch 1 (2026-10-28):** 30 random active patches with no licence to mine (pool 5,056), judged from the
sheets and written to `verdicts.json` before the readings were opened: 23 mining, 3 not (a quarry or building
site by the coastal highway, two farm blocks), 4 unclear. 29 could be measured. The rule marked 25: 22 mining,
1 not (a neat block in forest, water 0.031), 2 unclear. It marked every measured mining patch (22 of 22) and
left out the quarry, one farm and two unclear patches.
Precision is 22 of 25 (88%) if unclear counts against the rule, 22 of 23 (96%) if unclear is left out. The bar
did not say how to count unclear, so this batch is **not a pass**: it sits just under 9 in 10 on the strict count.
**Batch 2, fixed before it runs:** same rule (any MNDWI > 0 at or within 60 m), unchanged; 30 more random
patches, none from batch 1 or the labels (seed 32); unclear counts against the rule; pass if, pooled over both
batches, at least 9 in 10 marked patches show mining. If it fails, no mark ships.

**Blind batch 2 (2026-10-28, seed 32, judged and saved before unsealing):** 25 mining, 2 not (a straight line cut,
greening farmland), 3 unclear. All 30 measured. The rule marked 27: 24 mining, 3 unclear; it left out both
non-mining patches and missed one mining patch (water 0.0).
**Pooled over both blind batches: 46 of 52 marked patches showed mining (88%), recall 46 of 47.** Under the rule
fixed before batch 2, that is a **fail**: no "mining signs" mark ships. What it does show: of the 6 marked
patches that were not clear mining, only 1 was clearly something else; 5 were unclear from 10 m pictures. The
open-water reading separates clear mining from clear farms and roads well, but not well enough on the pictures
we can judge to put a per-place label on the site.

## 28. Can the "Likely galamsey" check be sharpened? Blind batch 3 (2026-10-29)

**Why:** in batches 1 and 2, five of the six marked patches that were not clear mining were unclear in a single
before/now pair at 10 m, not clearly something else. So the weak spot is judging, and maybe one-scene noise.

**Fixed before any sheet is looked at** (`spike/signs_s28.py`, seed 33): 40 random active patches with no
licence to mine, none from the labels or batches 1 and 2. Each sheet shows four dates (before, soon after first
seen, halfway, latest) so pits that stay open and farms that green up again are easier to tell apart. Verdicts
(mining, not, unclear) go to `verdicts.json` before the readings are opened. Up to three clear scenes are measured
per patch, each with the share of open water (MNDWI > 0) inside the patch and within 60 m.
- **R0**, the rule on the site: water within 60 m in the clearest scene.
- **R1**: water within 60 m in at least 2 of the clear scenes (with one clear scene, that scene decides).
- **R2**: water inside the patch itself in the clearest scene.

Scoring: precision = mining among marked, unclear counts against the rule; recall = mining patches marked, out of
all patches judged mining and measured. A variant replaces R0 only if its precision is higher and it keeps at least
9 in 10 of the mining patches R0 marks. River masking is not tried: galamsey works along rivers, so masking them
would hide real mining. Result below.

**Result (2026-10-29, verdicts saved before unsealing):** 31 mining, 2 not (a farm that greened up again, neat
rectangular farm blocks in forest), 7 unclear. Many sheets lack one or more of the four dates, mostly the halfway
picture in the rainy season, and three patches had only one picture, which accounts for most of the unclear verdicts.
38 of 40 could be measured.

| Rule | Marked | Mining | Precision (unclear counts against) | Mining patches marked |
|---|---|---|---|---|
| R0, water within 60 m, clearest scene | 29 | 26 | 90% | 26 of 29 |
| R1, water within 60 m in 2 of the clear scenes | 30 | 27 | 90% | 27 of 29 |
| R2, water inside the patch, clearest scene | 22 | 21 | 95% | 21 of 29 |

R1's precision is not higher than R0's, so it does not replace it. R2 is more precise but keeps only 21 of the 26
mining patches R0 marks (81%, under the 9 in 10 needed), so it does not replace it either. **R0 stays as it is.**
Every patch marked in this batch that was not judged mining was unclear, not clearly something else; both clear farms
were left out. Pooled over all three blind batches, 72 of 81 marked patches showed mining (89%), with unclear
counting against the rule. The guess stays worded as a guess.

## 29. Are we covering where galamsey is? Two southern areas added (2026-10-29)

The six areas switched on were each checked by eye, but never against where galamsey is reported. Our southern
edge was 5.33 N, and Tarkwa (5.30 N) sat just outside. A 2018 study of 11 Western Region districts
(`western-region-galamsey-2018`) found the most galamsey sites in Tarkwa Nsuaem, then Amenfi East and Prestea
Huni-Valley. The Forestry Commission's satellite study of forest reserves (`forestry-commission-reserves-2024`)
puts most of the damage in Ashanti, Western North and Western. So the south strip down to the coast was the gap.

`uv run python -m tracker.check_tile <tile>` (20 random patches, half of at least 3 ha, seed 7), judged by eye:

| Tile | Area | Showed mining | Not mining |
|---|---|---|---|
| 30NXL | Tarkwa Nsuaem, Wassa East, Mpohor, coast to Cape Coast | 13 of 19 | 2 farm blocks, road works, a building site by the highway, an industrial site near Takoradi (1 no pair) |
| 30NWL | Prestea Huni-Valley, Ellembelle, Nzema East, Ahanta West | 17 of 19 | 2 farm blocks (1 no pair) |

30NXL is the lowest of any area (68%): near the coast, building sites and industry clear land too. It is switched
on anyway, because it holds Tarkwa Nsuaem, the district with the most galamsey sites in the study above, and leaving
it out would hide more mining than including it adds noise. Pooled over all eight areas: 134 of 155 (86%).

Not added: the savanna north (Upper East around Talensi and the Tilli forest, Upper West, Savannah, Bono). Galamsey
is reported there, but the forest-zone mask leaves savanna out because, when checked (s21), most savanna clearing
was farms and fire. Adding it needs its own test of whether DIST-ALERT can tell mining from farm and fire there.

## 30. Radar alerts (OPERA DIST-ALERT-S1): do they add mining the optical alerts miss? (2026-11-07)

NASA released DIST-ALERT-S1 to production on 27 Oct 2026 (ASF DAAC, collection `OPERA_L3_DIST-ALERT-S1_V1`,
C4090131664-ASF). It is the Sentinel-1 radar twin of our source: same MGRS tiles, 30 m, same status codes
(`dist_s1/constants.py`: 6 = confirmed high-confidence, 8 = confirmed high finished, 255 no data) and the same
day count from 2020-12-31 in GEN-DIST-DATE. Radar sees through cloud. On 7 Nov the archive over the belt holds
only January to February 2026 (274 granules, backfill under way), so the test uses the latest radar granule per
tile up to 28 Feb 2026 and the optical granule nearest the same day. February is the dry season, so this tests
whether radar patches are mining, not yet how much earlier radar is in the rains.

**Written before looking (pre-registered):**
- Same patch rule as the weekly run: confirmed heavy loss (6 or 8) first seen in the 365 days before the granule,
  8-connected, at least 1 ha, inside the forest zone, tile duplicates removed. Eight enabled tiles.
- Compare with the optical patches of the same day: radar-only (no overlap with any optical patch), shared,
  optical-only. Report counts and hectares.
- Blind eye check: 20 random radar-only patches (seed 30), before/after sheets with the existing chips code,
  judged before reading their numbers. Unclear counts against.
- Pass: at least 15 of 20 show mining (about the share of the current map, s26: about 4 in 5 by area). Then
  radar becomes a second source in a build plan. Fail: radar stays out, and the result is logged.
- If the radar product's first-seen dates all start on its production start (no history before Jan 2026), the
  365-day window is cut short; say so and judge on what it holds.

## 31. Dredges on rivers from Sentinel-1 bright points (2026-11-07)

Galamsey dredges (chanfang) work on the rivers and clear no land, so the land-clearing method cannot see them.
Published work finds river dredges in Sentinel-1 as bright points on dark water (Alessi, Chirico, Millones 2023,
Madeira River, a local detector worked best; Pereira 2024, CFAR, F1 0.76 to 0.86). Data, free and without an
account: Microsoft Planetary Computer `sentinel-1-rtc` (10 m, terrain corrected, VV and VH, Sentinel-1C and 1D,
a pass every few days) and `jrc-gsw` (surface water occurrence 1984-2021, 30 m) for the river mask.

**Written before looking (pre-registered):**
- River mask: JRC occurrence of at least 50%, shrunk 20 m from the banks so bank trees and pits are left out.
  CHANGED before any detection was seen: JRC hardly sees these rivers (the Offin at Dunkwa has no pixel at 50%;
  brown water and 30 m pixels on a 50 m river). Instead: pixels whose median VV over 10 passes is below -16 dB
  (water is dark to radar), within 150 m of an OpenStreetMap waterway=river line, shrunk 20 m.
  Test stretches: the Offin around Dunkwa, the Pra from Twifo Praso to Daboase, the Ankobra near Prestea and
  the Birim near Kibi (all named in news reports of dredging), plus one control stretch with no reported dredging
  if one can be found in the belt.
- Detector: on every pass in the last 90 days, a pixel inside the mask is bright if VV is at least 10 dB above
  the mean (in dB) of the mask pixels within 300 m (a mean, because a masked median over every pixel is too slow). Objects of 1 to 30 pixels. A spot bright on more than half the
  passes is fixed (a bridge, rocks, a sandbar) and dropped.
- Truth: a Sentinel-2 picture within 3 days of the radar pass. A detection counts as a boat or platform if a
  bright object or the head of a brown plume sits at the spot. Unclear (cloud, no picture) counts against.
- Pass: at least 8 of a random 10 detections are boats or platforms, and detections are found on most of the
  stretches named in the news. Fail on either: no river layer, logged.

**Result (s30): FAILS.** `spike/radar_alerts.py`, latest radar granule per tile 25-26 Feb 2026, optical 26-27 Feb.
Seven tiles had both (30NYM had no radar granule yet).

| | Patches | Hectares | Not touching the other source |
|---|---|---|---|
| Radar (DIST-ALERT-S1) | 14,137 | 66,174 | 12,028 patches, 52,015 ha |
| Optical (DIST-ALERT-HLS) | 4,058 | 10,744 | 1,781 patches, 3,404 ha |

Area in both: 5,406 ha, half of the optical area. Radar's first-seen dates all start on 2 Jan 2026 (its
production start), so its "12 months" hold only two months, yet it flags six times the optical area.

Blind eye check of 20 random radar-only patches (sheets `pipeline/out/checks/radar/sheet-*.png`), judged before
reading their numbers: **4 of 20 showed mining** (all four inside existing mining ground, two partly under cloud).
The rest: 5 inside towns (roofs and streets, no clearing), 5 farm or burnt land in the dry season, 6 forest or
farmland with no visible change, 1 at the edge of old mining under cloud (unclear, counted against). Far below 15.

Reading: radar change in the dry season is mostly not land clearing (buildings, harvest and fire, soil drying).
The radar alerts stay out. Not tested, because the archive does not reach the rains yet: whether radar flags the
SAME patches as the optical alerts weeks earlier in the rainy season. Worth one look once the archive covers
June to October 2026 (radar as a confirmation of optical patches, never as a source of its own).

## 33. Cleared land inside forest reserves (2026-11-07)

Outlines: WDPA (UNEP-WCMC and IUCN, Protected Planet), Ghana download of Nov 2026: 290 areas, 264 of them Forest
Reserves. OpenStreetMap has only about 70 Ghana forest reserves, and data.gov.gh (2010 shapefile) did not answer.
WDPA terms allow non-commercial use with credit and do not allow passing on the outlines themselves, so the site
could state totals and "inside X Forest Reserve" with credit, not offer the outlines for download.

Overlay of the current 6,650 patches (weekly run of 2 Nov) with forest reserves, national parks, resource
reserves, wildlife sanctuaries and the strict nature reserve:
- 429 patches touch a reserve; 1,076 ha of the 18,027 ha (6%) lies inside one, in 76 reserves.
- By licence on the land: no licence 801 ha, prospecting only 5 ha (806 ha with no licence to mine), large-scale
  lease 270 ha, small-scale 0.
- Most: Subri River 110 ha, Bonsa River 70, Upper Wassaw 57, Goa Shelterbelt 52, Oda River 51, Asenanyo River 47,
  Anhwiaso East 46, Tano Ofin Extension 44, South Fomangsu 41, Tano Suraw Extension 35.
Not yet done: an eye check that the WDPA outlines (many from the 1930s to 1950s) sit where the reserves are on the
ground. The figure is a sharper fact, not a new sign: it adds nothing the satellites did not already find.

## 36. The water at the five plants, in pictures (2026-11-07)

`spike/plants.py`: the clearest Sentinel-2 picture of each month for 24 months plus the 2016-17 and 2017-18 dry
seasons, 3 km across each plant (`pipeline/out/checks/plants/*.png`).
- Daboase (Pra): only 5 usable pictures (cloud). The Pra is yellow-brown in every one, 2017 included. Strong
  as "this is the water the plant takes in", but shows no change to point at.
- Weija (Densu reservoir): colour varies from dark to green (algae) to a pale plume (Jan 2018); no simple story.
- Barekese and Owabi: reservoirs dark or weedy green, never brown in these pictures.
- **Kwanyako: the plant point is wrong.** `PLANTS` in spike/water.py (and so pipeline/water_plants.geojson, the
  site's water map marker and Kwanyako's upstream area) uses 5.3675 N, 0.6190 W, which is by Winneba near the
  coast. Kwanyako (Agona East) is at 5.598 N, 0.634 W, where the picture shows the Ayensu held back as a brown
  pool beside the town: the headworks. The upstream area is therefore drawn about 25 km too far downstream.
  To fix on master (needs Philip's yes): move the point, rebuild the catchment, check the upstream hectares.
Reading: a month-by-month strip at one spot shows little change and is cloud-limited in the rains. The pictures
work better as the last stop of a walk down the river (s35) than as a strip of their own.
- Mask check before any detection was judged (median of 3 passes): the Offin through Dunkwa is NOT dark to
  radar (median -10 dB within 30 m of the centreline; water is about -20). At about 50 m wide, each 10 m pixel
  mixes water, banks and trees. The mask kept 245 pixels, so the pilot there (3 detections) says nothing either
  way. The Pra at Twifo Praso is darker (median -15 dB within 30 m, 52 ha below -16 dB) but only 6 to 8 pixels
  wide, and shrinking by 20 m removes most of it. CHANGED: shrink by 10 m (1 pixel), pilot moved to the Pra at
  Twifo Praso (-1.58, 5.55 to -1.52, 5.66).
- Pra pilot, 9 Aug to 7 Nov 2026: river mask 4,552 pixels (46 ha). 18 of 38 passes failed to download (DNS
  errors on this link). 39 detections on 11 passes, all in August and September, bunched at a few spots
  (13 within 400 m of 5.559 N, 1.568 W; 4 at 5.616 N, 1.546 W, near the Twifo Praso bridge). No Sentinel-2
  picture within 3 days of any of the 10 sampled detections: the rains. By the rule this is 0 of 10, but it
  measures the clouds, not the detector. So, s31b, same detector, same stretch, dry season (1 Dec 2025 to
  28 Feb 2026), reads retried; same pass bar.
- s31b, 1 Dec 2025 to 28 Feb 2026: 29 passes, river mask 5,015 pixels, 51 detections on 21 passes. Again no
  usable Sentinel-2 picture within 3 days of any of the 10 sampled (harmattan haze fails the picture check, and
  Sentinel-2 passes every few days). s31c, weaker truth, written before looking: the clearest picture within
  10 days (dredges usually stay at one working site for weeks), same sample, same pass bar.

**Result (s31): FAILS, and cannot be confirmed with free pictures.** In s31c only 2 of the 10 sampled detections
had a usable Sentinel-2 picture within 10 days, and both show only brown water at the spot (sheet
`pipeline/out/checks/dredges/sheet-2026-02-28.png`). 0 of 10 confirmed. Reasons it does not work here, unlike
on the Madeira:
- The rivers are narrow. The Offin at Dunkwa (about 50 m) is not even dark to 10 m radar, and the Pra at Twifo
  Praso (60 to 80 m) is 6 to 8 pixels wide, so most "bright points" sit at the banks (trees, bank edges).
- A chanfang is about 6 by 15 m: one or two Sentinel-2 pixels. Even a clear picture cannot confirm one, so the
  detector cannot be checked with free data.
- Cloud in the rains and harmattan haze in the dry season leave few usable pictures near any radar date.
What would change this: pictures of 3 m or better for a one-time check (Planet NICFI is not reliable now,
commercial is not free), or reports from people on the river. River dredging stays a stated gap on /method.

## 34. A sharper "Likely galamsey": pond colour and pond count (2026-11-07)

Galamsey ponds are many, small and yellow-brown. Two fixed rules, scored on the three blind batches already
judged (s27 batch 1 and 2, s28 batch 3), re-reading the same scene each reading used, with no new fitting.

**Written before measuring (pre-registered):**
- Water pixels: MNDWI > 0 and not cloud, within the patch plus 60 m, as R0.
- Rule A: R0 and the median red / green reflectance of those water pixels is at least 1.0 (yellow-brown water;
  clear or dark natural water reflects more green than red).
- Rule B: R0 and at least 3 separate ponds (8-connected groups of 2 or more water pixels).
- Unclear verdicts count against. Adopt a rule only if its precision rises above R0's on these patches and it
  keeps at least 9 in 10 of the mining patches R0 marks (same bar as s28). Patches that have since left the map
  (no outline) are dropped and counted.

**s33 outline check:** the six reserves with the most clearing, outlines drawn on the clearest picture of the last
dry season (`pipeline/out/checks/reserves-sheet.png`). At the scale of kilometres they sit right: Subri River and
Bonsa River patches lie well inside closed forest, Upper Wassaw's mining runs inside its edge. But the edges are
straight survey lines that follow nothing visible, and at Goa Shelterbelt, Oda River and Asenanyo River mining
ground runs across them. So "inside X Forest Reserve" is only safe for a patch lying mostly more than 200 m inside
the outline, and totals should read "about". Good enough for a sentence and a total, not for a per-patch claim at
the edge.

**Result (s34): neither rule is adopted; R0 stays.** `spike/signs_s34.py`, 97 judged patches with a reading
(3 since left the map, 6 could not be re-read on this link), 73 marked by R0:

| Rule | Marked | Showed mining | Precision | Mining kept of R0's 66 |
|---|---|---|---|---|
| R0, any water within 60 m | 73 | 66 | 90% | 66 |
| A, R0 and yellow-brown water (red/green at least 1.0) | 70 | 63 | 90% | 63 (95%) |
| B, R0 and 3 or more ponds | 35 | 33 | 94% | 33 (50%) |

A does not raise precision: nearly all water near these patches is yellow-brown (median red/green 1.12 on mining
patches), the 7 non-mining marks included. B is more precise but drops half the mining. All 7 wrong marks were
judged unclear or (once) not mining, and their water looks like the rest, so a picture-based rule cannot separate
them. The label stays as it is, worded as a guess.

## Summary of the 7 Nov research (s30 to s36)
- Radar alerts (s30): fail, 4 of 20 radar-only patches were mining. Look again when the archive reaches the rains.
- River dredges (s31): fail with free data, rivers too narrow for 10 m radar, dredges 1 to 2 pixels.
- Forest reserves (s33): works as a sharper fact: about 1,080 ha in 76 reserves, 806 ha with no licence to mine;
  edges uncertain, so only patches well inside, and "about" totals.
- Sharper Likely galamsey (s34): no rule beats the current one.
- River strip (s35): prototype built, stitched from 2.5 km pieces; shows bank mining appearing between 2017 and 2026.
- Water plants in pictures (s36): little change at any one spot; Kwanyako point fixed on master.
- Not tried: s32 (where brown water starts), dropped with s31.

## 37. Was the Pra a different colour before the boom? Landsat 1986-2003 (2026-11-07)

Philip: in the river strip the river looks the same in 2016-18 and 2026, because it was already brown before
Sentinel-2. Landsat 7 (to May 2003, before its scan fault) and Landsat 5 (from 1984) reach back before the boom,
free on Planetary Computer (`landsat-c2-l2`). At 30 m the Pra (60 to 150 m) is 2 to 5 pixels wide: colour reads,
detail does not.

**Written before looking (pre-registered):** 5 points along the Pra from Twifo Praso to Daboase (km 0, 20, 35, 50,
67 of the strip course). For each, the 2 clearest Landsat 7 dry-season scenes (Nov to Mar, 1999-2003) and the
clearest Landsat 5 scene of 1986-1991 if one exists, true colour, 3 km across, beside the newest clear Sentinel-2
picture. Pass: at 4 of 5 points the river is visibly dark or green-grey (not yellow-brown) in at least 2 old scenes
and yellow-brown now. Fail: no third row for the strip.
- First sheet (`pipeline/out/checks/preboom/sheet.png`) cannot be judged: the 1986 Landsat 5 crops are washed out
  by haze under the fixed stretch, and the Landsat 7 scenes picked by scene cloud cover are cloudy over our crops.
  CHANGED before judging: scenes chosen by the cloud share inside each crop (Landsat QA_PIXEL cloud and shadow
  bits), the 2 clearest crops per point from Landsat 5 and 7 in 1984 to 2011 (Landsat 7 only before June 2003),
  any month, each crop stretched on its own 2nd to 98th percentile (the judgement compares the river with the land
  in the same picture, so a per-crop stretch is fair). Same pass bar.

**Result (s37): FAILS.** Second sheet: the clearest crops are Landsat 5 on 29 Dec 1986 and 2 Sep 1984 (the 1984
scene is unusable: cloud and stripes that Landsat 5's QA layer marks as clear). On 29 Dec 1986 the Pra is the
brightest thing in every crop, brighter than the forest in all three colours, which clear water never is: it was
already carrying sediment, and at km 67 it reads yellowish. So at 30 m the satellites do not show a clear river
that later turned brown. The strip is dropped (Philip: the river is the main character and it does not change).

## 38. Watch the clearing spread, from NASA's own dates (2026-11-07)

`spike/spread.py <id>`: DIST-ALERT-HLS readings every 3 months from March 2023 (the archive starts in January
2023) over a 2.4 km square; each 30 m cell keeps its earliest confirmed heavy-loss day (status 6 or 8). Cells are
drawn as their day passes over the clearest Sentinel-2 picture from before the first day, then the clip crossfades to
the newest clear picture. Tried on the home page's lead place (85 ha, 9 km from Kunso) and one near Kibi (48 ha).
- Kunso: 2,197 cells, about 198 ha in the square, from small spots in 2023 to one large field by May 2026. Kibi:
  about 132 ha, spreading south through 2025. In both, the last frame matches the bare ground in the newest picture.
- Cells dated in January 2023 include land already cleared when the archive began, so captions say "since early
  2023". The 2.4 km square shows neighbours' clearing too, so totals say "in this picture".
- Outputs: 16 s silent MP4 (550 KB) and GIF (3.6 MB), and a web player (pick a place, Play/Pause, a date slider,
  "Show the picture from now"). Pacing per the motion guide: caption hold, 6 s of spread at even steps in time,
  1.2 s hold, 400 ms crossfade, closing hold.
Verdict: works, and the thing the reader watches changes. Candidate for place pages and weekly clips.
- Philip (7 Nov): why pink, not how clearings are usually noticed? Changed: each 30 m square switches from the
  picture before to the picture now on the day NASA saw it cleared (edges softened by about a third of a square),
  so the forest turns to bare orange ground the way it looks from above. Captions say the ground is "as it looks
  now" (a square cleared in 2024 shows its 2026 look). Pink stays as a toggle in the player and as clip-pink.mp4.
- Philip (7 Nov) liked it but it did not move him: the clip ends on the same after picture the site already shows,
  and squares turning brown read like a progress bar. NOT SHIPPED. Kept: the per-cell first dates suggest a plainer
  fact, how much a place grew recently (spike s39).

## 39. "Still growing": land added to a place recently (2026-11-07)

Idea from s38: every DIST-ALERT pixel carries its first-seen day, so the weekly granule alone can say how much of
a place was added recently. A place page would say "About N hectares were added between <date> and <date>".
NASA confirms late (s13), so the window must stop well before the data date.

**Pre-registered before looking (spike/growing.py):**
- Window for a reading taken on day T: pixels first seen from T-150 to T-60 days (confirmed heavy loss, status 6
  or 8), inside the forest zone, in the eight enabled tiles.
- Lag test: five reading days T = 1 Jul 2025, 1 Oct 2025, 1 Jan 2026, 1 Apr 2026, 1 Jul 2026. For each, hectares
  in its window counted from the granules on T (what the site would say) and from the granules on T+120 days
  (the settled count, still inside the product's year). Ratio = early / settled.
  Pass: mean ratio at least 0.8, AND the 1 Oct 2025 window (June to August, rainy) at least 0.8 on its own.
- Eye check: places in today's index with N >= 2 ha in today's window, in seeded random order (seed 39).
  Picture before the window (clearest in the 120 days before it starts) and after it (clearest from its end to
  today), 1.2 km crops. A place with no clear pair is skipped for the next one, until 10 are judged.
  Pass: at least 8 of 10 show new bare ground or ponds next to the old clearing.
- Both must pass to build it. Either failing: logged, not built.

**Result (s39): FAILS.** Hectares first seen in each window, counted on T and on T+120 days:

| Read on T | Window | On T | On T+120 | Ratio |
|---|---|---|---|---|
| 1 Jul 2025 | Feb to May 2025 | 23,383 | 23,749 | 0.99 |
| 1 Oct 2025 | May to Aug 2025 (rainy) | 1,322 | 3,702 | 0.36 |
| 1 Jan 2026 | Aug to Nov 2025 | 4,753 | 3,919 | 1.21 |
| 1 Apr 2026 | Nov 2025 to Jan 2026 | 9,171 | 12,122 | 0.76 |
| 1 Jul 2026 | Feb to May 2026 | 24,109 | 25,388 | 0.95 |

The mean is 0.85, but the rainy window reaches only 0.36: in the rainy months the line would say about a third of
what NASA later confirms. One window went down (1.21): pixels also leave the product or change date, so the count
is not even one-way. Today's window (June to August 2026) gives only 9 places with 2 ha or more. The eye sheet was
made but not judged, since the lag test already fails. Not built. A season-aware wording ("may rise as NASA
confirms more") would be honest but says little for half the year.

## 40. Change over years: one picture a year, then four pictures (2026-12-27)

**One picture a year (spike/years*.py).** Sentinel-2, dry season, 8 squares of 5 km, 2016 to 2026. Bar set before
looking: at least 6 of 8 squares show mining growing over three or more pictures, with no more than 2 years missing.
Met: 8 of 8, 85 of 88 pictures. NOT SHIPPED all the same: Philip saw no clear change from one year to the next. The
steps are too small, and the choice favoured places already mined before 2018.

**Four pictures about three years apart (spike/thennow_*.py, now pipeline/tracker/spread.py).** The rule was fixed on
8 squares and then run unchanged on 12 new ones. Bright ground = red over 120 once the forest is evened to one green.
A place passes with at most 5% bright at first, at least 12% now, no step down of more than 3 points, at least 15 ha
Likely galamsey, at most 25% of our patches there not Likely galamsey, and no mining lease touching the square.
- 4 of the first 8 passed and 2 of the 12 new ones. It turned down the weak ones the eye had, and some fair ones.
- The Sentinel-2 class map cannot be trusted for 2017 to 2020: some 2020 maps call a whole square bare, and 2017 and
  2018 maps miss white cloud. So each photo is judged from the photo: haze over 55 is refused, and white over 1% is
  refused in the first three pictures unless the latest has as much (mine sand stays, cloud goes).
- The latest picture must be of the latest season if it has a usable one (haze to 55, white to 1%). At first a clearer
  one a year old could win, which happened to 13 of the 48 squares. Taking any haze-free one instead let cloud in,
  and cloud counts as bright ground, so the white limit holds here too.
- Full run: 2,229 squares possible, 48 tried, 10 passed. All sets were looked at, and all show bare ground spreading.
  Weakest: Adansi Akrofuom, which had some mining in 2017.
- The places are picked for the most change, so they are not typical, and the site says so. No reason is given
  for any change, and no hectare figures are given for past years, because those were not measured.

## 41. News reports: can a program say what happened, and where? (2026-12-28)

Rule: apps/site/src/lib/reports.mjs, on the headline and summary of galamsey stories from Citi Newsroom and MyJoyOnline.
Judged by one reader (Claude), on stories not read before, with the mark set before looking.
- **Naming the town: failed.** 16 of 20 clearly right, 19 needed. Many towns share a name. The site names no towns. The posting
  studio does, with a stricter rule: the story must also name the town's district, or its region if no other place has the name.
- **What happened and where: failed.** 19 of 20, then 17 or 18 of 20, then at best 37 of 40 with 38 needed. The place was nearly
  always right, what happened was not ("river bodies" read as deaths). NOT SHIPPED.
- **Only the place: passed.** 39 of 40, or 38 when strict, with 38 needed. The wrong one was a killing near a mine that was not about
  mining. Since then a death or an attack counts only when the headline mentions mining. The line gave the place, outlet, date and link. (The page now shows the newsroom's own headline too, see below.)
- Limits: the 40 came from 44 unread stories, so this is nearly all there were, October 2022 to October 2026. Nearly all
  are Citi's. No story from 3News passed the rule in the stories tried.
- About four or five reports a month from the four newsrooms, 54 in the 12 months to 28 December 2026.
- After the test a code review tightened the rule: only known forest reserves are named, several rivers or forests give no place, a raid
  or arrest must be about mining in the headline. One change lets stories in: "police arrested 12 miners" was wrongly read as police
  being arrested. Collected again over the same 12 months, that added one report, read against its story and right (Cape Coast,
  June 10, 2026), and the list was otherwise the same 53, less one story that is among the investigations.
- **The newsroom's own headline.** A place name alone does not say why to read a story, so each line now shows the headline word for word.
  It cannot misreport the story, because it is the newsroom's. All 54 were read: none names a person or a company. A headline
  with a title or company word in it falls back to the place. A bare name is not caught, so such a story is taken out by hand.
- **The newsrooms' pictures: passed.** Rule (pipeline/tracker/newspics.py): none when the headline says someone was hurt or killed, and none
  when an offline face finder (OpenCV, front and both profiles) finds a face, looking harder when the headline is about an arrest.
  Mark set before looking: no victim and no recognizable arrested person among those let through. On 60 unread stories 12 were let
  through, all safe. 38 were dropped for a face, about ten of them harmless, and 10 for death or injury.
- On the 54 reports 14 keep a picture, and all 14 were looked at. The finder is used by one thread at a time: shared between
  threads, it failed on five pictures.

After a code review on 28 December the list of words for a death, a cave-in or an attack was made as wide as the one that lets a story in (perish, lynched, gunmen, caves in and more). None of the 54 headlines changed side. A story or picture in `removed` is now hidden by the site itself, so it stays down when the weekly picture step fails.

## 42. Only land inside Ghana, two more areas, and pictures from cloudy days (2026-12-29)

**The border.** The forest zone file ran on into Côte d'Ivoire and Togo, about a fifth of it. On 29 December 51 places on the site,
116 ha, were in Côte d'Ivoire. The zone is now cut at Ghana's border (geoBoundaries districts), with no margin: that border is a middle 44 m
from OpenStreetMap's, and within 360 m for 95% of it. The six places less than 1 km outside were checked one by one, and all are across.
No place inside Ghana is lost. Places already published outside Ghana are removed, not kept for two years.
The district outlines do not all meet, which left 82 slivers in Ghana as a whole (up to 24 ha) and 44 in the zone (up to 14 ha). They are filled.
That adds 88 ha of counted land and no patch. A place first seen just over the border that has been counted stays when it stops growing.

**Two areas in the west.** Random patches, before and after pictures, judged by one reader (Claude), with the mark set before looking.
- Suaman (30NVM): 23 of 23 clear pairs showed mining.
- Dormaa (30NWP), west of 2.6 W: 16 of 23, a pass by one picture. The weak ones were further north (Jaman North 2 of 6, Berekum West near
  7.49 N 0 of 2). South of 7.45 N it was 14 of 15, so only that part counts. The line was drawn after seeing the results, and 15 is
  fewer than the 18 asked of a big area. It only takes ground out of an area that passed. Do not widen it without a new check.
- Sunyani, Tano North and Jaman North are not counted: they failed or were not proven.

**The same day's NASA files, old rule against new:** 7,928 patches and 24,165 ha, then 8,009 patches and 24,985 ha. 49 patches, 107 ha,
left as outside Ghana. The two new areas hold 126 patches, 883 ha that lie outside the older areas. Of those, 4 ha was in the old total,
from patches on the edge between tiles. The rest of the change is edge patches that the old tile cut short and the new one sees whole.
The site says for 90 days how much of the total lies in the added land, so it is not read as new clearing. The day comes from the
weekly run that first counted it, so the site cannot announce it early. A month that is over keeps its last record by the old rule, even when
the first run by the new one still reaches into it. The trend is counted again for every month by the new rule.

**Pictures from cloudier days.** 127 places on the site had no picture, because no day with under 30% cloud over the whole 110 km scene
gave a clear one. For those, days with 30 to 80% are now tried, with the same checks on the picture itself. On 10 random places it gave 8
pairs. All 8 were looked at: 3 had a cloud right on or beside the patch, which the check on the whole picture allows (up to 10% cloud). So this search
also asks for a clear middle: grey cloud over at most 12% of the middle half. Those 3 pictures scored 17 to 19%, the other 13 at most 8%. Tried again with this check, 2 of the 3 places got a clear
pair from other days and 1 stays without, so 7 of the 10 places gain a clear pair.

## 43. More river walks: where to start, where to stop, and what the rivers are called (2026-12-30)

**Which rivers.** Every river draining 200 km2 or more in the counted land was measured: clearing within 1 km, and pictures judged
without knowing which river they showed. Most rivers can be followed once they drain about 1,100 to 1,400 km2. Higher up they break
up or vanish under trees, unless the valley is mined. Five rivers got a walk: the Tano, Bia, Anum, Oda and Mansi. Five smaller ones,
the Mankran, Disue, Boin, Bonsa and Opon, get a line where they join, with the clearing along them. No picture walk for those.

**Where a walk starts.** Normally where the river drains 500 km2, and 200 km2 for the Densu, Ayensu and Mansi. The Oda starts at 1,500 km2.
The Tano first started at 500 km2, but its first 32 km showed only trees, so it now starts at 1,400 km2. That is also below the line where
our counting starts.
The Bia first started at 3,100 km2, but its first 24 km showed only forest, so it now starts at 3,650 km2. Only 3 places, 4 ha,
were on the part left out.

**Where a walk stops.** The Tano ends in the Tano Lagoon and the Bia at the border. The Bia's end was set where the border really is, because
the river had left the picture before the old end. On the Tano a line marks where the river
becomes the border (269 km down the picture). From there we count only Ghana's side.

**Which arm of the Tano.** The river splits about 5 km before the lagoon. The course first took the southern arm, where HydroRIVERS puts the river, and cut
across two wide loops of it. The western arm is the one OpenStreetMap names Tano River, it lies within about 100 m of the border all the way, and it is plain in the
picture of 19 December 2026. So the walk takes that arm. From 2.7657 W, 5.1063 N down it follows OpenStreetMap's line itself (`follow_from` in
rivers.json), because our course cut bends there by up to 790 m.

**The right arm at a fork.** The course normally goes up the arm that drains more land. Above 5.640 N, 2.010 W that would be the Opon (537 km2)
and not the Mansi (521 km2), and OpenStreetMap has no name there. So a river can be given a point it passes through (`via` in rivers.json).

**Names.** Three names were in doubt and were checked against GeoNames. Its point for a stream lies at the
mouth: 8 m off for the Oda, 17 m for the Bonsa, 22 m for the Ayensu, 200 m for the Anum.
- Mansi: 115 m from our river, at its mouth on the Ankobra. Two villages called Mansiso lie beside the river.
- Opon: beside the fork, on the eastern arm, with the villages Opon Valley, Oponso Kakraba and Oponsokese near it.
- Mankran: 81 m from our line, 528 m from its end at the Offin. A Sunyani thesis (UENR, 2025) says the Mankran feeds into the
  Offin basin, and Onua Online (9 October 2024) reports that people in Mankranso can no longer rely on it. The smaller stream past Okroase is the Mankrankuma, which joins it.

**The neighbours on the maps.** Côte d'Ivoire and Togo are now drawn as land, not sea, and the two lagoons at the western border as water.
Nothing is counted there.

## 44. Where galamsey is reported and we do not measure it (30 December 2026)

We searched the news for every region outside the land we count, and most districts by name, several to a search. Each source the site
cites was opened and read, and is in docs/sources.json. Finding no report for a place proves nothing.

**Reported:** Savannah, Bono East (Kintampo North, on the Black Volta), Bono north of 7.45 N, Upper West, Upper East and North East. For the Northern
Region no report names a place. NAIMOS lists it among its operational areas.

**The north.** Three ways of finding mining there were tried on 28 and 29 December and judged by eye: ground still bare in the rains, a simple model on
yearly satellite data, and another project's detections. None passed the mark set before looking, so the north stays reported and not measured.

**Share counted.** `data/covered.geojson` now holds the share of each of the 260 districts that is land we count. Under 1% is treated as not
measured. A news story from such a district, or from a region where every district is under 1%, says so. Rivers and forests never do, because
they can run through both.

## 45. The first-seen dates had drifted (30 December 2026)

**What was wrong.** NASA drops a pixel from the data about 365 days after it was first seen cleared. A patch that keeps growing stays on the
site, but its oldest pixels leave, so the earliest day the weekly run could see moved forward. On 30 December, 1,663 of the 8,009 places on the site
showed a first-seen month later than the month in their own id, which is set on the first day and never changes.

**The rule now.** A place keeps the earliest day any run has seen (`identity.match_ids`). So a patch that is still in NASA's data can have been first
seen more than 12 months ago. The hectares still count only what NASA's data holds.

**How the days came back.** Our own older published copies of the site still held the true days. The earliest day for each place
was read from them (2,908 places, in a file used once and then removed, still in the git history as `data/places/first-seen.json`). No day was estimated. A full weekly run on a copy of the live
data then gave no date later than before and 1,832 earlier. Five active places stay later than the month in their id, because no copy holds their day.

**Before pictures.** For 129 places the before picture turned out to be from the first-seen day or after it. The site does not show such a pair, and the
pictures step looks for an earlier one.
