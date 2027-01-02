/// <reference path="./env.d.ts" />
import { type ReactNode, useId } from 'react';
import { umbilical } from './assets/pad-details';
import { BoosterWear } from './BoosterWear';
import { type Scar, scarRows, shipScars } from './core/wear';

/**
 * The rocket's drawing, one place for both of its lives: the host's resting icon and the
 * flier that lifts off from it (Rocket). Units are the flier's 24 x 40 frame: the body spans y 1 to 28.2 and the flame
 * lives below it; the icon crops the frame to the body (ICON_BOX), so both draw at the same scale about the same centre.
 * Colours come from the stylesheet (.rocket__body and its kin).
 */
export const ICON_BOX = '0 0 24 29.2';

/**
 * The hull's nose, shared with the 3D model (rocketParts3d noseProfile): a rounded cap, not the old point. In the 3D model's units the half
 * outline runs from the apex (0, 12.7) to the straight run (6, -4.4) as one cubic, radius control values 0, 1.5, 6, 6 and height 12.7, 12.7, 8, -4.4.
 * This frame's y runs down from the pivot (PIVOT_Y 14.6 in planet3d), so the apex is y 1.9 and the straight run starts at y 19; the body paths below
 * are that cubic about x 12. Keep the two in step: the art geometry test reads both.
 */
export const NOSE = { apexY: 1.9, runY: 19, r: [0, 1.5, 6, 6], y: [1.9, 1.9, 6.6, 19] } as const;

/** Bare stainless steel across a hull from `x0` to `x1`: dark at the edges, a soft sheen down the side toward the light. */
function Steel({ id, x0, x1 }: { id: string; x0: number; x1: number }) {
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={x0} y1="0" x2={x1} y2="0">
      <stop offset="0" className="rocket__steel-dark" />
      <stop offset="0.14" className="rocket__steel-base" />
      <stop offset="0.32" className="rocket__steel-hi" />
      <stop offset="0.52" className="rocket__steel-base" />
      <stop offset="0.86" className="rocket__steel-dark" />
      <stop offset="0.93" className="rocket__steel-base" />
      <stop offset="1" className="rocket__steel-dark" />
    </linearGradient>
  );
}

/** A mark's outline, kept inside the hull's own. */
function scarPath(m: Scar) {
  const rows = scarRows(m).map(([y, x, w]) => { const R = hullR(y)! - 0.25, in_ = (v: number) => Math.max(12 - R, Math.min(12 + R, v)); return [y, in_(x - w), in_(x + w)]; });
  return `M${[...rows.map(([y, l]) => `${f2(l!)} ${f2(y!)}`), ...rows.slice().reverse().map(([y, , r]) => `${f2(r!)} ${f2(y!)}`)].join(' L')}Z`;
}
/**
 * What its flights home have left on the tiles facing us (core/wear shipScars; the 3D hull paints the same, rocketParts3d): pale scars, ash white and
 * grey, most of them toward the nose. Each comes in over its own flight (--ship-wear, 0 to 3).
 */
function ShipWear() {
  return (
    <g className="rocket__wear">
      {shipScars(0).map((m, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
        <path key={i} data-scar={i} className={`rocket__${m.tone}`} d={scarPath(m)} fillOpacity={m.alpha} style={{ opacity: `clamp(0, calc(var(--ship-wear, 0) - ${m.k}), 1)` }} />
      ))}
    </g>
  );
}
/**
 * Every ship drawn on the page gets this one's marks. The flight writes them in (flight/touches): the drawing itself has no hooks, so it can be rendered
 * anywhere, and what it is rendered with never differs between the server and the page.
 */
export function paintScars(seed: number) {
  const marks = shipScars(seed);
  for (const el of document.querySelectorAll<SVGPathElement>('.rocket__wear [data-scar]')) el.setAttribute('d', scarPath(marks[Number(el.dataset.scar)]!));
}

export function RocketBody() {
  return (
    <>
      <path className="rocket__fin" d="M6 18 L1 27.5 L6 25.5 Z M18 18 L23 27.5 L18 25.5 Z" />
      <path className="rocket__body" d="M12 1.9 C13.5 1.9 18 6.6 18 19 L18 26 L6 26 L6 19 C6 6.6 10.5 1.9 12 1.9 Z" />
      <ShipWear />
      <circle className="rocket__window" cx="12" cy="12" r="2.8" />
      <rect className="rocket__nozzle" x="8.5" y="26" width="7" height="2.2" rx="0.6" />
    </>
  );
}

/**
 * The roll program's hull (Rocket, the flier only). The side view is flat, so the roll reads through the hull art: the hull is a
 * body of revolution (its outline never changes), black heat-shield tiles on the window's side and bare steel behind, carrying four fins a quarter turn apart, each placed by its
 * azimuth θ round the axis (θ 0 faces the viewer, 90 is the right-hand profile). A point at radius ρ, azimuth θ draws at x = 12 + ρ sin θ.
 * Fins facing away draw behind the hull in a lighter tone; facing the viewer they draw over it with a paper hairline (both are ink, so the
 * near fin would vanish against the hull otherwise). At roll 0 it is RocketBody exactly: the side fins at 90 and 270, the front and back
 * fins edge-on (no width), the steel on the far side, the window the same circle (as a path).
 */
const HULL_R: number[] = (() => {
  // Half-width of the hull every 0.25 units of y from 0 to 28 (the rounded nose, NOSE, then straight at 6).
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= 400; i++) {
    const t = i / 400, m = 1 - t;
    const b = (c: readonly number[]) => m * m * m * c[0]! + 3 * m * m * t * c[1]! + 3 * m * t * t * c[2]! + t * t * t * c[3]!;
    pts.push([b(NOSE.y), b(NOSE.r)]);
  }
  const out: number[] = [];
  for (let k = 0; k <= 112; k++) {
    const y = k / 4;
    if (y <= NOSE.apexY) { out.push(0); continue; }
    if (y >= NOSE.runY) { out.push(6); continue; }
    let j = 1;
    while (j < pts.length - 1 && pts[j]![0] < y) j++;
    const [y0, r0] = pts[j - 1]!, [y1, r1] = pts[j]!;
    out.push(r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0));
  }
  return out;
})();
/** The hull's half-width at drawing y (exported for the geometry test). */
export const hullR = (y: number) => {
  const k = Math.min(112, Math.max(0, y * 4)), i = Math.floor(k), f = k - i;
  return i >= 112 ? HULL_R[112] : HULL_R[i]! + (HULL_R[i + 1]! - HULL_R[i]!) * f;
};
const D2R = Math.PI / 180;
/** Half the width of the tiled side, degrees round the hull from the window (the 3D hull's TILES_DEG). */
const TILES = 80;
const f2 = (v: number) => v.toFixed(2);
export type RollFin = { d: string; front: boolean; tone: number; edge: number; steel: boolean };
export type RollArt = { fins: RollFin[]; win: string; steel: string };
/** The roll hull's parts at roll angle `phi` (degrees, positive turns the window to the right). */
export function rocketRollArt(phi: number): RollArt {
  const fins: RollFin[] = [];
  for (let k = 0; k < 4; k++) {
    const th = (phi + 90 + k * 90) * D2R, s = Math.sin(th), c = Math.cos(th);
    if (Math.abs(s) < 0.01) { fins.push({ d: '', front: c > 0, tone: 1, edge: 0, steel: false }); continue; }
    // The fin plate: root 18..25.5 on the hull (radius 6), tip out at radius 11, y 27.5.
    const d = `M${f2(12 + 6 * s)} 18 L${f2(12 + 11 * s)} 27.5 L${f2(12 + 6 * s)} 25.5 Z`;
    fins.push({ d, front: c > -1e-6, tone: c < 0 ? 1 - 0.38 * -c : 1, edge: c > 0 ? c : 0,
      // the face of the plate we see is tiled if it looks the way the window does; the fin on the window's own side is tiled all over, the one behind is bare
      steel: k % 2 ? k === 1 : s * (k ? -1 : 1) < 0 });
  }
  // The window: a 2.8-radius porthole round (12, 12) on the hull, each of its points carried round by the roll; the part that has gone round the back is pinned just inside the limb.
  const w = (phi * D2R) % (2 * Math.PI);
  const pts: string[] = [];
  let seen = false;
  for (let i = 0; i < 48; i++) {
    const b = (i / 48) * 2 * Math.PI, dx = 2.8 * Math.cos(b), y = 12 + 2.8 * Math.sin(b), R = hullR(y);
    const a = Math.asin(Math.max(-1, Math.min(1, dx / R!))) + w;
    if (Math.cos(a) > 0) seen = true;
    const aa = Math.cos(a) > 0 ? a : Math.sin(a) >= 0 ? Math.PI / 2 : -Math.PI / 2;
    // Kept 0.7 inside the limb, so the porthole going round never bites the hull's outline.
    pts.push(`${f2(12 + Math.max(-(R! - 0.7), Math.min(R! - 0.7, R! * Math.sin(aa))))} ${f2(y)}`);
  }
  const win = seen ? `M${pts.join(' L')} Z` : '';
  // The bare steel, all of the hull but the TILES each side of the window: what of it has come round into view, at either edge.
  const at = ((phi % 360) + 540) % 360 - 180; // where the middle of the tiles is, -180..180, 0 facing
  let steel = '';
  for (const turn of [0, -360]) {
    const lo = Math.max(at + TILES + turn, -90), hi = Math.min(at + 360 - TILES + turn, 90);
    if (hi - lo < 10.01) continue; // at rest: a sliver no wider than a hair
    const left: string[] = [], right: string[] = [];
    for (let y: number = NOSE.apexY; y < 26.01; y = y === NOSE.apexY ? 2 : y < 6 ? y + 0.5 : y + 2) {
      const R = hullR(y);
      left.push(`${f2(12 + R! * Math.sin(lo * D2R))} ${f2(y)}`);
      right.unshift(`${f2(12 + R! * Math.sin(hi * D2R))} ${f2(y)}`);
    }
    steel += `M${left.join(' L')} L${right.join(' L')} Z`;
  }
  return { fins, win, steel };
}

/** The flier's hull, drawn for the roll (Rocket rewrites the parts each frame of a roll from rocketRollArt). At rest it is RocketBody. */
export function RocketRollBody() {
  const id = useId().replace(/\W/g, '');
  const r = rocketRollArt(0);
  const fin = (f: RollFin, k: number, front: boolean) => <path key={k} data-fin={k} d={front === f.front ? f.d : ''} />;
  return (
    <>
      <defs><Steel id={id} x0={6} x1={18} /></defs>
      <g className="rocket__rfins rocket__rfins--back">{r.fins.map((f, k) => fin(f, k, false))}</g>
      <path className="rocket__body" d="M12 1.9 C13.5 1.9 18 6.6 18 19 L18 26 L6 26 L6 19 C6 6.6 10.5 1.9 12 1.9 Z" />
      <ShipWear />
      <path className="rocket__steel" d={r.steel} fill={`url(#${id})`} />
      <path className="rocket__window" d={r.win} />
      <rect className="rocket__nozzle" x="8.5" y="26" width="7" height="2.2" rx="0.6" />
      <g className="rocket__rfins rocket__rfins--front">{r.fins.map((f, k) => fin(f, k, true))}</g>
    </>
  );
}

export function RocketFlame() {
  return (
    <>
      <path className="rocket__flame" d="M8.5 27 C8.5 33 11 37 12 40 C13 37 15.5 33 15.5 27 Z" />
      <path className="rocket__core" d="M10.3 27 C10.3 31 11.4 33.5 12 35.5 C12.6 33.5 13.7 31 13.7 27 Z" />
    </>
  );
}

/**
 * Re-entry heat, drawn in the upright frame and turned with the rocket: in the belly flop (nose-left) the hull's local-left edge faces
 * the air. A thin sheath hugs that edge (hot near-white at the middle, orange to the accent at the ends, softly blurred) and four fine
 * tapering streaks sweep back from it. Intensity comes in as --pl (0 to 1) from Rocket; the hull itself is never redrawn.
 */
const BELLY_EDGE = 'M11.4 1 C9.2 1 6.4 3 5.6 8 C5.2 11 5 14 5 17.4 L0.1 27.8'; // the hull's outer left outline: nose curve, then out along the swept fin edge
export function RocketPlasma() {
  return (
    <>
      <defs>
        <linearGradient id="rocket-heat" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="28">
          <stop offset="0" className="rocket__heat-end" />
          <stop offset="0.5" className="rocket__heat-core" />
          <stop offset="1" className="rocket__heat-end" />
        </linearGradient>
        <linearGradient id="rocket-trail" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" className="rocket__trail-a" />
          <stop offset="1" className="rocket__trail-b" />
        </linearGradient>
      </defs>
      <g className="rocket__sheath">
        <path className="rocket__sheath-halo" d={BELLY_EDGE} />
        <path className="rocket__sheath-hot" d={BELLY_EDGE} />
      </g>
      <g className="rocket__trail">
        <path className="rocket__streak" d="M4.6 3.2 C10 0.4 20 -1.6 31 -3.6 C20 -0.2 10 2.4 5 5.2 Z" />
        <path className="rocket__streak" d="M1.2 26.6 C9 28.4 20 30 31 31.6 C20 29.6 9 28.4 1.4 28.4 Z" />
        <path className="rocket__streak" d="M5 9 C14 6 22 3.5 27 1.5 C22 5.6 14 9.6 5.2 11 Z" />
        <path className="rocket__streak" d="M5 19 C14 22 22 24.5 27 26.5 C22 22.4 14 18.4 5.2 17 Z" />
      </g>
    </>
  );
}

/**
 * A paper rim round the hull, drawn under it: where the catch tower's arms pass behind the rocket it parts hull from arm (paper on the
 * paper pill, so it is invisible anywhere else). The icon always carries it; the flier shows it only while it is caught (the stylesheet).
 */
export function RocketHalo() {
  return (
    <g className="rocket__halo">
      <path d="M6 18 L1 27.5 L6 25.5 Z M18 18 L23 27.5 L18 25.5 Z" />
      <path d="M12 1.9 C13.5 1.9 18 6.6 18 19 L18 26 L6 26 L6 19 C6 6.6 10.5 1.9 12 1.9 Z" />
    </g>
  );
}

/**
 * The catch tower (Starship's "chopsticks"). It stands on the
 * pill's nozzle line just right of the pad while the rocket is away, and folds away once the rocket is home. Units are the glyph's CSS px:
 * the box is the 20 x 20 icon slot plus 5 px to the right (the room the pill makes for it) and 2 px above (antenna and beacon), so the
 * viewBox is 0 -2 25 22. Rails, rungs, arms and carriage are whole-px rects (crisp at 1x); the chevrons and the knee brace are the only diagonals.
 * The parts move by CSS (the stylesheet, keyed on html[data-tower]): the mast rises from the nozzle line, the arms swing out from the
 * carriage (scaleX about x 18: full length closed, short when open, the far arm peeking above), the beacon lights last.
 */
export const TOWER_ARM_Y = 6; // arm rows 6..8: top chord, web, bottom chord; just above the pad rocket's window
export function CatchTower() {
  const ay = TOWER_ARM_Y;
  const rungs = [5, 9, 13, 17];
  return (
    <>
      <g className="tower__mast">
        <rect x="18" y="2" width="1" height="18" />
        <rect x="22" y="2" width="1" height="18" />
        <rect x="18" y="2" width="5" height="1" />
        <rect x="20" y="0" width="1" height="2" />
        {rungs.map((y) => <rect key={y} x="19" y={y} width="3" height="1" />)}
        {rungs.map((y) => <path key={`c${y}`} className="tower__brace" d={`M19 ${y - 3} L20.5 ${y - 0.6} L22 ${y - 3}`} />)}
        <rect x="17" y="19" width="7" height="1" />
        <rect className="tower__beacon" x="20" y="-1" width="1" height="1" />
        <g className="tower__carriage">
          <rect x="16" y={ay - 1} width="2" height="5" />
          <g className="tower__arms">
            <rect x="3" y={ay} width="15" height="1" />
            <rect x="3" y={ay + 2} width="15" height="1" />
            {[3, 9, 12, 15].map((x) => <rect key={x} x={x} y={ay + 1} width="1" height="1" />)}
            <path d={`M14 ${ay + 3} L15 ${ay + 3} L18 ${ay + 6} L18 ${ay + 7} Z`} />
          </g>
          <rect className="tower__far" x="13" y={ay - 2} width="5" height="1" />
        </g>
      </g>
    </>
  );
}

/**
 * The rocket's target (ScrollTarget): where the rocket flies, the scrollbar is hidden and this ringed planet stands in for
 * its thumb, most of it past the window's right edge. Units: the disc is r 50 round the origin in a -80 -80 160 160 box, drawn to the
 * tuned diameter (about 64 px); the ring is tilted 20 degrees, its far half behind the disc and its near half across it. Flat
 * like the rocket and the tower: four faint bands, darker streaks in them and one accent spot, under a shade crescent low left. The
 * planet turns: ScrollTarget slides `.target__spin` (one 200-unit period drawn twice) along the bands, so the spot and streaks cross the
 * disc and go dim behind the shade. Colours in the stylesheet (.target__*).
 */
/** The ring's bands, outside in: a faint outer haze, the main band, a soft gap, the bright inner band, two faint inner rings (radius, width, density). */
const RING: [number, number, number][] = [[78, 4, 0.22], [72, 6, 0.6], [62.5, 5, 0.72], [58.5, 2.5, 0.38], [55, 3, 0.2]];
/** Each band as a half ellipse: sweep 1 is the far half (drawn behind the disc), sweep 0 the near half (drawn across it). */
const ringArcs = (sweep: 0 | 1) => RING.map(([rx, w, o]) => (
  <path key={rx} d={`M-${rx} 0 A${rx} ${rx / 4} 0 0 ${sweep} ${rx} 0`} strokeWidth={w} strokeOpacity={o} />
));

/** The colour band sits on the spot's latitude (the spot is at y 5 in the tilted frame): it spans y -5..15, faded at both edges. */
const ZONE_Y = -5, ZONE_H = 20;
/** One period (200 units, features kept inside +-98 so the copy a period over joins it) of the band's lighter cloud lenses and of its deeper swirl line. */
function ZoneLenses() {
  return (
    <>
      <rect x="-88" y="1.5" width="46" height="3.4" rx="1.7" />
      <rect x="-32" y="6.8" width="34" height="3.6" rx="1.8" />
      <rect x="12" y="0" width="58" height="3" rx="1.5" />
      <rect x="-10" y="10" width="24" height="2.6" rx="1.3" />
      <rect x="70" y="5" width="26" height="3.4" rx="1.7" />
    </>
  );
}
function ZoneWave() {
  return (
    <>
      <path className="target__zone-line" d="M-98 5 q12.5 -5 25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0" />
      <ellipse cx="-62" cy="7.4" rx="13" ry="2.2" />
      <ellipse cx="2" cy="2.6" rx="16" ry="1.8" />
      <ellipse cx="48" cy="8.4" rx="14" ry="2" />
    </>
  );
}

/**
 * A moon of the target planet (ScrollTarget keeps two, orbiting it in layers behind and in front of the planet): a small, slightly
 * lumpy rock, drawn in a -10 -10 20 20 box. `seed` picks its outline (eight radii, never round, closed through smooth curves); the lit part is
 * the same outline pulled toward the upper right, so the shade falls low left like the planet's.
 */
export function moonOutline(seed: number): string {
  // A potato: a circle pushed out by a few low harmonics (elongation, a lobe, a flat side) at phases taken from the seed, plus a little per-point noise; never round, never spiky.
  const n = 12, pts: [number, number][] = [];
  let a = seed * 9301 + 49297;
  const rnd = () => { a = (a * 9301 + 49297) % 233280; return a / 233280; };
  const p2 = rnd() * Math.PI * 2, p3 = rnd() * Math.PI * 2, p5 = rnd() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2;
    const rad = 8.2 * (1 + 0.17 * Math.cos(2 * ang + p2) + 0.1 * Math.cos(3 * ang + p3) + 0.05 * Math.cos(5 * ang + p5) + (rnd() - 0.5) * 0.07);
    pts.push([Math.cos(ang) * rad, Math.sin(ang) * rad]);
  }
  // Catmull-Rom through the points, as cubic Beziers.
  const P = (i: number) => pts[(i + n) % n];
  let d = `M${P(0)![0].toFixed(2)} ${P(0)![1].toFixed(2)}`;
  for (let i = 0; i < n; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    d += `C${(p1![0] + (p2![0] - p0![0]) / 6).toFixed(2)} ${(p1![1] + (p2![1] - p0![1]) / 6).toFixed(2)} ${(p2![0] - (p3![0] - p1![0]) / 6).toFixed(2)} ${(p2![1] - (p3![1] - p1![1]) / 6).toFixed(2)} ${p2![0].toFixed(2)} ${p2![1].toFixed(2)}`;
  }
  return `${d}Z`;
}
export function TargetMoon({ seed }: { seed: number }) {
  const d = moonOutline(seed);
  return (
    <g>
      <path className="moon__body" d={d} />
      <path className="moon__lit" d={d} transform="translate(1.1 -1.1) scale(0.8)" />
      <ellipse className="moon__crater" cx="-2.6" cy="2.2" rx="1.5" ry="1.2" />
    </g>
  );
}

export function TargetPlanet() {
  return (
    <g className="target__art">
      <defs>
        <clipPath id="scroll-target-disc"><circle r="50" /></clipPath>
        {/* the ring is dust and ice, not a hoop: every band is blurred so no edge is ever hard */}
        <filter id="scroll-target-feather" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="1.1" /></filter>
        {/* the colour band's soft top and bottom edges: a mask, so the weather in it fades out into the bands round it */}
        <linearGradient id="scroll-target-zone-fade" gradientUnits="userSpaceOnUse" x1="0" y1={ZONE_Y} x2="0" y2={ZONE_Y + ZONE_H}>
          <stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="0.3" stopColor="#fff" /><stop offset="0.7" stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="scroll-target-zone-mask" maskUnits="userSpaceOnUse" x="-100" y={ZONE_Y} width="200" height={ZONE_H}>
          <rect x="-100" y={ZONE_Y} width="200" height={ZONE_H} fill="url(#scroll-target-zone-fade)" />
        </mask>
      </defs>
      <g className="target__ring" transform="rotate(20)" filter="url(#scroll-target-feather)">{ringArcs(1)}</g>
      <g clipPath="url(#scroll-target-disc)">
        <rect className="target__lit" x="-60" y="-60" width="120" height="120" />
        <g transform="rotate(20)">
          <g className="target__bands">
            <rect x="-90" y="-31" width="180" height="7" />
            <rect x="-90" y="-12" width="180" height="13" />
            <rect x="-90" y="12" width="180" height="6" />
            <rect x="-90" y="30" width="180" height="10" />
          </g>
          {/* the band behind the spot, in a lighter shade of the accent: its weather runs at its own speeds (ScrollTarget moves the two layers apart) */}
          <g mask="url(#scroll-target-zone-mask)">
            <rect className="target__zone" x="-100" y={ZONE_Y} width="200" height={ZONE_H} />
            <g className="target__zone-a"><ZoneLenses /><g transform="translate(200 0)"><ZoneLenses /></g></g>
            <g className="target__zone-b"><ZoneWave /><g transform="translate(200 0)"><ZoneWave /></g></g>
          </g>
          <g className="target__spin">
            <g>
          <ellipse className="target__accent" cx="-24" cy="5" rx="7" ry="3.6" />
          <rect className="target__streak" x="-78" y="-29" width="30" height="4" rx="2" />
          <rect className="target__streak" x="10" y="-10" width="44" height="6" rx="3" />
          <rect className="target__streak" x="-60" y="13" width="22" height="4" rx="2" />
          <rect className="target__streak" x="40" y="32" width="36" height="6" rx="3" />
          <rect className="target__streak" x="-14" y="31" width="18" height="4" rx="2" />
            </g>
            <g transform="translate(200 0)">
          <ellipse className="target__accent" cx="-24" cy="5" rx="7" ry="3.6" />
          <rect className="target__streak" x="-78" y="-29" width="30" height="4" rx="2" />
          <rect className="target__streak" x="10" y="-10" width="44" height="6" rx="3" />
          <rect className="target__streak" x="-60" y="13" width="22" height="4" rx="2" />
          <rect className="target__streak" x="40" y="32" width="36" height="6" rx="3" />
          <rect className="target__streak" x="-14" y="31" width="18" height="4" rx="2" />
            </g>
          </g>
        </g>
        {/* the night side: the disc outside the lit circle, over the turning features so they dim as they go round */}
        <path className="target__shade" fillRule="evenodd" d="M-50 0 A50 50 0 1 0 50 0 A50 50 0 1 0 -50 0 Z M64 -9 A51 51 0 1 0 -38 -9 A51 51 0 1 0 64 -9 Z" />
      </g>
      <g className="target__ring" transform="rotate(20)" filter="url(#scroll-target-feather)">
        {ringArcs(0)}
        {/* a glint that runs along the near ring, faster while the planet spins up */}
        <path className="target__glint" d="M-62.5 0 A62.5 15.6 0 0 0 62.5 0" />
      </g>
      {/* the grab area: the disc and the ring's near reach (clipped with the drawing at the window's edge) */}
      <circle className="target__hit" r="56" />
    </g>
  );
}

/*
 * The booster pad: the booster, the truck that brings it, the mount and the tall catch tower. One frame of units for all of it (the
 * rocket art's 24 wide: x 12 is the pad's axis, y 29.56 the button's top). Each part that moves is an <svg> of its own over the same
 * box, so its moves are compositor transforms; the pad's stage (stage/padStage) finds them by data-pad and places them, the stylesheet
 * sizes the box. core/scene.ts says where everything stands.
 */
export const PAD_BOX = { x: -20, y: -53, w: 170, h: 82.56 } as const;
const PAD_VIEW = `${PAD_BOX.x} ${PAD_BOX.y} ${PAD_BOX.w} ${PAD_BOX.h}`;
const Part = ({ name, children }: { name: string; children: ReactNode }) => (
  <svg className={`pad__part pad__${name}`} data-pad={name} viewBox={PAD_VIEW} focusable="false">{children}</svg>
);

const BOOSTER_ENGINES = 'M6.1 25.8h2.6l0.5 2.4h-3.6z M10.7 25.8h2.6l0.5 2.4h-3.6z M15.3 25.8h2.6l0.5 2.4h-3.6z';
const BOOSTER_HULL = 'M6 -16.3 Q6 -16.8 6.5 -16.8 H17.5 Q18 -16.8 18 -16.3 V20.5 L19.1 25.4 V25.8 H4.9 V25.4 L6 20.5 Z';
/** The hull is rings welded one on the next: the seams between them (the 3D hull's RING apart), and the raceway down its side. */
const BOOSTER_SEAMS = `${Array.from({ length: 13 }, (_, i) => `M6 ${(-10.2 + 2.4 * i).toFixed(1)}h12v0.2h-12z`).join(' ')} M15.9 -11.6h0.3v31.4h-0.3z`;
/** The booster's paper outline: hull, fins and bells as one shape. */
export const BOOSTER_OUTLINE = `${BOOSTER_HULL} M6 -10.8H1.2V-6H6Z M18 -10.8H22.8V-6H18Z ${BOOSTER_ENGINES}`;
/**
 * The booster's keyline: its outline from one bell's outer corner up round the fins and the rim and down to the other, open at the tail as the
 * 3D booster's is (booster3d KEY). It is drawn under the body, so only its outer half shows, and only where the booster is small and away from
 * home: on the barge (the stylesheet) and in the far tower's arms (flight/padDepth). Its strength is the --rocket-keyline tune.
 */
const BOOSTER_KEYLINE = 'M5.6 28.2L4.9 25.8V25.4L6 20.5V-6H1.2V-10.8H6V-16.3Q6 -16.8 6.5 -16.8H17.5Q18 -16.8 18 -16.3V-10.8H22.8V-6H18V20.5L19.1 25.4V25.8L18.4 28.2';
/** The booster, its bells at the ship's nozzle line (y 28.2). */
export function BoosterBody() {
  const id = useId().replace(/\W/g, '');
  return (
    <>
      <defs><Steel id={id} x0={5.6} x1={18.4} /></defs>
      <path className="pad__keyline" d={BOOSTER_KEYLINE} />
      <path className="pad__muted" d={BOOSTER_ENGINES} />
      <path d={BOOSTER_HULL} fill={`url(#${id})`} />
      <path className="pad__ink" fillOpacity="0.2" d={BOOSTER_SEAMS} />
      <path className="pad__paper" d="M7.35 -15.4h2.2v2.8h-2.2z M10.9 -15.4h2.2v2.8h-2.2z M14.45 -15.4h2.2v2.8h-2.2z" />
      <BoosterWear />
      <g className="rocket__bfins">
        <path className="pad__steel" d="M6 -10.8H1.2V-6H6Z M18 -10.8H22.8V-6H18Z" />
        <path className="pad__paper" d="M2.3 -9.7H4.9V-7.1H2.3Z M19.1 -9.7H21.7V-7.1H19.1Z" />
      </g>
    </>
  );
}

/** The mast and the road are drawn in whole px of the 20 px glyph at its pad size, then brought into the frame. */
const PX = 'translate(12 29.56) scale(1.697674)';
/** The road: a thin deck on a truss from the pad to past the window's edge (the window cuts it). */
const DECK_END = 75.5;
const TRUSS = `M5.5 1.1${Array.from({ length: 15 }, (_, i) => `L${(5.5 + (i + 0.5) * (70 / 15)).toFixed(2)} 3.6L${(5.5 + (i + 1) * (70 / 15)).toFixed(2)} 1.1`).join('')} M7.83 3.6H${DECK_END}`;
const RUNGS = Array.from({ length: 10 }, (_, i) => -2.2 - 4 * i);
/** The far tower's rungs under its top one: every other rung's worth, as many as the mast can ever need. */
const FAR_RUNGS = Array.from({ length: 7 }, (_, i) => i + 1);
const CHEVRONS = Array.from({ length: 10 }, (_, i) => -5.2 - 4 * i);
const REAR_BEAM = 'M8.3 31.26H25.59V33.81H8.3Z M18.78 33.81H21.18L25.58 38.21V40.61Z';
/** The one arm in front of a held booster, its grip hooking the far side; the grid fins rest on it. */
const FRONT_ARM = 'M.12 30.3H2.4V31.26H25.59V33.81H2.4V34.9H.12Z';

/** Behind the vehicles: the road, the mast, the arms' carriage, the mount and the truck (it backs in: the cab stays clear of the stack). */
export function PadBack() {
  return (
    <>
    <span className="pad" aria-hidden="true">
      <Part name="deck">
        <g transform={PX}>
          <path className="pad__truss-halo" d={TRUSS} />
          <path className="pad__truss" d={TRUSS} />
          <path className="pad__ink pad__road" d={`M5.5 -.2H${DECK_END}V1.3H5.5Z`} />
        </g>
      </Part>
    </span>
    <span className="pad pad--clip" aria-hidden="true">
      <Part name="mast">
        <g transform={PX}>
          <rect className="pad__paper" x="7.4" y="-44" width="6.2" height="44" />
          <rect className="pad__ink" data-rail="8" x="8" y="-44" width="1" height="44.8" />
          <rect className="pad__ink" data-rail="12" x="12" y="-44" width="1" height="44.8" />
          <rect className="pad__ink" data-rung="-44" x="8" y="-44" width="5" height="1" />
          <rect className="pad__ink" x="10" y="-46" width="1" height="2" />
          {/* the lattice, and what stands in for it when the pad is far off: a few even rungs from rail to rail, which flight/padDepth puts on whole pixels */}
          <g className="pad__lattice">
            {RUNGS.map((y) => <rect className="pad__ink" data-rung={y} key={y} x="9" y={y} width="3" height="1" />)}
            {CHEVRONS.filter((y) => y > -42).map((y) => <path className="pad__brace" key={y} d={`M9 ${y}L10.5 ${y + 2.4}L12 ${y}`} />)}
          </g>
          <g className="pad__simple">
            {FAR_RUNGS.map((k) => <rect className="pad__ink" data-far={k} key={k} x="8" y={-44 + 8 * k} width="5" height="1" />)}
          </g>
          <rect className="pad__accent pad__beacon" x="10" y="-47" width="1" height="1" />
        </g>
      </Part>
      <Part name="footing"><g transform={PX}><rect className="pad__ink" x="7" y="-.8" width="7" height=".8" /></g></Part>
      <Part name="beam"><path className="pad__ink" d={REAR_BEAM} /></Part>
      <Part name="carriage"><path className="pad__ink" d="M23.2 30.58H25.59V36.36H23.2Z" /></Part>
      <Part name="mount"><path className="pad__ink pad__edge" d="M2.7 23.79H21.3L23 29.56V38.73H18.75V29.56L17.05 25.83H6.95L5.25 29.56V38.73H1V29.56Z" /></Part>
      <Part name="truck">
        <path className="pad__outline" d="M30.54 21.41H.12V24.47H30.54ZM39.06 24.47V18Q39.06 15.2 36.26 15.2H30.54V24.47Z" />
        <path className="pad__ink" d="M30.54 21.41H.12V24.47H30.54Z M39.06 24.47V18Q39.06 15.2 36.26 15.2H30.54V24.47Z" />
        <path className="pad__paper" d="M37.36 16.9H32.24V21.41H37.36Z" />
        {/* each wheel is a part of its own inside the truck's: the stage widens it under a load (core/scene TYRES) */}
        {[2.8, 10, 18.8, 26, 34.8].map((cx, i) => <circle className="pad__ink pad__tyre" data-pad={`tyre${i}`} key={cx} cx={cx} cy="26.93" r="2.63" />)}
      </Part>
    </span>
    </>
  );
}

/** Between the pad and the vehicles: the booster's paper outline, and what it rests on painted again over it. */
export function PadUnder() {
  return (
    <span className="pad pad--clip" aria-hidden="true">
      <Part name="halo"><path className="pad__outline pad__outline--wide" d={BOOSTER_OUTLINE} /></Part>
      <Part name="lintel"><path className="pad__ink" d="M2.7 23.79H21.3L21.9 25.83H2.1Z" /></Part>
      <Part name="bed"><path className="pad__ink" d="M30.54 21.41H.12V24.47H30.54Z" /></Part>
    </span>
  );
}

/** The booster on the pad, over the ship it carries (the ship's nozzle tucks behind its top). */
export function PadBooster() {
  return (
    <span className="pad" aria-hidden="true">
      <Part name="booster">
        <BoosterBody />
      </Part>
    </span>
  );
}

/**
 * In front of a booster the arms hold; and the service hose from the mast's near rail to the ship (assets/pad-details), drawn about its pin
 * and over the ship's paper outline, which would part it from the hull. The pad's stage turns and folds it (core/scene hoseAt).
 */
export function PadFront() {
  return (
    <span className="pad pad--front" aria-hidden="true">
      <Part name="front"><path className="pad__ink pad__edge" d={FRONT_ARM} /></Part>
      <Part name="umbilical">
        <g transform={`translate(${umbilical.pin[0]} ${umbilical.pin[1]})`}>
          <path className="pad__hose" d={umbilical.hose} />
          <path className="pad__ink" d={umbilical.ferrule} />
          <path className="pad__accent" d={umbilical.band} />
        </g>
      </Part>
    </span>
  );
}
