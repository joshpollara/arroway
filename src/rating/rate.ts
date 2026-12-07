import type { Track } from '../astro';
import { effectiveCloud, type HourWx } from '../weather';
import { RATING, type Label, type RatingConfig } from './config';

export interface RatedHour {
  wx: HourWx;
  sunAlt: number; // Sun's altitude at wx.t
}

export interface RateInput {
  hours: RatedHour[]; // forecast hours between sunset and sunrise
  tracks: Track[];
  minAlt: number;
  fmt: (t: number) => string; // formats a time as local HH:MM
}

export interface Rating {
  label: Label;
  score: number;
  components: { clouds: number | null; hours: number | null; seeing: number | null; haze: number | null };
  darkHours: number;
  clearHours: number;
  jetKn: number | null;
  hazeCause: 'humidity' | 'visibility' | null;
  note: string | null; // why a gate or cap applied
  reason: string;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
/** 1 at `good`, 0 at `bad`, linear between (works whichever way round they are). */
const ramp = (x: number, good: number, bad: number) => clamp01((x - bad) / (good - bad));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function labelFor(score: number, cfg: RatingConfig = RATING): Label {
  const th = cfg.thresholds;
  return score >= th.excellent ? 'Excellent' : score >= th.good ? 'Good' : score >= th.fair ? 'Fair' : 'Poor';
}

const ORDER: Label[] = ['Poor', 'Fair', 'Good', 'Excellent'];
const minLabel = (a: Label, b: Label) => ORDER[Math.min(ORDER.indexOf(a), ORDER.indexOf(b))];

export function rateNight(input: RateInput, cfg: RatingConfig = RATING): Rating {
  const { tracks, minAlt, fmt } = input;

  // Hours to rate: Sun below the configured altitude; fall back to civil darkness, then the whole night.
  let dark = input.hours.filter((h) => h.sunAlt <= cfg.darkSunAlt);
  if (!dark.length) dark = input.hours.filter((h) => h.sunAlt <= -6);
  if (!dark.length) dark = input.hours;

  const eff = dark.map((h) => effectiveCloud(h.wx, cfg.highCloudFactor));
  const known = eff.filter((x): x is number => x != null);
  const isClear = eff.map((c) => c != null && c < cfg.clearCloudPct);
  const clearHours = isClear.filter(Boolean).length;
  const clearRows = dark.filter((_, i) => isClear[i]);

  // Clouds and usable hours
  const clouds = known.length ? mean(known.map((c) => 1 - c / 100)) : null;
  const hours = known.length ? clamp01(clearHours / cfg.fullMarksClearHours) : null;

  // Seeing indicator: jet-stream wind, averaged over clear hours (or all dark hours if none are clear)
  const jetRows = (clearRows.length ? clearRows : dark).map((h) => h.wx.jet).filter((x): x is number => x != null);
  const jetKn = mean(jetRows);
  const seeing = jetKn == null ? null : ramp(jetKn, cfg.jet.goodKn, cfg.jet.badKn);

  // Haze: the worse of visibility and humidity, per hour
  let visTotal = 0;
  let rhTotal = 0;
  const hazeScores: number[] = [];
  for (const h of dark) {
    const v = h.wx.vis == null ? null : ramp(h.wx.vis, cfg.haze.visGoodM, cfg.haze.visBadM);
    const r = h.wx.rh == null ? null : ramp(h.wx.rh, cfg.haze.rhGood, cfg.haze.rhBad);
    if (v == null && r == null) continue;
    visTotal += 1 - (v ?? 1);
    rhTotal += 1 - (r ?? 1);
    hazeScores.push(Math.min(v ?? 1, r ?? 1));
  }
  const haze = mean(hazeScores);
  const hazeCause = haze != null && haze < 0.6 ? (rhTotal >= visTotal ? 'humidity' : 'visibility') : null;

  // Weighted mean over components that have data
  const components = { clouds, hours, seeing, haze };
  let wSum = 0;
  let sum = 0;
  for (const k of Object.keys(components) as (keyof typeof components)[]) {
    const v = components[k];
    if (v == null) continue;
    wSum += cfg.weights[k];
    sum += cfg.weights[k] * v;
  }
  const score = wSum ? sum / wSum : 0;
  let label = labelFor(score, cfg);
  let note: string | null = null;

  // Gates
  if (!known.length) {
    label = 'Poor';
    note = 'No cloud forecast for these hours.';
  } else if (clearHours < cfg.minClearHours) {
    label = 'Poor';
    note = 'No clear dark hours.';
  } else {
    const targetUp = clearRows.some((h) =>
      tracks.some((tr) => tr.samples.some((s) => Math.abs(s.t - h.wx.t) <= 30 * 60_000 && s.alt >= minAlt)),
    );
    if (!targetUp && ORDER.indexOf(label) > ORDER.indexOf(cfg.capWhenNoTargets)) {
      label = minLabel(label, cfg.capWhenNoTargets);
      note = `Nothing on the list is above ${minAlt}° while it's clear.`;
    }
  }

  const reason = buildReason({ dark, isClear, clearHours, jetKn, hazeCause, tracks, fmt, note, cfg });
  return { label, score, components, darkHours: dark.length, clearHours, jetKn, hazeCause, note, reason };
}

function buildReason(a: {
  dark: RatedHour[];
  isClear: boolean[];
  clearHours: number;
  jetKn: number | null;
  hazeCause: Rating['hazeCause'];
  tracks: Track[];
  fmt: (t: number) => string;
  note: string | null;
  cfg: RatingConfig;
}): string {
  const parts: string[] = [];
  const { dark, isClear, clearHours, fmt } = a;
  const HOUR = 3_600_000;

  if (!dark.length) parts.push('No forecast for tonight');
  else if (clearHours === 0) parts.push('Cloudy all night');
  else if (clearHours === dark.length) parts.push('Clear all night');
  else {
    // Longest run of clear hours
    let best = { start: 0, len: 0 };
    for (let i = 0; i < isClear.length; ) {
      if (!isClear[i]) { i++; continue; }
      let j = i;
      while (j < isClear.length && isClear[j]) j++;
      if (j - i > best.len) best = { start: i, len: j - i };
      i = j;
    }
    const from = dark[best.start].wx.t;
    const to = dark[best.start + best.len - 1].wx.t + HOUR;
    const atStart = best.start === 0;
    const atEnd = best.start + best.len === dark.length;
    let s = atStart ? `Clear until ${fmt(to)}` : atEnd ? `Clear after ${fmt(from)}` : `Clear ${fmt(from)}–${fmt(to)}`;
    if (atEnd && best.len >= dark.length / 2) s = `Mostly clear after ${fmt(from)}`;
    if (clearHours > best.len) s += ` (${clearHours} h clear in total)`;
    parts.push(s);
  }

  if (a.jetKn != null) {
    const kn = Math.round(a.jetKn);
    if (a.jetKn <= 45) parts.push(`calm upper air (${kn} kn), steady views likely`);
    else if (a.jetKn < 75) parts.push(`moderate jet stream (${kn} kn)`);
    else parts.push(`strong jet stream (${kn} kn), views likely to shimmer`);
  }
  if (a.hazeCause === 'humidity') parts.push('very humid, watch for dew');
  if (a.hazeCause === 'visibility') parts.push('hazy');

  const moon = a.tracks.find((t) => t.body === 'Moon');
  if (moon && moon.illumination != null) {
    const darkS = moon.samples.filter((s) => s.sunAlt <= -6);
    const up = darkS.filter((s) => s.alt > 0);
    const pct = Math.round(moon.illumination * 100);
    const rise = moon.rise ? fmt(moon.rise.getTime()) : null;
    const set = moon.set ? fmt(moon.set.getTime()) : null;
    let when = 'not up after dark';
    if (up.length) {
      const fromStart = up[0].t === darkS[0].t;
      const toEnd = up[up.length - 1].t === darkS[darkS.length - 1].t;
      if (fromStart && toEnd) when = 'up all night';
      else if (fromStart) when = set ? `sets ${set}` : `up until ${fmt(up[up.length - 1].t)}`;
      else if (toEnd) when = rise ? `rises ${rise}` : `up from ${fmt(up[0].t)}`;
      else when = `up ${fmt(up[0].t)}–${fmt(up[up.length - 1].t)}`;
    }
    parts.push(`Moon ${pct}% lit, ${when}`);
  }

  let out = parts.join(', ') + '.';
  if (a.note) out += ` ${a.note}`;
  return out.charAt(0).toUpperCase() + out.slice(1);
}
