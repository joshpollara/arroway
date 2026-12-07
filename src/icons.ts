// Small SVG portraits of each target for the collapsed rows. The Moon shows its real phase.
import type { Target } from './astro';

const R = 11; // disc radius in a 32x32 box
const C = 16;

function disc(id: string, inner: string, outer: string, extra = ''): string {
  return `<defs><radialGradient id="g-${id}" cx="38%" cy="35%" r="70%">
      <stop offset="0" stop-color="${inner}"/><stop offset="1" stop-color="${outer}"/></radialGradient>
      <clipPath id="c-${id}"><circle cx="${C}" cy="${C}" r="${R}"/></clipPath></defs>
    <circle cx="${C}" cy="${C}" r="${R}" fill="url(#g-${id})"/>
    <g clip-path="url(#c-${id})">${extra}</g>`;
}

/** Lit part of the Moon: `k` = illuminated fraction, waxing = lit on the right (northern hemisphere view). */
function moon(k: number, waxing: boolean): string {
  const rx = (R * Math.abs(1 - 2 * k)).toFixed(2);
  const sweep = k < 0.5 ? 0 : 1;
  const lit = `M${C},${C - R} A${R},${R} 0 0 1 ${C},${C + R} A${rx},${R} 0 0 ${sweep} ${C},${C - R} Z`;
  const flip = waxing ? '' : ` transform="translate(${2 * C},0) scale(-1,1)"`;
  return `<circle cx="${C}" cy="${C}" r="${R}" fill="#3b4252"/>
    <path d="${lit}" fill="#f1eedf"${flip}/>
    <circle cx="${C}" cy="${C}" r="${R}" fill="none" stroke="#8a90a0" stroke-width="0.6"/>`;
}

export function planetIcon(body: Target, opts: { illumination?: number; phaseAngle?: number } = {}): string {
  let g: string;
  switch (body) {
    case 'Moon':
      g = moon(opts.illumination ?? 0.5, (opts.phaseAngle ?? 90) < 180);
      break;
    case 'Mercury':
      g = disc('mercury', '#c9c6c1', '#77736e',
        `<circle cx="12" cy="13" r="2" fill="#8d8983"/><circle cx="20" cy="19" r="2.6" fill="#8d8983"/>
         <circle cx="18" cy="10" r="1.3" fill="#9d9993"/><circle cx="11" cy="21" r="1.4" fill="#9d9993"/>`);
      break;
    case 'Venus':
      g = disc('venus', '#fbf3d5', '#d8c38a',
        `<path d="M4 13 Q16 10 28 14" stroke="#efe2b4" stroke-width="2.4" fill="none"/>
         <path d="M4 19 Q16 17 28 20" stroke="#e4d29c" stroke-width="2" fill="none"/>`);
      break;
    case 'Mars':
      g = disc('mars', '#e8763f', '#9c3410',
        `<ellipse cx="16" cy="5.6" rx="5" ry="2" fill="#f7f1ea"/>
         <path d="M8 17 Q13 14 17 18 T25 17" stroke="#8a2f0e" stroke-width="2.2" fill="none" opacity="0.7"/>`);
      break;
    case 'Jupiter':
      g = disc('jupiter', '#f2e1c6', '#c49a6c',
        `<rect x="0" y="9.5" width="32" height="3" fill="#a8734a" opacity="0.85"/>
         <rect x="0" y="15" width="32" height="2" fill="#e9d6b8"/>
         <rect x="0" y="18.5" width="32" height="3.2" fill="#9b6a43" opacity="0.85"/>
         <rect x="0" y="24" width="32" height="1.6" fill="#b58459" opacity="0.7"/>
         <ellipse cx="20.5" cy="21.6" rx="2.6" ry="1.5" fill="#c4502c"/>`);
      break;
    case 'Saturn': {
      // Ring behind the planet, then the planet, then the front half of the ring.
      const ring = (half: 'back' | 'front') =>
        `<path d="M3 ${C} A13 4.6 0 0 ${half === 'back' ? 1 : 0} 29 ${C}" transform="rotate(-18 ${C} ${C})"
           fill="none" stroke="#cdb683" stroke-width="2.4"/>
         <path d="M3 ${C} A13 4.6 0 0 ${half === 'back' ? 1 : 0} 29 ${C}" transform="rotate(-18 ${C} ${C})"
           fill="none" stroke="#8f7a4e" stroke-width="0.6"/>`;
      g = ring('back') +
        `<defs><radialGradient id="g-saturn" cx="38%" cy="35%" r="70%"><stop offset="0" stop-color="#f6e7bd"/>
           <stop offset="1" stop-color="#c7a865"/></radialGradient></defs>
         <circle cx="${C}" cy="${C}" r="8" fill="url(#g-saturn)"/>
         <path d="M8.4 14.2 Q16 12.5 23.6 14.2" stroke="#d9be82" stroke-width="1.4" fill="none"/>` +
        ring('front');
      break;
    }
    case 'Uranus':
      g = disc('uranus', '#dff6f6', '#7cc4cf');
      break;
    case 'Neptune':
      g = disc('neptune', '#7fa4f2', '#2a4fb5',
        `<path d="M5 18 Q16 16 27 18" stroke="#5c83de" stroke-width="1.6" fill="none"/>
         <ellipse cx="13" cy="13" rx="2" ry="1.1" fill="#203f96" opacity="0.7"/>`);
      break;
  }
  return `<svg class="icon" viewBox="0 0 32 32" width="32" height="32" aria-hidden="true">${g}</svg>`;
}
