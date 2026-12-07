import { isValidTz } from './time';

export interface Settings {
  lat: number;
  lon: number;
  tz: string;
}

const KEY = 'arroway.settings';
export const DEFAULTS: Settings = { lat: 52.37, lon: 4.9, tz: 'Europe/Amsterdam' };

const num = (v: unknown, lo: number, hi: number, dflt: number) =>
  typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi ? v : dflt;

export function loadSettings(): Settings {
  let raw: Partial<Settings> = {};
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    /* ignore */
  }
  return {
    lat: num(raw.lat, -90, 90, DEFAULTS.lat),
    lon: num(raw.lon, -180, 180, DEFAULTS.lon),
    tz: typeof raw.tz === 'string' && isValidTz(raw.tz) ? raw.tz : DEFAULTS.tz,
  };
}

export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* private mode etc. */
  }
}
