# Pipeline

Weekly job that turns NASA and Copernicus satellite data into the numbers and images on the site.

## What it does

| Command | Output |
|---|---|
| `uv run python -m tracker.run weekly` | Finds land that lost most of its plant cover in the last 12 months (NASA OPERA DIST-ALERT, patches of at least 1 ha), checks each patch against the Minerals Commission's active licences, names it after the nearest town and district, and gives it a permanent id. Writes `data/summary/latest.json`, `data/summary/YYYY-MM.json`, `data/places/aliases.json` and `data/towns.json` (towns and villages with cleared land within 1 km). The summary also gives the clearing upstream of each water treatment plant (`water_plants.geojson`). |
| `uv run python -m tracker.run chips --limit 2000` | Makes before/after Sentinel-2 images (one 720 px WebP per side) for every active place that does not have them yet, new places first and largest first, then retakes the recent picture of places that grew. Skips any image with more than 10% cloud. Places left without a pair are then looked for in cloudier scenes, for at most half an hour a run and once a month per place. |
| `uv run python -m tracker.run signs --limit 1500` | For active places with no licence to mine (none, or prospecting only), largest first: the share of the patch and a 60 m ring around it that is open water in a clear Sentinel-2 scene (MNDWI above zero). Any open water sets `likely_galamsey`. A place with no clear scene is tried again a week later. Tested blind in the validation log, section 27. |
| `uv run python -m tracker.run trend` | Adds one point per month to `data/trend.json`: hectares cleared in the 12 months to the 22nd, by licence class. The same date every month keeps the comparison fair. NASA confirms loss weeks after first seeing it, so each point combines readings from that day and 2 and 4 months later. Each reading takes the newest file per tile from the 45 days before it. Until the last reading exists the point is marked provisional and is recomputed each run. |
| `uv run python -m tracker.run rivers` | Makes the river walks listed in `rivers.json`. Run by `rivers.yml`. `--places` only refreshes the cleared land along each river, which the weekly run does, and `--course` remakes a river's line. |
| `uv run python -m tracker.run spread` | Picks the places for the pictures over the years and makes them. Run by `spread.yml`. |

Every run updates `data/status.json`, including when it fails, so the site can say when data is late.

Files in `data/` are small and committed. Larger files (the places index with readings, patch shapes, seeds, images and the town cache) go in `pipeline/out/`. The weekly workflow carries them between runs on the `pipeline-state` GitHub release, as a dated set of files in parts of 1 GB with a list of checksums (`.github/scripts/save-release.sh` and `restore-release.sh`).

## Coverage

Only tiles listed with `"enabled": true` in `tiles.json` are processed, and only patches inside the forest zone (`forest_zone.geojson`, from RESOLVE Ecoregions 2017, cut at Ghana's border) count. A tile can have a `limit` (west, south, east, north) when only part of it passed the check, and `added`, the day it was switched on: for 90 days the site then says how much of the total lies in the added land. The land that counts is written to `data/covered.geojson`, which the map draws, with the share of each district that counts. The News page uses the shares to say which reports come from places we do not measure. Before a tile is switched on, a random sample of about 20 patches is checked by eye with before/after images, and the result is recorded in `tiles.json`. The method and its known limits are in `docs/validation/2026-10-data-spike.md`.

## Running locally

```bash
cd pipeline
uv sync --extra dev
uv run pytest
uv run python -m tracker.run weekly
```

You need a free NASA Earthdata account in `~/.netrc` (Windows: `~/_netrc`):

```
machine urs.earthdata.nasa.gov login YOUR_USERNAME password YOUR_PASSWORD
```

## The weekly run

[`weekly.yml`](../.github/workflows/weekly.yml) runs every Monday and can be started by hand. It has spare start times, because GitHub can start a job late or drop it, and a spare one stops at once when the site is already updated. A run:

1. restores the last run's working files from the `pipeline-state` release,
2. runs `weekly`, `chips`, `signs` and `trend`, refreshes the cleared land along the rivers, and collects news reports,
3. saves the working files and commits `data/`,
4. publishes the pictures, one file per place with before on the left and after on the right,
5. builds and publishes the site.

Cloudflare Pages takes at most 20,000 files per project, so place pictures are shared out over four projects, `galamsey-tracker-pictures-1` to `-4`. The river walks and the pictures over the years are on `galamsey-tracker-pictures`. Place pages and their share cards are packed about 20 to a file (`apps/site/scripts/bundle.mjs`), and a small script on Cloudflare hands out the right one, so addresses stay the same. A place leaves the site two years after its land last changed.

It needs these repository secrets: `EARTHDATA_USERNAME`, `EARTHDATA_PASSWORD`, `CLOUDFLARE_API_TOKEN` (Cloudflare Pages edit) and `CLOUDFLARE_ACCOUNT_ID`.

## Data sources and licences

- NASA OPERA DIST-ALERT-HLS (NASA open data, no limits on use)
- Copernicus Sentinel-2 via Earth Search (Copernicus open licence; images credited "Contains modified Copernicus Sentinel data" with the years of the pictures)
- Minerals Commission cadastre, ghana.revenuedev.org (used to classify licence type only; boundaries and holder names are not republished)
- geoBoundaries Ghana districts and RESOLVE Ecoregions 2017 (CC BY 4.0), OpenStreetMap places (ODbL)
