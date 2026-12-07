import { describe, expect, it } from 'vitest';
import * as A from 'astronomy-engine';
import {
  altAz, bestTime, isVisible, nightFrame, observer, solarNoon, sunAltitude, sunSamples, trackBody,
} from '../src/astro';

// Reference values from NASA JPL Horizons (https://ssd.jpl.nasa.gov/horizons/), fetched 2026-12-06 for
// site 52.37 N, 4.90 E, 0 m. Rise/transit/set: refracted, R_T_S_ONLY mode, printed to the minute (UTC).
// Alt/az: QUANTITIES=4, airless apparent.
const obs = observer(52.37, 4.9);
const noon = solarNoon(2026, 12, 6, 4.9);
const frame = nightFrame(obs, noon)!;
const sun = sunSamples(obs, frame, 10);

const MIN = 60_000;
const utc = (s: string) => Date.parse(s + 'Z');
/** Within `tol` minutes of the Horizons time, which is given to the minute. */
const near = (actual: Date | number | null | undefined, expected: string, tol = 2) => {
  expect(actual).toBeTruthy();
  const t = typeof actual === 'number' ? actual : actual!.getTime();
  expect(Math.abs(t - utc(expected)) / MIN).toBeLessThanOrEqual(tol);
};

describe('night frame, Amsterdam 2026-12-06', () => {
  it('sunset and sunrise match Horizons', () => {
    near(frame.sunset, '2026-12-06T15:29');
    near(frame.sunrise, '2026-12-07T07:36');
  });

  it("Sun's airless altitude matches Horizons around dusk", () => {
    // Horizons: 16:08 -5.898187, 16:52 -11.946965, 17:33 -17.903497
    expect(sunAltitude(obs, utc('2026-12-06T16:08'))).toBeCloseTo(-5.898, 1);
    expect(sunAltitude(obs, utc('2026-12-06T16:52'))).toBeCloseTo(-11.947, 1);
    expect(sunAltitude(obs, utc('2026-12-06T17:33'))).toBeCloseTo(-17.903, 1);
  });

  it('twilight boundaries sit where the Sun crosses -6, -12 and -18 degrees, in order', () => {
    const order = [frame.sunset, frame.civilDusk, frame.nauticalDusk, frame.astroDusk, frame.astroDawn, frame.nauticalDawn, frame.civilDawn, frame.sunrise];
    for (let i = 1; i < order.length; i++) expect(order[i]!.getTime()).toBeGreaterThan(order[i - 1]!.getTime());
    const pairs: [Date | null, number][] = [
      [frame.civilDusk, -6], [frame.nauticalDusk, -12], [frame.astroDusk, -18],
      [frame.astroDawn, -18], [frame.nauticalDawn, -12], [frame.civilDawn, -6],
    ];
    for (const [t, alt] of pairs) expect(sunAltitude(obs, t!.getTime())).toBeCloseTo(alt, 2);
    // Cross-check against the Horizons altitudes above: civil dusk falls just after 16:08.
    near(frame.civilDusk, '2026-12-06T16:09', 1);
    near(frame.nauticalDusk, '2026-12-06T16:52', 1);
    near(frame.astroDusk, '2026-12-06T17:34', 1);
  });

  it('has no astronomical darkness at midsummer, but does reach nautical darkness', () => {
    const june = nightFrame(obs, solarNoon(2026, 6, 21, 4.9))!;
    expect(june.astroDusk).toBeNull();
    expect(june.astroDawn).toBeNull();
    expect(june.nauticalDusk).not.toBeNull();
  });
});

describe('planet and Moon events vs Horizons', () => {
  it('Jupiter: rises 21:21, transits 04:35 at 50.94°, sets 11:49', () => {
    const j = trackBody('Jupiter', obs, frame, sun);
    near(j.rise, '2026-12-06T21:21');
    near(j.transit!.t, '2026-12-07T04:35');
    expect(j.transit!.alt).toBeCloseTo(50.943, 1);
    near(j.set, '2026-12-07T11:49');
  });

  it('Saturn (already up at sunset): rose 13:05, transits 19:12 at 38.45°, sets 01:19', () => {
    const s = trackBody('Saturn', obs, frame, sun);
    near(s.rise, '2026-12-06T13:05');
    near(s.transit!.t, '2026-12-06T19:12');
    expect(s.transit!.alt).toBeCloseTo(38.448, 1);
    near(s.set, '2026-12-07T01:19');
  });

  it('Mars: rises 21:56, transits 05:05 at 49.95°', () => {
    const m = trackBody('Mars', obs, frame, sun);
    near(m.rise, '2026-12-06T21:56');
    near(m.transit!.t, '2026-12-07T05:05');
    expect(m.transit!.alt).toBeCloseTo(49.954, 1);
  });

  it('Moon: rises 06:27, transits 10:12 at 12.34°, sets 13:51; thin crescent', () => {
    const m = trackBody('Moon', obs, frame, sun);
    near(m.rise, '2026-12-07T06:27');
    near(m.transit!.t, '2026-12-07T10:12');
    expect(m.transit!.alt).toBeCloseTo(12.337, 1);
    near(m.set, '2026-12-07T13:51');
    expect(m.illumination!).toBeLessThan(0.08);
  });

  it('airless altitude/azimuth at 22:00 UTC match Horizons within 0.02°', () => {
    const t = new Date(utc('2026-12-06T22:00'));
    const ref: [A.Body, number, number][] = [
      [A.Body.Moon, 5.861528, -60.904791],
      [A.Body.Jupiter, 74.910411, 5.198845],
      [A.Body.Saturn, 229.371038, 27.556088],
      [A.Body.Mars, 69.71063, 0.142053],
    ];
    for (const [body, az, alt] of ref) {
      const h = altAz(body, t, obs, false);
      expect(Math.abs(h.az - az)).toBeLessThan(0.02);
      expect(Math.abs(h.alt - alt)).toBeLessThan(0.02);
    }
  });
});

describe('best time and visibility', () => {
  it('best time is the transit when it falls in darkness', () => {
    const j = trackBody('Jupiter', obs, frame, sun);
    expect(bestTime(j, -6)).toEqual(j.transit);
  });

  it('best time is the dark edge when the object is highest in twilight', () => {
    // Venus is a morning object here: it transits at 08:38 UTC, after sunrise, so within the dark
    // window it is highest right at civil dawn.
    const v = trackBody('Venus', obs, frame, sun);
    const best = bestTime(v, -6)!;
    expect(Math.abs(best.t - frame.civilDawn!.getTime())).toBeLessThanOrEqual(10 * MIN);
  });

  it('Mercury (morning twilight, low) is not visible above 20°; Jupiter is', () => {
    expect(isVisible(trackBody('Mercury', obs, frame, sun), 20, -6)).toBe(false);
    expect(isVisible(trackBody('Jupiter', obs, frame, sun), 20, -6)).toBe(true);
  });
});
