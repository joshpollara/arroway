import './style.css';
import {
  TARGETS, bestTime, isVisible, moonEmoji, moonPhaseAt, moonPhaseName, nightFrame, observer, solarNoon,
  sunAltitude, sunSamples, trackBody, type NightFrame, type Track,
} from './astro';
import { altitudeChart } from './chart';
import { planetIcon } from './icons';
import { RATING, VIEW, type Label } from './rating/config';
import { rateNight, type Rating } from './rating/rate';
import { loadSettings, saveSettings, type Settings } from './settings';
import { dayParts, hourOf, localYMD, makeFmt } from './time';
import { effectiveCloud, fetchForecast, type Forecast, type HourWx } from './weather';

interface Night {
  index: number;
  frame: NightFrame | null;
  noon: Date;
  tracks?: Track[];
  rating?: Rating | null;
}

const state: {
  settings: Settings;
  nights: Night[];
  selected: number;
  forecast: Forecast | null;
  wxStatus: 'loading' | 'ok' | 'error';
  wxError: string;
  open: Set<string>; // object rows the user has expanded
} = { settings: loadSettings(), nights: [], selected: 0, forecast: null, wxStatus: 'loading', wxError: '', open: new Set() };

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]!);
const DAY_MS = 86_400_000;

// ---------- model ----------

function buildNights(): void {
  const { lat, lon, tz } = state.settings;
  const obs = observer(lat, lon);
  const now = Date.now();
  let [y, m, d] = localYMD(now, tz);
  // After midnight but before sunrise, "tonight" is the night that started yesterday.
  const yNoon = solarNoon(y, m, d, lon).getTime() - DAY_MS;
  const yFrame = nightFrame(obs, new Date(yNoon));
  const startNoon = yFrame && yFrame.sunrise.getTime() > now ? yNoon : solarNoon(y, m, d, lon).getTime();
  state.nights = Array.from({ length: VIEW.totalNights }, (_, i) => {
    const noon = new Date(startNoon + i * DAY_MS);
    return { index: i, noon, frame: nightFrame(obs, noon) };
  });
}

function tracksFor(n: Night): Track[] {
  if (!n.frame) return [];
  if (!n.tracks) {
    const obs = observer(state.settings.lat, state.settings.lon);
    const sun = sunSamples(obs, n.frame, VIEW.sampleMinutes);
    n.tracks = TARGETS.map((b) => trackBody(b, obs, n.frame!, sun));
  }
  return n.tracks;
}

function nightHours(n: Night): HourWx[] {
  if (!n.frame || !state.forecast) return [];
  const a = n.frame.sunset.getTime() - 1_800_000;
  const b = n.frame.sunrise.getTime() + 1_800_000;
  return state.forecast.hours.filter((h) => h.t >= a && h.t <= b);
}

function ratingFor(n: Night): Rating | null {
  if (n.index >= VIEW.ratedNights || !n.frame || state.wxStatus !== 'ok') return null;
  if (n.rating !== undefined) return n.rating;
  const obs = observer(state.settings.lat, state.settings.lon);
  const hours = nightHours(n).map((wx) => ({ wx, sunAlt: sunAltitude(obs, wx.t) }));
  n.rating = hours.length
    ? rateNight({ hours, tracks: tracksFor(n), minAlt: state.settings.minAlt, fmt: makeFmt(state.settings.tz) })
    : null;
  return n.rating;
}

function clearRatings(): void {
  for (const n of state.nights) n.rating = undefined;
}

async function loadWeather(): Promise<void> {
  state.wxStatus = 'loading';
  render();
  try {
    const fc = await fetchForecast(state.settings.lat, state.settings.lon);
    state.forecast = fc;
    state.wxStatus = 'ok';
    if (fc.tz && fc.tz !== state.settings.tz) {
      state.settings.tz = fc.tz;
      saveSettings(state.settings);
      buildNights();
    }
  } catch (e) {
    state.forecast = null;
    state.wxStatus = 'error';
    state.wxError = e instanceof Error ? e.message : String(e);
  }
  clearRatings();
  render();
}

// ---------- view ----------

const LABEL_CLASS: Record<Label, string> = { Poor: 'poor', Fair: 'fair', Good: 'good', Excellent: 'excellent' };

function nightName(n: Night): string {
  const { weekday, day, month } = dayParts(n.noon.getTime(), state.settings.tz);
  return n.index === 0 ? `Tonight, ${weekday} ${day} ${month}` : `${weekday} ${day} ${month}`;
}

function renderHeader(): void {
  const { lat, lon, tz } = state.settings;
  const ns = lat >= 0 ? 'N' : 'S';
  const ew = lon >= 0 ? 'E' : 'W';
  $('#loc-label').textContent = `${Math.abs(lat).toFixed(2)}° ${ns}, ${Math.abs(lon).toFixed(2)}° ${ew} · ${tz}`;
}

function renderStrip(): void {
  const html = state.nights
    .map((n) => {
      const { weekday, day } = dayParts(n.noon.getTime(), state.settings.tz);
      const r = ratingFor(n);
      const mid = n.frame ? (n.frame.sunset.getTime() + n.frame.sunrise.getTime()) / 2 : n.noon.getTime() + DAY_MS / 2;
      const mark = r
        ? `<span class="dot ${LABEL_CLASS[r.label]}" title="${r.label}"></span>`
        : `<span class="moon" aria-hidden="true">${moonEmoji(moonPhaseAt(mid))}</span>`;
      const sel = n.index === state.selected;
      return `<button class="chip${sel ? ' sel' : ''}" data-night="${n.index}" aria-pressed="${sel}">
        <span class="wd">${n.index === 0 ? 'Tonight' : weekday}</span><span class="dd">${day}</span>${mark}</button>`;
    })
    .join('');
  $('#nights').innerHTML = html;
  $('#nights').querySelector('.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function cloudStrip(n: Night): string {
  const hours = nightHours(n);
  if (!hours.length || !n.frame) return '';
  const obs = observer(state.settings.lat, state.settings.lon);
  const cells = hours
    .map((h, i) => {
      const eff = effectiveCloud(h, RATING.highCloudFactor);
      const dark = sunAltitude(obs, h.t) <= RATING.darkSunAlt;
      const shade = eff == null ? '#eee' : `hsl(222 ${Math.round(60 - eff * 0.5)}% ${Math.round(22 + eff * 0.6)}%)`;
      const label = i % 2 === 0 ? hourOf(h.t, state.settings.tz) : '';
      return `<div class="cell${dark ? '' : ' twi'}" title="${hourOf(h.t, state.settings.tz)}:00 · cloud ${eff == null ? '?' : Math.round(eff) + '%'}">
        <div class="sw" style="background:${shade}"></div><div class="hl">${label}</div></div>`;
    })
    .join('');
  return `<div class="cloudstrip" aria-label="Hourly cloud cover">${cells}</div>
    <div class="legend"><span class="sw clear"></span>clear <span class="sw cloudy"></span>cloudy · faded = twilight</div>`;
}

function renderRating(): void {
  const n = state.nights[state.selected];
  const fmt = makeFmt(state.settings.tz);
  const el = $('#rating');
  if (!n.frame) {
    el.innerHTML = `<h2>${esc(nightName(n))}</h2><p>The Sun doesn't set on this date here.</p>`;
    return;
  }
  const f = n.frame;
  const moon = tracksFor(n).find((t) => t.body === 'Moon')!;
  const sunLine = `Sunset ${fmt(f.sunset.getTime())} · dark (−12°) ${f.nauticalDusk ? fmt(f.nauticalDusk.getTime()) : '—'}–${f.nauticalDawn ? fmt(f.nauticalDawn.getTime()) : '—'} · sunrise ${fmt(f.sunrise.getTime())}`;
  const moonLine = `${moonEmoji(moon.phaseAngle!)} ${moonPhaseName(moon.phaseAngle!)}, ${Math.round(moon.illumination! * 100)}% lit`;

  let body: string;
  if (n.index >= VIEW.ratedNights) {
    body = `<div class="verdict none">Not rated</div>
      <p class="reason">Too far ahead to rate. Cloud forecasts aren't reliable beyond ${VIEW.ratedNights} nights; the curves below are exact.</p>`;
  } else if (state.wxStatus === 'loading') {
    body = `<div class="verdict none">…</div><p class="reason">Loading forecast…</p>`;
  } else if (state.wxStatus === 'error') {
    body = `<div class="verdict none">No forecast</div>
      <p class="reason">Couldn't load the weather (${esc(state.wxError)}). Showing astronomy only. <button id="retry" class="link">Retry</button></p>`;
  } else {
    const r = ratingFor(n);
    if (!r) {
      body = `<div class="verdict none">No forecast</div><p class="reason">No forecast hours for this night.</p>`;
    } else {
      const low = n.index >= VIEW.lowConfidenceFrom ? `<span class="badge">Low confidence</span>` : '';
      const pct = (v: number | null) => (v == null ? 'n/a' : `${Math.round(v * 100)}%`);
      const w = RATING.weights;
      body = `<div class="verdict ${LABEL_CLASS[r.label]}">${r.label}${low}</div>
        <p class="reason">${esc(r.reason)}</p>
        ${cloudStrip(n)}
        <details class="why"><summary>How this was scored</summary>
          <table>
            <tr><th>Component</th><th>Score</th><th>Weight</th></tr>
            <tr><td>Clouds (mean clear sky, dark hours)</td><td>${pct(r.components.clouds)}</td><td>${w.clouds}</td></tr>
            <tr><td>Clear dark hours: ${r.clearHours} of ${r.darkHours}</td><td>${pct(r.components.hours)}</td><td>${w.hours}</td></tr>
            <tr><td>Upper-air wind ${r.jetKn == null ? 'n/a' : Math.round(r.jetKn) + ' kn'}*</td><td>${pct(r.components.seeing)}</td><td>${w.seeing}</td></tr>
            <tr><td>Haze (visibility, humidity)</td><td>${pct(r.components.haze)}</td><td>${w.haze}</td></tr>
            <tr><th>Total</th><th>${pct(r.score)}</th><th></th></tr>
          </table>
          <p class="fine">* Jet-stream wind at 250 hPa from Open-Meteo. Strong upper winds usually mean turbulent air and shimmering
          planets. It's an indicator, not a seeing forecast. Thresholds: Excellent ≥ ${RATING.thresholds.excellent * 100}%,
          Good ≥ ${RATING.thresholds.good * 100}%, Fair ≥ ${RATING.thresholds.fair * 100}%. ${r.note ? esc(r.note) : ''}</p>
        </details>`;
    }
  }
  el.innerHTML = `<h2>${esc(nightName(n))}</h2>${body}<p class="meta">${sunLine}<br>${moonLine}</p>`;
}

function renderObjects(): void {
  const n = state.nights[state.selected];
  const { minAlt, tz } = state.settings;
  const fmt = makeFmt(tz);
  if (!n.frame) {
    $('#objects').innerHTML = '';
    $('#hidden-list').innerHTML = '';
    $('#hidden-count').textContent = '0';
    return;
  }
  const showClouds = n.index < VIEW.ratedNights && state.wxStatus === 'ok';
  const clouds = showClouds
    ? nightHours(n).flatMap((h) => {
        const eff = effectiveCloud(h, RATING.highCloudFactor);
        return eff == null ? [] : [{ t: h.t, eff }];
      })
    : null;

  const rows = tracksFor(n).map((tr) => ({ tr, best: bestTime(tr, VIEW.visibleSunAlt), vis: isVisible(tr, minAlt, VIEW.visibleSunAlt) }));
  const visible = rows.filter((r) => r.vis).sort((a, b) => (a.best?.t ?? 0) - (b.best?.t ?? 0));
  const hidden = rows.filter((r) => !r.vis);

  const legend = `<p class="legend chart-legend"><span class="ln good"></span>above ${minAlt}°, clear
    <span class="ln cloudy"></span>cloudy <span class="ln low"></span>below ${minAlt}° · ● highest point</p>`;

  // Collapsed: icon, name and times. Expanded: the altitude chart.
  const row = ({ tr, best }: (typeof rows)[number]) => {
    const extra = tr.body === 'Moon' ? ` <span class="sub">${Math.round(tr.illumination! * 100)}% lit</span>` : '';
    const times = `<span>Rise <b>${tr.rise ? fmt(tr.rise.getTime()) : '—'}</b></span>
      <span>Best <b>${best ? fmt(best.t) : '—'}</b>${best ? ` <small>${Math.round(best.alt)}°</small>` : ''}</span>
      <span>Set <b>${tr.set ? fmt(tr.set.getTime()) : '—'}</b></span>`;
    const chart = altitudeChart({
      samples: tr.samples, frame: n.frame!, minAlt, best, clouds, cloudyPct: VIEW.cloudyPct, tz,
      label: `${tr.body} altitude from sunset to sunrise${best ? `, highest at ${fmt(best.t)} (${Math.round(best.alt)}°)` : ''}`,
    });
    const open = state.open.has(tr.body) ? ' open' : '';
    return `<details class="obj" data-body="${tr.body}"${open}>
      <summary>${planetIcon(tr.body, tr)}<div class="txt"><h3>${tr.body}${extra}</h3><div class="times">${times}</div></div>
        <span class="chev" aria-hidden="true"></span></summary>${chart}${legend}</details>`;
  };

  $('#objects').innerHTML = visible.length
    ? visible.map((r) => row(r)).join('')
    : `<p class="empty">Nothing gets above ${minAlt}° after dusk this night.</p>`;
  $('#hidden-count').textContent = String(hidden.length);
  $('#hidden-list').innerHTML = hidden.length
    ? hidden.map((r) => row(r)).join('')
    : '<p class="empty">Everything is up tonight.</p>';
}

function render(): void {
  renderHeader();
  renderStrip();
  renderRating();
  renderObjects();
  ($('#minalt') as HTMLInputElement).value = String(state.settings.minAlt);
  $('#minalt-val').textContent = `${state.settings.minAlt}°`;
}

// ---------- events ----------

function wire(): void {
  $('#nights').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-night]');
    if (!b) return;
    state.selected = Number(b.dataset.night);
    render();
  });

  // Remember which rows are expanded across re-renders ('toggle' doesn't bubble, so listen in the capture phase).
  document.addEventListener(
    'toggle',
    (e) => {
      const d = e.target;
      if (!(d instanceof HTMLDetailsElement) || !d.dataset.body) return;
      if (d.open) state.open.add(d.dataset.body);
      else state.open.delete(d.dataset.body);
    },
    true,
  );

  $('#rating').addEventListener('click', (e) => {
    if ((e.target as HTMLElement).id === 'retry') loadWeather();
  });

  const slider = $('#minalt') as HTMLInputElement;
  slider.addEventListener('input', () => {
    state.settings.minAlt = Number(slider.value);
    $('#minalt-val').textContent = `${slider.value}°`;
    saveSettings(state.settings);
    clearRatings();
    renderStrip();
    renderRating();
    renderObjects();
  });

  const panel = $('#loc-panel');
  const latIn = $('#lat') as HTMLInputElement;
  const lonIn = $('#lon') as HTMLInputElement;
  const msg = $('#loc-msg');
  $('#loc-btn').addEventListener('click', () => {
    panel.hidden = !panel.hidden;
    latIn.value = String(state.settings.lat);
    lonIn.value = String(state.settings.lon);
    msg.textContent = '';
  });
  $('#loc-geo').addEventListener('click', () => {
    if (!navigator.geolocation) return void (msg.textContent = 'Location is not available in this browser.');
    msg.textContent = 'Finding you…';
    navigator.geolocation.getCurrentPosition(
      (p) => {
        latIn.value = p.coords.latitude.toFixed(3);
        lonIn.value = p.coords.longitude.toFixed(3);
        msg.textContent = 'Found. Press Save to use it.';
      },
      (err) => (msg.textContent = `Couldn't get your location: ${err.message}`),
      { timeout: 15000 },
    );
  });
  $('#loc-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const lat = Number(latIn.value);
    const lon = Number(lonIn.value);
    if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || latIn.value === '' || lonIn.value === '') {
      msg.textContent = 'Latitude must be between −90 and 90, longitude between −180 and 180.';
      return;
    }
    state.settings.lat = lat;
    state.settings.lon = lon;
    saveSettings(state.settings);
    panel.hidden = true;
    state.selected = 0;
    buildNights();
    loadWeather();
  });

  // Coming back to the page later: roll the nights forward and refresh stale weather.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (!state.forecast || Date.now() - state.forecast.fetchedAt > 30 * 60_000) {
      buildNights();
      state.selected = Math.min(state.selected, state.nights.length - 1);
      loadWeather();
    }
  });
}

buildNights();
wire();
render();
loadWeather();
