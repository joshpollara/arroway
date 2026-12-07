// Open-Meteo hourly forecast (https://open-meteo.com). Free, no key, CORS enabled.

export interface HourWx {
  t: number; // ms since epoch, start of the hour
  cloud: number | null; // total cloud cover %
  low: number | null;
  mid: number | null;
  high: number | null;
  rh: number | null; // relative humidity at 2 m, %
  vis: number | null; // visibility, metres
  jet: number | null; // wind speed at 250 hPa, knots
}

export interface Forecast {
  tz: string;
  hours: HourWx[];
  fetchedAt: number;
}

const VARS = [
  'cloud_cover',
  'cloud_cover_low',
  'cloud_cover_mid',
  'cloud_cover_high',
  'relative_humidity_2m',
  'visibility',
  'wind_speed_250hPa',
];
const CACHE_MS = 30 * 60_000;

export function forecastUrl(lat: number, lon: number): string {
  const p = new URLSearchParams({
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    hourly: VARS.join(','),
    timezone: 'auto',
    timeformat: 'unixtime',
    wind_speed_unit: 'kn',
    forecast_days: '7',
  });
  return `https://api.open-meteo.com/v1/forecast?${p}`;
}

export function parseForecast(json: any, fetchedAt = Date.now()): Forecast {
  const h = json.hourly;
  const hours: HourWx[] = (h.time as number[]).map((t, i) => ({
    t: t * 1000,
    cloud: h.cloud_cover?.[i] ?? null,
    low: h.cloud_cover_low?.[i] ?? null,
    mid: h.cloud_cover_mid?.[i] ?? null,
    high: h.cloud_cover_high?.[i] ?? null,
    rh: h.relative_humidity_2m?.[i] ?? null,
    vis: h.visibility?.[i] ?? null,
    jet: h.wind_speed_250hPa?.[i] ?? null,
  }));
  return { tz: json.timezone, hours, fetchedAt };
}

export async function fetchForecast(lat: number, lon: number): Promise<Forecast> {
  const key = `arroway.wx.${lat.toFixed(2)},${lon.toFixed(2)}`;
  try {
    const cached = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Forecast | null;
    if (cached && Date.now() - cached.fetchedAt < CACHE_MS) return cached;
  } catch {
    /* ignore a bad cache entry */
  }
  const res = await fetch(forecastUrl(lat, lon));
  if (!res.ok) throw new Error(`Open-Meteo returned ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(json.reason ?? 'Open-Meteo error');
  const fc = parseForecast(json);
  try {
    sessionStorage.setItem(key, JSON.stringify(fc));
  } catch {
    /* storage full or blocked: fine */
  }
  return fc;
}

/** Effective cloud: thin high cloud counts for less than low and mid cloud. */
export function effectiveCloud(h: HourWx, highFactor: number): number | null {
  if (h.low == null && h.mid == null && h.high == null) return h.cloud;
  return Math.max(h.low ?? 0, h.mid ?? 0, highFactor * (h.high ?? 0));
}
