import * as A from 'astronomy-engine';

export const TARGETS = ['Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'] as const;
export type Target = (typeof TARGETS)[number];

const DAY_MS = 86_400_000;

export interface NightFrame {
  sunset: Date;
  sunrise: Date;
  civilDusk: Date | null;
  nauticalDusk: Date | null;
  astroDusk: Date | null;
  astroDawn: Date | null;
  nauticalDawn: Date | null;
  civilDawn: Date | null;
}

export interface Sample {
  t: number; // ms since epoch
  alt: number; // degrees, with standard refraction
  az: number; // degrees from north, clockwise
  sunAlt: number; // Sun's geometric altitude at this time
}

export interface Track {
  body: Target;
  samples: Sample[];
  rise: Date | null; // rise for this night (before sunset if already up then)
  set: Date | null; // next set after sunset (may be after sunrise)
  transit: { t: number; alt: number } | null; // first upper transit after sunset
  illumination?: number; // Moon only, 0..1
  phaseAngle?: number; // Moon only, 0 = new, 180 = full
}

export function observer(lat: number, lon: number): A.Observer {
  return new A.Observer(lat, lon, 0);
}

/** Approximate local solar noon (UTC instant) for a calendar date at a longitude. */
export function solarNoon(y: number, m: number, d: number, lon: number): Date {
  return new Date(Date.UTC(y, m - 1, d, 12) - (lon / 15) * 3_600_000);
}

/** Sunset of the given day to sunrise the next morning, with twilight boundaries. Null if the Sun doesn't set. */
export function nightFrame(obs: A.Observer, noon: Date): NightFrame | null {
  const set = A.SearchRiseSet(A.Body.Sun, obs, -1, noon, 1);
  if (!set) return null;
  const rise = A.SearchRiseSet(A.Body.Sun, obs, +1, set.date, 1);
  if (!rise) return null;
  const span = (rise.date.getTime() - set.date.getTime()) / DAY_MS;
  const cross = (dir: 1 | -1, alt: number): Date | null => {
    const t = A.SearchAltitude(A.Body.Sun, obs, dir, set.date, span, alt);
    return t && t.date < rise.date ? t.date : null;
  };
  return {
    sunset: set.date,
    sunrise: rise.date,
    civilDusk: cross(-1, -6),
    nauticalDusk: cross(-1, -12),
    astroDusk: cross(-1, -18),
    astroDawn: cross(+1, -18),
    nauticalDawn: cross(+1, -12),
    civilDawn: cross(+1, -6),
  };
}

/** Topocentric altitude/azimuth. `refraction` true applies standard atmospheric refraction. */
export function altAz(body: A.Body, date: Date, obs: A.Observer, refraction = true) {
  const eq = A.Equator(body, date, obs, true, true);
  const hor = A.Horizon(date, obs, eq.ra, eq.dec, refraction ? 'normal' : undefined);
  return { alt: hor.altitude, az: hor.azimuth };
}

/** Sample times from sunset to sunrise (inclusive) and the Sun's geometric altitude at each. */
export function sunSamples(obs: A.Observer, frame: NightFrame, stepMin: number) {
  const out: { t: number; sunAlt: number }[] = [];
  const end = frame.sunrise.getTime();
  const step = stepMin * 60_000;
  for (let t = frame.sunset.getTime(); ; t += step) {
    const tt = Math.min(t, end);
    out.push({ t: tt, sunAlt: altAz(A.Body.Sun, new Date(tt), obs, false).alt });
    if (tt >= end) break;
  }
  return out;
}

export function trackBody(
  body: Target,
  obs: A.Observer,
  frame: NightFrame,
  sun: { t: number; sunAlt: number }[],
): Track {
  const b = A.Body[body];
  const samples = sun.map(({ t, sunAlt }) => ({ t, sunAlt, ...altAz(b, new Date(t), obs) }));

  const nextRise = A.SearchRiseSet(b, obs, +1, frame.sunset, 1.5);
  const nextSet = A.SearchRiseSet(b, obs, -1, frame.sunset, 1.5);
  const upAtSunset = !!nextSet && (!nextRise || nextSet.ut < nextRise.ut);
  const rise = upAtSunset ? A.SearchRiseSet(b, obs, +1, frame.sunset, -1.5) : nextRise;

  const tr = A.SearchHourAngle(b, obs, 0, frame.sunset, +1);
  const track: Track = {
    body,
    samples,
    rise: rise?.date ?? null,
    set: nextSet?.date ?? null,
    transit: { t: tr.time.date.getTime(), alt: tr.hor.altitude },
  };

  if (body === 'Moon') {
    const mid = new Date((frame.sunset.getTime() + frame.sunrise.getTime()) / 2);
    track.illumination = A.Illumination(A.Body.Moon, mid).phase_fraction;
    track.phaseAngle = A.MoonPhase(mid);
  }
  return track;
}

/** Samples during which the sky is dark enough (Sun below `sunAlt`). */
export function darkSamples(track: Track, sunAlt: number): Sample[] {
  return track.samples.filter((s) => s.sunAlt <= sunAlt);
}

/** Highest point while the sky is dark enough. Uses the exact transit when it falls in that window. */
export function bestTime(track: Track, sunAlt: number): { t: number; alt: number } | null {
  const dark = darkSamples(track, sunAlt);
  if (!dark.length) return null;
  const tr = track.transit;
  if (tr && tr.t >= dark[0].t && tr.t <= dark[dark.length - 1].t) return tr;
  let best = dark[0];
  for (const s of dark) if (s.alt > best.alt) best = s;
  return { t: best.t, alt: best.alt };
}

export function isVisible(track: Track, minAlt: number, sunAlt: number): boolean {
  return track.samples.some((s) => s.sunAlt <= sunAlt && s.alt >= minAlt);
}

export function moonPhaseName(angle: number): string {
  const a = ((angle % 360) + 360) % 360;
  if (a < 10 || a >= 350) return 'New Moon';
  if (a < 80) return 'Waxing crescent';
  if (a < 100) return 'First quarter';
  if (a < 170) return 'Waxing gibbous';
  if (a < 190) return 'Full Moon';
  if (a < 260) return 'Waning gibbous';
  if (a < 280) return 'Last quarter';
  return 'Waning crescent';
}

export function moonEmoji(angle: number): string {
  const icons = ['🌑', '🌒', '🌓', '🌔', '🌕', '🌖', '🌗', '🌘'];
  return icons[Math.round((((angle % 360) + 360) % 360) / 45) % 8];
}

/** Sun's geometric altitude (no refraction), as used for twilight definitions. */
export function sunAltitude(obs: A.Observer, t: number): number {
  return altAz(A.Body.Sun, new Date(t), obs, false).alt;
}

export function moonPhaseAt(t: number): number {
  return A.MoonPhase(new Date(t));
}
