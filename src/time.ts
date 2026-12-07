// Time formatting in the observing site's time zone (not the browser's).

export function makeFmt(tz: string): (t: number) => string {
  const f = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz });
  return (t) => f.format(new Date(t));
}

export function hourOf(t: number, tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: tz }).format(new Date(t));
}

export function dayParts(t: number, tz: string): { weekday: string; day: string; month: string } {
  const parts = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz }).formatToParts(new Date(t));
  const get = (k: string) => parts.find((p) => p.type === k)?.value ?? '';
  return { weekday: get('weekday'), day: get('day'), month: get('month') };
}

/** Calendar date (y, m, d) of an instant in a time zone. */
export function localYMD(t: number, tz: string): [number, number, number] {
  const s = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: tz }).format(new Date(t));
  const [y, m, d] = s.split('-').map(Number);
  return [y, m, d];
}

export function isValidTz(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
