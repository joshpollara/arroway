import type { NightFrame, Sample } from './astro';
import { hourOf } from './time';

export interface ChartInput {
  samples: Sample[];
  frame: NightFrame;
  minAlt: number;
  best: { t: number; alt: number } | null;
  /** Forecast hours (start time) with effective cloud %, or null when there's no forecast for this night. */
  clouds: { t: number; eff: number }[] | null;
  cloudyPct: number;
  tz: string;
  label: string; // accessible description
}

const W = 340;
const H = 132;
const PAD = { l: 26, r: 8, t: 6, b: 18 };
const HOUR = 3_600_000;

const BAND_COLORS = { day: '#f7f9fc', civil: '#e6edf8', nautical: '#d3dff2', astro: '#c0d0ea', night: '#aec2e3' };

function bandOf(sunAlt: number): keyof typeof BAND_COLORS {
  if (sunAlt > 0) return 'day';
  if (sunAlt > -6) return 'civil';
  if (sunAlt > -12) return 'nautical';
  if (sunAlt > -18) return 'astro';
  return 'night';
}

export function altitudeChart(c: ChartInput): string {
  const t0 = c.frame.sunset.getTime();
  const t1 = c.frame.sunrise.getTime();
  const pw = W - PAD.l - PAD.r;
  const ph = H - PAD.t - PAD.b;
  const x = (t: number) => PAD.l + ((t - t0) / (t1 - t0)) * pw;
  const y = (alt: number) => PAD.t + (1 - Math.max(-5, Math.min(90, alt)) / 90) * ph;
  const f = (n: number) => n.toFixed(1);
  const out: string[] = [];

  out.push(
    `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${c.label}" preserveAspectRatio="xMidYMid meet">`,
    `<defs><clipPath id="plot-${t0}"><rect x="${PAD.l}" y="${PAD.t}" width="${pw}" height="${ph}"/></clipPath></defs>`,
  );

  // Twilight bands, merged runs of the same band between sample midpoints
  const s = c.samples;
  let runStart = t0;
  for (let i = 0; i < s.length; i++) {
    const band = bandOf(s[i].sunAlt);
    const next = s[i + 1];
    if (!next || bandOf(next.sunAlt) !== band) {
      const end = next ? (s[i].t + next.t) / 2 : t1;
      out.push(`<rect x="${f(x(runStart))}" y="${PAD.t}" width="${f(x(end) - x(runStart))}" height="${ph}" fill="${BAND_COLORS[band]}"/>`);
      runStart = end;
    }
  }

  // Cloudy hours
  const cloudyAt = (t: number) =>
    c.clouds?.some((h) => t >= h.t - HOUR / 2 && t < h.t + HOUR / 2 && h.eff >= c.cloudyPct) ?? false;
  if (c.clouds) {
    for (const h of c.clouds) {
      if (h.eff < c.cloudyPct) continue;
      const a = Math.max(t0, h.t - HOUR / 2);
      const b = Math.min(t1, h.t + HOUR / 2);
      if (b <= a) continue;
      out.push(`<rect x="${f(x(a))}" y="${PAD.t}" width="${f(x(b) - x(a))}" height="${ph}" fill="url(#hatch)"/>`);
    }
  }

  // Grid and axes
  for (const a of [0, 30, 60, 90]) {
    out.push(`<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${f(y(a))}" y2="${f(y(a))}" class="grid"/>`);
    out.push(`<text x="${PAD.l - 4}" y="${f(y(a) + 3.5)}" class="ylab">${a}°</text>`);
  }
  const firstHour = Math.ceil(t0 / HOUR) * HOUR;
  for (let t = firstHour, i = 0; t <= t1; t += HOUR, i++) {
    out.push(`<line x1="${f(x(t))}" x2="${f(x(t))}" y1="${H - PAD.b}" y2="${H - PAD.b + 3}" class="tick"/>`);
    if (i % 2 === 0) out.push(`<text x="${f(x(t))}" y="${H - 4}" class="xlab">${hourOf(t, c.tz)}</text>`);
  }

  // Minimum altitude line
  out.push(`<line x1="${PAD.l}" x2="${W - PAD.r}" y1="${f(y(c.minAlt))}" y2="${f(y(c.minAlt))}" class="minalt"/>`);
  out.push(`<text x="${W - PAD.r - 2}" y="${f(y(c.minAlt) - 3)}" class="minlab">min ${c.minAlt}°</text>`);

  // Altitude curve, split into segments: good (high enough, not cloudy), cloudy, too low
  const status = (p: Sample) => (p.alt < c.minAlt ? 'low' : cloudyAt(p.t) ? 'cloudy' : 'good');
  out.push(`<g clip-path="url(#plot-${t0})">`);
  let seg: Sample[] = [];
  const flush = (st: string) => {
    if (seg.length > 1) out.push(`<polyline class="curve ${st}" points="${seg.map((p) => `${f(x(p.t))},${f(y(p.alt))}`).join(' ')}"/>`);
  };
  for (let i = 0; i < s.length; i++) {
    seg.push(s[i]);
    const st = status(s[i]);
    const next = s[i + 1];
    if (!next || status(next) !== st) {
      if (next) seg.push(next); // share the boundary point so segments join up
      flush(st);
      seg = [];
    }
  }
  if (c.best && c.best.t >= t0 && c.best.t <= t1) {
    out.push(`<circle cx="${f(x(c.best.t))}" cy="${f(y(c.best.alt))}" r="3.5" class="best"/>`);
  }
  out.push('</g></svg>');
  return out.join('');
}
