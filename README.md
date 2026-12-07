# Arroway

A small static web app that rates tonight (and the next few nights) for planetary observing with a telescope in Amsterdam, and charts what you can see.

- **Night rating** (Poor / Fair / Good / Excellent) for tonight + 4 nights, with a one-line reason and an hourly cloud strip. Nights 4 and 5 are marked low confidence.
- **Night switcher** for tonight + 30 nights. Nights beyond the rated range show exact astronomy without a rating.
- **Object list** for the Moon and the seven planets. Each row is collapsed to an icon (the Moon shows its real phase) with rise / best / set times; tap it for an altitude chart from sunset to sunrise. The charts show twilight bands, the minimum altitude line and cloudy hours (hatched). Objects that never clear the minimum altitude after dusk go in a collapsed "Not visible" section.
- The minimum useful altitude is fixed at 20° (`VIEW.minAlt` in `src/rating/config.ts`), because buildings and haze hide the low sky in a city.
- Location (lat/lon, or "Use my location") is saved in `localStorage`. Times are shown in the site's time zone, which Open-Meteo provides.
- **Installable app:** it has a web app manifest, app icons and a network-first service worker, so it can be added to the home screen and opens full-screen like an app. On iPhone: open the site in Safari, tap Share, then "Add to Home Screen". On Android: Chrome menu, then "Install app". The icon source is `assets/icon.svg`; the PNGs in `public/` are rendered from it.

No backend and no API keys.

## Run locally

Needs Node 18+.

```sh
npm install
npm run dev        # http://localhost:5173
npm test           # astronomy + rating tests
npm run build      # static site in dist/
npm run preview    # serve dist/ at http://localhost:4173
```

To try it on your phone over Wi-Fi: `npm run dev -- --host`, then open the printed network URL. Geolocation only works over HTTPS or on localhost, so "Use my location" needs the deployed site.

## Deploy as a static site

### Fly.io (current setup)

Production runs on Fly.io as the app `arroway` in the `arroway` org, region `ams`. The `Dockerfile` runs the tests, builds the site, and serves `dist/` with nginx on port 8080. Machines stop when idle and start on the next request.

GitHub Actions (`.github/workflows/deploy.yml`) runs the tests and build on every pull request. On every push or merge to `main`, it deploys with `flyctl deploy --remote-only`, using the `FLY_API_TOKEN` repository secret (a deploy token from `fly tokens create deploy -a arroway`).

It runs on a single shared-cpu-1x 256 MB machine. To deploy by hand: `fly deploy --ha=false`.

### Other static hosts

`npm run build` writes everything to `dist/`. Asset paths are relative (`base: './'`), so it works from any path.

- **Netlify / Cloudflare Pages:** build command `npm run build`, output directory `dist`.
- **GitHub Pages:** push `dist/` to a `gh-pages` branch (for example `npx gh-pages -d dist`), or use a Pages workflow that runs `npm ci && npm run build` and uploads `dist`.
- **Anything else:** copy `dist/` to any static file host.

## Data sources

| What | Source | Notes |
|---|---|---|
| Positions, rise/set, twilight, Moon phase | [astronomy-engine](https://github.com/cosinekitty/astronomy) | Runs in the browser. Checked against NASA JPL Horizons: alt/az within 0.003°, rise/transit/set within 1 min (see `tests/astro.test.ts`). |
| Clouds (low/mid/high), humidity, visibility, 250 hPa wind | [Open-Meteo](https://open-meteo.com/) forecast API | Free, no key, CORS enabled. Fetched once and cached for 30 min per tab. |
| Seeing | none | 7Timer ASTRO works but sends no CORS header, so a browser page can't read it. Its data is also coarse (3-hourly, 8 levels). It's left out. Jet-stream wind is used as an indicator of upper-air turbulence, labelled as such. |

## Rating model

Everything tunable is in [`src/rating/config.ts`](src/rating/config.ts).

Only hours with the Sun below −12° (nautical darkness) are rated. Each hour's **effective cloud** is `max(low, mid, 0.6 × high)`, because thin high cloud hurts planets less.

| Component | Weight | Score |
|---|---|---|
| Clouds | 0.55 | Mean of (1 − effective cloud) over dark hours |
| Clear hours | 0.15 | Clear dark hours (effective cloud < 30%) ÷ 4, capped at 1 |
| Seeing indicator | 0.20 | 250 hPa wind: 30 kn or less scores 1, 100 kn or more scores 0, averaged over clear hours |
| Haze | 0.10 | The worse of visibility (20 km → 5 km) and humidity (80% → 97%), per hour |

- **Missing data:** components with no data are skipped and the remaining weights are rescaled.
- **Score to label:** Excellent ≥ 0.80, Good ≥ 0.60, Fair ≥ 0.40, otherwise Poor. Calibrated for a city sky, so light pollution is a constant, not a penalty.
- **Gates:** fewer than 1 clear dark hour means Poor. If no target is above the minimum altitude during a clear hour, the rating is capped at Fair.
- **Moon:** shown in the reason line, but it doesn't lower the score, because it's a target for this kind of observing.

## Layout

```
src/
  astro.ts            night frame (sunset, twilight, sunrise), altitude tracks, rise/set/best
  weather.ts          Open-Meteo fetch + effective cloud
  rating/config.ts    weights, thresholds, visibility rules
  rating/rate.ts      scoring + reason line
  chart.ts            SVG altitude chart
  main.ts             state, rendering, events
tests/
  astro.test.ts       vs JPL Horizons reference values (6 Dec 2026, Amsterdam)
  rate.test.ts        scoring behaviour on synthetic nights
```

Definitions: "Best" is the highest point while the Sun is at least 6° down. That is the transit if it falls in that window, otherwise the edge of the window. Rise/set times are for a flat horizon with standard refraction.
