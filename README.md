# Galamsey Tracker

This site uses satellites to show where land has been cleared in Ghana's southern gold belt, and whether there is a licence to mine it.

**[galamseytracker.org](https://galamseytracker.org)**

[![Land cleared in the last 12 months, with a before and after picture. Updated every week](https://galamseytracker.org/og/home.jpg)](https://galamseytracker.org)

Every week the tracker looks for land that has lost its plant cover in the last 12 months. For each patch it finds, the site gives the nearest town, shows a satellite picture from before and after the clearing, and says whether the public register has a licence to mine there. You can also explore the patches on a map, follow the rivers past the cleared land, read news reports about galamsey, and download the data.

All of this runs by itself on free, open data, so a patch appears on the site without anyone having to visit the place or file a report.

## How it works

1. The tracker starts with NASA's [OPERA DIST-ALERT](https://lpdaac.usgs.gov/products/opera_l3_dist-alert-hls_v1v001/) data, which marks land that has lost at least half its plant cover. When marked spots touch each other and add up to at least 1 hectare, they become one patch.
2. It then compares each patch with the active licences in the Minerals Commission's [public register](https://ghana.revenuedev.org/). A prospecting licence lets its holder explore but not mine, so land with only that licence counts as having no licence to mine.
3. Next it adds Copernicus Sentinel-2 pictures of the land before and after it was cleared, although some patches have to wait for a clear day before they get theirs.
4. Finally it looks for open water, because mining pits fill with water while farms rarely leave ponds behind. If a patch has no licence to mine and there is open water in it or within 60 metres of it, the site labels it "Likely galamsey", which is an educated guess and not a finding.

The [method page](https://galamseytracker.org/method) explains these steps in full. The [validation log](docs/validation/2026-10-data-spike.md) records what was tested, including what failed, and [`docs/sources.json`](docs/sources.json) lists the source behind every public claim.

### How the parts fit together

GitHub runs all the work on a timer, so nobody has to press a button. Each job keeps its results on GitHub, and the site is then built again from them. If an update is late, the site tells its visitors so.

![Free data, news reports and satellite pictures go into the jobs that GitHub runs every Monday and a few times a year. The jobs keep their results on GitHub, and the site is built from them.](docs/how-it-works.svg)

## What it cannot tell you

The satellites show that land was cleared, but they cannot show who cleared it or why, since farms, roads and building sites clear land too. The site never names licence holders for the same reason, because a licence does not show who did the clearing.

Some clearing is also too small or too well hidden to be seen. The tracker misses anything under 1 hectare and any land that stays under cloud all year, and it cannot see dredging on rivers because that removes no plants.

It covers ten areas of the southern forest zone, which are listed in [`tiles.json`](pipeline/tiles.json). Galamsey is [reported in other places too](https://galamseytracker.org/method#not-measured), but we cannot measure it reliably there yet.

## What is in this repository

| Folder | What you will find there |
|---|---|
| [`pipeline/`](pipeline/README.md) | The Python code that finds the patches, checks their licences and makes their pictures |
| `apps/site/` | The website, which is built with [Astro](https://astro.build/) and [MapLibre](https://maplibre.org/) |
| `data/` | The small result files that the weekly run saves here |
| `docs/` | The list of sources, the validation log and the early research |
| `spike/`, `design/` | The early experiments and mockups, which are kept for the record |

The jobs that GitHub runs are defined in [`.github/workflows/`](.github/workflows/).

## Running it yourself

You need [uv](https://docs.astral.sh/uv/), Node.js 22 and a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) account. The pipeline reads the account from `~/.netrc` (or `~/_netrc` on Windows), so add this line there with your own details:

```
machine urs.earthdata.nasa.gov login YOUR_USERNAME password YOUR_PASSWORD
```

You can then find the patches, make a few pictures and start the site on your computer:

```bash
cd pipeline
uv sync --extra dev
uv run python -m tracker.run weekly
uv run python -m tracker.run chips --limit 20

cd ../apps/site
npm ci
npm run dev
```

The [pipeline README](pipeline/README.md) explains the other commands, how the weekly run publishes the site, and which secrets it needs.

## Contributing

If you would like to help, start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). You can also send ideas and data to hello@galamseytracker.org. If you find a security problem, please report it in the way [SECURITY.md](SECURITY.md) describes.

## Licences

The code is under the [AGPL-3.0](LICENSE). Each data source has its own terms, which are listed on the [data page](https://galamseytracker.org/data) and summed up here:

- The pictures contain modified Copernicus Sentinel data.
- NASA's OPERA data is open and has no limits on use.
- The district borders from geoBoundaries and the forest zone from RESOLVE Ecoregions are under CC BY 4.0.
- The rivers from HydroSHEDS are free to use as long as they are credited.
- The place names from OpenStreetMap and the base map from OpenFreeMap are under the ODbL.
- The Minerals Commission's register is used only to classify each patch, so its outlines and the names of licence holders are not republished.
