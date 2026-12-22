import type { EnvironmentConfig } from '../environments/types';
import type { VehicleConfig } from '../vehicle/types';

/** A tiny landscape drawn from the environment's own colours. */
export function environmentArt(env: EnvironmentConfig): string {
  const { lighting: l, terrain: t, trail, plants } = env;
  const id = `sky-${env.id}`;
  const trees = plants.find((p) => p.solid && p.kind !== 'rock')!;
  const shapes = { mesa: mesaArt, pine: pineArt, snowPine: pineArt } as Record<string, (x: number, y: number, s: number, c: string) => string>;
  const draw = shapes[trees.kind] ?? roundArt;
  const tint = (i: number) => (trees.kind === 'snowPine' ? '#4c7470' : trees.tints[i % trees.tints.length]);
  const coast = t.coast;
  return `<svg viewBox="0 0 160 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${l.skyTop}"/><stop offset="0.72" stop-color="${l.skyHorizon}"/></linearGradient></defs>
    <rect width="160" height="90" fill="url(#${id})"/>
    ${env.aurora ? auroraArt(env.aurora.low, env.aurora.high) : `<circle cx="118" cy="${l.sunDirection[1] > 0.4 ? 18 : 42}" r="8" fill="${l.sun}" opacity="0.95"/>`}
    <path d="M0 60 Q40 42 84 54 T160 48 V90 H0Z" fill="${t.colorHigh}" opacity="0.75"/>
    ${coast ? `<path d="M0 56 H74 L62 90 H0Z" fill="${coast.shallow}"/>` : ''}
    ${draw(104, 60, 1, tint(0))}${draw(124, 64, 1.35, tint(1))}${coast ? '' : draw(30, 64, 1.2, tint(2))}
    <path d="${coast ? 'M74 62 Q110 58 160 66 V90 H58Z' : 'M0 70 Q50 58 92 68 T160 66 V90 H0Z'}" fill="${t.colorLow}"/>
    <path d="M84 90 Q104 76 92 67 L95 67 Q112 76 104 90Z" fill="${trail.color}"/>
  </svg>`;
}

const pineArt = (x: number, y: number, s: number, c: string) =>
  `<path d="M${x} ${y - 24 * s}l${7 * s} ${26 * s}h${-14 * s}Z" fill="${c}"/>`;
const roundArt = (x: number, y: number, s: number, c: string) =>
  `<path d="M${x - 1} ${y - 8 * s}h2v${12 * s}h-2Z" fill="#7a5c4c"/><circle cx="${x}" cy="${y - 12 * s}" r="${8 * s}" fill="${c}"/>`;
const mesaArt = (x: number, y: number, s: number, c: string) =>
  `<path d="M${x - 13 * s} ${y + 6}l${4 * s} ${-25 * s}h${17 * s}l${5 * s} ${25 * s}Z" fill="${c}"/>`;
const auroraArt = (low: string, high: string) => `
  <path d="M-5 34 Q30 18 70 32 T165 20" fill="none" stroke="${high}" stroke-width="16" opacity="0.28"/>
  <path d="M-5 40 Q30 24 70 38 T165 26" fill="none" stroke="${low}" stroke-width="6" opacity="0.75"/>`;

/** The drawing cropped to the car, for small sizes. Twice as wide as it is high. */
export function vehicleClose(vehicle: VehicleConfig): string {
  return vehicleArt(vehicle).replace('0 0 160 72', '20 7 122 61');
}

/** The same drawing, small and on a pale tile, so it stands out on anything. */
export function vehicleTile(vehicle: VehicleConfig): string {
  return `<span class="car-tile">${vehicleClose(vehicle)}</span>`;
}

/** Side view of a car, drawn from the same outline the 3D model uses. */
export function vehicleArt({ shape: s, colors: c }: VehicleConfig): string {
  const x = (z: number) => (80 + z * 27).toFixed(1);
  const y = (h: number) => (66 - h * 27).toFixed(1);
  const path = (points: [number, number][]) => `M${points.map(([z, h]) => `${x(z)} ${y(h)}`).join('L')}Z`;
  const front = s.bodyProfile[0][0];
  const rear = s.bodyProfile[s.bodyProfile.length - 1][0];
  const middle = s.cabinProfile.reduce((sum, p) => sum + p[0], 0) / s.cabinProfile.length;
  const heights = s.cabinProfile.map((p) => p[1]);
  const centre = (Math.min(...heights) + Math.max(...heights)) / 2;
  const glass = s.cabinProfile.map(([z, h]): [number, number] => [middle + (z - middle) * 0.8, centre + (h - centre) * 0.62]);
  const roof = Math.max(...heights);
  const wheel = (z: number) => `<circle cx="${x(z)}" cy="${y(s.wheelRadius)}" r="${s.wheelRadius * 27}" fill="${c.tyre}"/>
    <circle cx="${x(z)}" cy="${y(s.wheelRadius)}" r="${s.wheelRadius * 15}" fill="${c.rim}"/>`;
  const box = (z: number, h: number, w: number, t: number, color: string) =>
    `<rect x="${x(z)}" y="${y(h)}" width="${w * 27}" height="${t * 27}" rx="2" fill="${color}"/>`;
  return `<svg viewBox="0 0 160 72" aria-hidden="true">
    ${s.roofRack ? box(s.pillarZ - 0.45, roof + 0.32, 0.8, 0.26, '#8a5a3c') + box(s.pillarZ - 0.6, roof + 0.08, 1.1, 0.05, c.trim) : ''}
    ${s.spareWheel ? box(rear - 0.26, s.headlight.y + 0.62, 0.24, 0.72, c.tyre) : ''}
    ${s.bed ? box(s.bed.rear + 0.5, s.bed.rail + 0.3, 1, 0.5, '#dcb964') : ''}
    <path d="${path(s.cabinProfile)}" fill="${c.body}" stroke="${c.body}" stroke-width="2" stroke-linejoin="round"/>
    <path d="${path(glass)}" fill="${c.glass}"/>
    <path d="${path([[rear, s.sillHeight], [front, s.sillHeight], ...s.bodyProfile])}" fill="${c.body}" stroke="${c.body}" stroke-width="2" stroke-linejoin="round"/>
    ${s.bed ? box(s.bed.rear, s.bed.rail, s.bed.front - s.bed.rear, s.bed.rail - s.bed.floor + 0.05, c.body) : ''}
    ${box(front - 0.06, s.headlight.y + 0.12, 0.1, 0.24, '#fff2cc')}${box(rear - 0.03, s.taillight.y + 0.12, 0.09, 0.24, '#c6473a')}
    ${wheel(s.wheelbase / 2)}${wheel(-s.wheelbase / 2)}
  </svg>`;
}
