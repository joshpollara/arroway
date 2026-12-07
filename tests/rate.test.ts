import { describe, expect, it } from 'vitest';
import type { Track } from '../src/astro';
import { labelFor, rateNight, type RatedHour } from '../src/rating/rate';
import type { HourWx } from '../src/weather';

const H = 3_600_000;
const T0 = Date.UTC(2026, 11, 6, 18);
const fmt = (t: number) => new Date(t).toISOString().slice(11, 16);

/** `n` dark hours with the given weather. */
function hours(n: number, wx: Partial<HourWx> | ((i: number) => Partial<HourWx>)): RatedHour[] {
  return Array.from({ length: n }, (_, i) => ({
    sunAlt: -30,
    wx: { t: T0 + i * H, cloud: 0, low: 0, mid: 0, high: 0, rh: 70, vis: 30000, jet: 25, ...(typeof wx === 'function' ? wx(i) : wx) },
  }));
}

/** A planet sitting at a fixed altitude all night. */
function planet(alt: number): Track {
  const samples = Array.from({ length: 13 * 6 }, (_, i) => ({ t: T0 + i * 10 * 60_000, alt, az: 180, sunAlt: -30 }));
  return { body: 'Jupiter', samples, rise: null, set: null, transit: null };
}

describe('rating', () => {
  it('clear, calm, dry night with a high planet is Excellent', () => {
    const r = rateNight({ hours: hours(12, {}), tracks: [planet(45)], minAlt: 20, fmt });
    expect(r.label).toBe('Excellent');
    expect(r.reason).toMatch(/^Clear all night/);
  });

  it('overcast night is Poor', () => {
    const r = rateNight({ hours: hours(12, { low: 100, cloud: 100 }), tracks: [planet(45)], minAlt: 20, fmt });
    expect(r.label).toBe('Poor');
    expect(r.reason).toMatch(/^Cloudy all night/);
  });

  it('thin high cloud counts for less than low cloud', () => {
    const high = rateNight({ hours: hours(12, { high: 60 }), tracks: [planet(45)], minAlt: 20, fmt });
    const low = rateNight({ hours: hours(12, { low: 60 }), tracks: [planet(45)], minAlt: 20, fmt });
    expect(high.score).toBeGreaterThan(low.score);
  });

  it('strong jet stream pulls a clear night down', () => {
    const calm = rateNight({ hours: hours(12, { jet: 25 }), tracks: [planet(45)], minAlt: 20, fmt });
    const jet = rateNight({ hours: hours(12, { jet: 110 }), tracks: [planet(45)], minAlt: 20, fmt });
    expect(jet.score).toBeLessThan(calm.score);
    expect(jet.reason).toMatch(/strong jet stream/);
  });

  it('is capped at Fair when nothing is above the minimum altitude while clear', () => {
    const r = rateNight({ hours: hours(12, {}), tracks: [planet(10)], minAlt: 20, fmt });
    expect(r.label).toBe('Fair');
    expect(r.note).toMatch(/above 20°/);
  });

  it('describes a clearing night', () => {
    const r = rateNight({ hours: hours(12, (i) => ({ low: i < 4 ? 100 : 0 })), tracks: [planet(45)], minAlt: 20, fmt });
    expect(r.reason).toMatch(/^Mostly clear after 22:00/);
    expect(r.clearHours).toBe(8);
  });

  it('skips missing components and renormalises the weights', () => {
    const r = rateNight({ hours: hours(12, { jet: null, rh: null, vis: null }), tracks: [planet(45)], minAlt: 20, fmt });
    expect(r.components.seeing).toBeNull();
    expect(r.components.haze).toBeNull();
    expect(r.score).toBeCloseTo(1, 5);
  });

  it('maps scores to labels at the thresholds', () => {
    expect(labelFor(0.8)).toBe('Excellent');
    expect(labelFor(0.79)).toBe('Good');
    expect(labelFor(0.6)).toBe('Good');
    expect(labelFor(0.45)).toBe('Fair');
    expect(labelFor(0.1)).toBe('Poor');
  });
});
