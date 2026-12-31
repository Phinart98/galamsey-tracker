# Galamsey Tracker

Satellite evidence of land cleared in Ghana's southern gold belt, updated every week, with the licence on the land.

**[galamseytracker.org](https://galamseytracker.org)**

[![Land cleared in the last 12 months, with a before and after picture. Updated every week](https://galamseytracker.org/og/home.jpg)](https://galamseytracker.org)

Every week the tracker finds land that lost its plant cover in the last 12 months. For each patch it shows the nearest town, a satellite picture from before and after, and whether the public register has a licence to mine there. The site also has a map, walks along the rivers, news reports and open data to download.

It runs by itself on free, open data. Nobody has to visit a site or file a report for a patch to appear.

## How it works

1. **Find cleared land.** NASA's [OPERA DIST-ALERT](https://lpdaac.usgs.gov/products/opera_l3_dist-alert-hls_v1v001/) marks land that has lost at least half its plant cover. Marked spots that touch and add up to at least 1 hectare become a patch.
2. **Check the licence.** Each patch is compared with the active licences in the Minerals Commission's [public register](https://ghana.revenuedev.org/). A prospecting licence allows exploring, not mining, so it counts as no licence to mine.
3. **Add pictures.** Copernicus Sentinel-2 pictures show the land before and after. Some patches have to wait for a clear day.
4. **Look for water.** Mining pits fill with water and farms rarely leave ponds. A patch with no licence to mine and open water in it or within 60 metres is labelled "Likely galamsey". That is an educated guess, not a finding.

The [method page](https://galamseytracker.org/method) explains this in full. The [validation log](docs/validation/2026-10-data-spike.md) records what was tested, including what failed, and [`docs/sources.json`](docs/sources.json) lists the source behind every public claim.

### How the parts fit together

GitHub starts each job on a timer, keeps the results, and publishes the site from them. Nobody has to press a button.

```mermaid
flowchart TB
    facts["<b>Free data and news</b><br>NASA: cleared land<br>Public register: licences<br>OpenStreetMap: towns<br>geoBoundaries: districts<br>Newsrooms: reports"]
    sentinel["<b>Free satellite pictures</b><br>Copernicus Sentinel-2"]

    weekly["<b>Every Monday</b><br>find cleared land<br>check the licence<br>add pictures<br>look for water<br>collect news"]
    slower["<b>A few times a year</b><br>rivers, every 3 months<br>change over the years,<br>every April"]

    store[("<b>Results kept on GitHub</b><br>numbers in data/<br>pictures on releases")]
    build["<b>Build and publish</b><br>results become web pages"]
    site["<b>galamseytracker.org</b><br>on Cloudflare Pages"]

    facts --> weekly
    sentinel --> weekly
    sentinel --> slower
    weekly <-->|reads and updates| store
    slower -->|saves| store
    store --> build
    build --> site
```

If an update is late, the site says so.

## What it cannot tell you

- **Who cleared the land, or why.** Farms, roads and building sites clear land too. Licence holders are never named, because a licence does not show who did the clearing.
- **What is too small or hidden.** It misses clearing under 1 hectare, land under cloud all year, and dredging on rivers, which removes no plants.
- **What happens elsewhere.** It covers ten areas of the southern forest zone, listed in [`tiles.json`](pipeline/tiles.json). Galamsey is [reported in other places too](https://galamseytracker.org/method#not-measured), but we cannot measure it reliably there yet.

## What is in this repository

| Folder | Contents |
|---|---|
| [`pipeline/`](pipeline/README.md) | The Python job that finds, checks and pictures the patches |
| `apps/site/` | The website, built with [Astro](https://astro.build/) and [MapLibre](https://maplibre.org/) |
| `data/` | Small result files, committed by the weekly run |
| `docs/` | Sources, validation log and early research |
| `spike/`, `design/` | Early experiments and mockups, kept for the record |

The jobs themselves are in [`.github/workflows/`](.github/workflows/).

## Running it yourself

You need [uv](https://docs.astral.sh/uv/), Node.js 22 and a free [NASA Earthdata](https://urs.earthdata.nasa.gov/) account. Put the account in `~/.netrc` (on Windows, `~/_netrc`):

```
machine urs.earthdata.nasa.gov login YOUR_USERNAME password YOUR_PASSWORD
```

Then find the patches, make a few pictures and start the site:

```bash
cd pipeline
uv sync --extra dev
uv run python -m tracker.run weekly
uv run python -m tracker.run chips --limit 20

cd ../apps/site
npm ci
npm run dev
```

The [pipeline README](pipeline/README.md) covers the other commands, how the weekly run publishes, and the secrets it needs.

## Contributing

Start with [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md). You can also send ideas and data to hello@galamseytracker.org. Please report security issues as described in [SECURITY.md](SECURITY.md).

## Licences

The code is [AGPL-3.0](LICENSE). Each data source has its own terms, listed on the [data page](https://galamseytracker.org/data):

- Pictures contain modified Copernicus Sentinel data.
- NASA OPERA data is open, with no limits on use.
- geoBoundaries districts and RESOLVE Ecoregions are CC BY 4.0.
- HydroSHEDS rivers are free to use with credit.
- OpenStreetMap names and the OpenFreeMap base map are under the ODbL.
- The Minerals Commission register is used only to classify each patch. Its outlines and holder names are not republished.
