/**
 * The booster under the 3D ship: bare stainless steel and a paper halo, a hull the ship's width with a flared tail, a vented hot-staging ring you
 * can see daylight through, four lattice grid fins and five bells. It lives in the ship's units (the 24 x 40 drawing of RocketArt), its origin
 * at its own middle, so a pose from core/boosterPath is used as it is.
 *
 * Two places it can be. Stacked: a child of the ship's group, drawn in the ship's pass, so it turns, banks and leans with it. Free: in a scene
 * of its own, drawn by `paint` through a second camera whose axis runs through the booster (the ship's camera follows the ship, and would
 * show a booster a screen away from it with the stretch of a wide lens). On the first free frames the difference between where it was
 * stacked and where the path says it is dies away, so parting has no jump.
 *
 * Draw calls: halo, hull, bells, fins (merged, rebuilt only when they move), the two flame shells, the exhaust puffs, the bells' glow after
 * cutoff, and the staging flash; and, only while it is free and small on the page, the keyline (KEY). The hull, fin and bell materials are
 * the ship's own shaders with the ship's uniforms (light, palette), with the look's weight their own.
 *
 * Hot staging (assets/staging-light), about 300 ms on the staging clock: a white light deep in the ring, seen through the opening that faces
 * us and then the ones beside it; a narrow glint that crosses the steel under the ring the way the hull is rolling; the two side jets; and
 * the ship's exhaust let out as the gap opens (`reveal`). The light and the glint are white and are drawn only inside the ring and on the
 * hull's own face; the jets are cut where they would cross the hull, so the steel stays steel and the pink stays on the exhaust.
 *
 * Steering (assets/fins): on its way home the fins swing about their stalks a moment before the body turns, most of all just before the
 * landing burn, and come back as it settles. The pair across the screen shows it, whichever pair the roll has put there.
 */
import {
  BoxGeometry, BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh,
  type Object3D, PerspectiveCamera, Quaternion, Scene, Shape, ShapeGeometry, ShaderMaterial, Vector3, type WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { finAngle, finDemand } from './assets/fins';
import { looks } from './assets/looks';
import { frontOpening, hotStage, ring, stageValue } from './assets/staging-light';
import { createFlame3D, FLAME_LEN, type Flame3, type Puff3 } from './flame3d';
import { HALF_LEN, PIVOT_GAP, REACH } from './core/boosterPath';
import { wear } from './core/wear';
import { createSoot3D } from './soot3d';
import type { Palette } from './planet3d';
import type { RocketParts } from './rocketParts3d';

const D2R = Math.PI / 180;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (k: number) => { const t = clamp(k, 0, 1); return t * t * (3 - 2 * t); };
/** Seconds for the difference between stacked and path pose to die away after parting. */
const CARRY = 0.3;

// ---- geometry, in model units: x across, y toward the nose, the booster's middle at the origin (art y = 5.7 - y) ----
const R_HULL = 6, R_FLARE = 7.1, Y_TAIL = -20.1, Y_DECK = 17.5, Y_TOP = 22.5;
const FIN = 4.8, FIN_Y = 14.1, BELLS_AT: [number, number][] = [[0, 0], [4.6, 0], [-4.6, 0], [0, 4.6], [0, -4.6]];

const shell = (top: number, bottom: number, y0: number, y1: number, seg = 48, from = 0, arc = Math.PI * 2) =>
  new CylinderGeometry(top, bottom, y1 - y0, seg, 1, true, from, arc).translate(0, (y0 + y1) / 2, 0);

/** Merge static geometry into one (and drop the pieces). */
function merged(parts: BufferGeometry[]) {
  const flat = parts.map((p) => (p.index ? p.toNonIndexed() : p));
  for (const f of flat) f.deleteAttribute('uv');
  const out = mergeGeometries(flat);
  for (const p of [...parts, ...flat]) p.dispose();
  return out;
}

function hullGeometry() {
  const parts: BufferGeometry[] = [
    new CircleGeometry(R_FLARE, 48).rotateX(Math.PI / 2).translate(0, Y_TAIL, 0),
    shell(R_FLARE, R_FLARE, Y_TAIL, -19.7),
    shell(R_HULL, R_FLARE, -19.7, -14.8),
    shell(R_HULL, R_HULL, -14.8, Y_DECK),
    // the deck under the ship's nozzle
    new CircleGeometry(R_HULL, 48).rotateX(-Math.PI / 2).translate(0, Y_DECK, 0),
    // the ring: a band, ten posts, a band and the chamfered rim; open above, where the ship's nozzle sits
    shell(R_HULL, R_HULL, Y_DECK, 18.3),
    shell(R_HULL, R_HULL, 21.1, 21.9),
    shell(5.7, R_HULL, 21.9, Y_TOP),
  ];
  // ten openings, one dead ahead and one dead astern, so that daylight shows straight through
  for (let k = 0; k < 10; k++) parts.push(shell(R_HULL, R_HULL, 18.3, 21.1, 3, (k * 36 + 11) * D2R, 14 * D2R));
  return merged(parts);
}

const bellGeometry = () => merged(BELLS_AT.map(([x, z]) => shell(1.25, 1.75, -HALF_LEN, Y_TAIL, 20).translate(x, 0, z)));

/** One grid fin lying in x (0 at the hull, outward) and y: a frame, both diagonals and the diamond between the middles of its sides. */
function latticeGeometry() {
  const F = 0.75, B = 0.42, half = FIN / 2, inner = half - F + 0.15;
  const box = (w: number, h: number, d: number, x: number, y: number, rz = 0) => new BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, 0);
  const parts = [
    box(FIN, F, 0.7, half, half - F / 2), box(FIN, F, 0.7, half, -half + F / 2),
    box(F, FIN - 2 * F, 0.7, F / 2, 0), box(F, FIN - 2 * F, 0.7, FIN - F / 2, 0),
  ];
  // lines y = s (x - half) + c, clipped to the inner square
  for (const s of [1, -1]) for (const c of [-inner, 0, inner]) {
    const x0 = Math.max(-inner, s > 0 ? -inner - c : c - inner), x1 = Math.min(inner, s > 0 ? inner - c : c + inner);
    if (x1 - x0 < 0.2) continue;
    const mx = (x0 + x1) / 2;
    parts.push(box((x1 - x0) * Math.SQRT2, B, 0.5, half + mx, s * mx + c, (s * Math.PI) / 4));
  }
  return merged(parts);
}

/** The flat silhouette grown by 1 unit (the drawing's paper stroke): hull and bells first, the fins last so a folded set can be left out. */
function haloGeometry() {
  const hull = new Shape();
  const side: [number, number][] = [[R_FLARE, Y_TAIL], [R_FLARE, -19.7], [R_HULL, -14.8], [R_HULL, 21.9], [5.7, Y_TOP]];
  hull.moveTo(-R_FLARE, Y_TAIL);
  for (const [x, y] of side) hull.lineTo(x, y);
  for (const [x, y] of side.slice().reverse()) hull.lineTo(-x, y);
  const bells = [-4.6, 0, 4.6].map((x) => {
    const s = new Shape();
    s.moveTo(x - 1.3, Y_TAIL); s.lineTo(x + 1.3, Y_TAIL); s.lineTo(x + 1.8, -HALF_LEN); s.lineTo(x - 1.8, -HALF_LEN);
    return s;
  });
  const fins = [1, -1].map((sg) => {
    const s = new Shape();
    s.moveTo(sg * R_HULL, FIN_Y - FIN / 2); s.lineTo(sg * (R_HULL + FIN), FIN_Y - FIN / 2); s.lineTo(sg * (R_HULL + FIN), FIN_Y + FIN / 2); s.lineTo(sg * R_HULL, FIN_Y + FIN / 2);
    return s;
  });
  const offs: [number, number][] = [[0, 0]];
  for (let k = 0; k < 12; k++) offs.push([Math.cos((k / 12) * 2 * Math.PI), Math.sin((k / 12) * 2 * Math.PI)]);
  const out: number[] = [];
  let body = 0;
  for (const shapes of [[hull, ...bells], fins]) {
    const g = new ShapeGeometry(shapes).toNonIndexed();
    const p = g.getAttribute('position').array;
    for (const [ox, oy] of offs) for (let i = 0; i < p.length; i += 3) out.push(p[i]! + ox, p[i + 1]! + oy, 0);
    g.dispose();
    body ||= out.length / 3;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(out, 3));
  return { geo, body };
}

/**
 * The keyline: an ink line round the free booster's outline, for when it is small on the page. Bare steel on paper is a pale smear at the size
 * it lands at, beside a barge and a tower drawn in ink. The line is `px` window px wide at any size of the booster (under one px, about the
 * weight of the barge's stroke; never more than `reach` units), lies wholly outside the hull, and comes on as the booster gets small: none of
 * it while the booster is drawn at `near` px per unit or more (lit steel that size reads by itself), all of it from `far` down, which is the
 * size it stands at on the barge and in the far tower's arms. It is the outline alone and not the halo's filled shape: a fill behind the hull
 * would show as ink through the ring's openings and the fins' lattice, where there is daylight. The tail end is left open: the flame comes out
 * there and the bells are dark already.
 */
export const KEY = { px: 0.9, far: 0.62, near: 1.15, reach: 3 } as const;
/** How much of the keyline is drawn on a booster seen at `u` px per unit (0 to 1), and how far out of the hull it reaches there, in units. */
export const keyNear = (u: number) => 1 - smooth((u - KEY.far) / (KEY.near - KEY.far));
export const keyGrow = (u: number) => Math.min(KEY.reach, KEY.px / Math.max(u, 1e-3));
/** The outline has this many corners: nine up the right side from the bells to the rim, and the same back down the left. */
export const KEY_PTS = 18;
const keyPath = new Float32Array(KEY_PTS * 2);
/**
 * Write the keyline's strip into `out` (x, y, z for 2 * KEY_PTS points): each corner of the outline as it stands on the hull, then the same
 * corner `g` units out along its miter. `finW` is how far the fins stand out of the hull as seen (the roll turns them) and `finH` half their
 * height as seen (they tilt to steer). Nothing is made here: it runs while the booster flies.
 */
export function keyOutline(out: Float32Array, g: number, finW: number, finH: number) {
  const p = keyPath, w = Math.max(finW, 0.02), f0 = FIN_Y - finH, f1 = FIN_Y + finH;
  // up the right side: the bells' outer corner, the flare, the hull, round the fin, the hull again, the rim
  p[0] = 6.4; p[1] = -HALF_LEN; p[2] = R_FLARE; p[3] = Y_TAIL; p[4] = R_HULL; p[5] = -14.8; p[6] = R_HULL; p[7] = f0; p[8] = R_HULL + w; p[9] = f0;
  p[10] = R_HULL + w; p[11] = f1; p[12] = R_HULL; p[13] = f1; p[14] = R_HULL; p[15] = 21.9; p[16] = 5.7; p[17] = Y_TOP;
  for (let i = 0; i < KEY_PTS / 2; i++) { const j = KEY_PTS - 1 - i; p[2 * j] = -p[2 * i]!; p[2 * j + 1] = p[2 * i + 1]!; }
  for (let i = 0; i < KEY_PTS; i++) {
    const x = p[2 * i]!, y = p[2 * i + 1]!;
    // the way out of the hull on the stretch before this corner and on the one after it (to the right of the way round), and the miter between
    let ax = 0, ay = 0, bx = 0, by = 0;
    if (i > 0) { const dx = x - p[2 * i - 2]!, dy = y - p[2 * i - 1]!, l = Math.hypot(dx, dy); ax = dy / l; ay = -dx / l; }
    if (i < KEY_PTS - 1) { const dx = p[2 * i + 2]! - x, dy = p[2 * i + 3]! - y, l = Math.hypot(dx, dy); bx = dy / l; by = -dx / l; }
    if (i === 0) { ax = bx; ay = by; } else if (i === KEY_PTS - 1) { bx = ax; by = ay; }
    const k = g / (1 + ax * bx + ay * by);
    out[6 * i] = x; out[6 * i + 1] = y; out[6 * i + 2] = 0;
    out[6 * i + 3] = x + (ax + bx) * k; out[6 * i + 4] = y + (ay + by) * k; out[6 * i + 5] = 0;
  }
}

/** The glint's surface stands this far off the hull, and the staging clock's cue is over at this many ms. */
const GLINT_R = R_HULL + 0.06;
export const CUE_MS = 300;
/**
 * The glint as a reader can see it. White on pale steel is lost at the page's size, so the streak is wider and taller than the pack drew it
 * (`w`, `h` times; it grows down the hull below the fins, the ring's deck is its top), is plain white over the middle `core` of its width,
 * has a band of shade either side (`edge` of the ink, `reach` streak widths out), and crosses on a clock of its own, `slow` times as long
 * as the pack's, which outlives the cue.
 */
export const GLINT = { w: 1.5, h: 3, core: 0.6, edge: 0.5, reach: 2.2, slow: 1.8 } as const;
const GLINT_TOP = ring.glintY + ring.glintHalfH, GLINT_HH = ring.glintHalfH * GLINT.h, GLINT_HW = ring.glintHalfW * GLINT.w, GLINT_Y = GLINT_TOP - GLINT_HH;
/** The glint's own clock for a staging clock of `ms`, and whether it is still crossing then. */
export const glintMs = (ms: number) => ms / GLINT.slow;
const GLINT_END = hotStage.find((row, i) => i > 0 && row[6] === 0 && hotStage[i - 1]![6] > 0)?.[0] ?? CUE_MS;
export const glintRuns = (ms: number | undefined) => ms !== undefined && ms >= 0 && glintMs(ms) < GLINT_END;
/**
 * The staging flash, one mesh whose y = 0 is the middle of the ring's openings. `aHeart` says which part a vertex is: 0 and 1 the two short
 * tongues out of the ring's sides, accent with a pale heart; 2 the light inside the ring, a sheet across its middle that only the openings
 * show; 3 the glint, a strip of the hull's near face under the ring.
 */
function flashGeometry() {
  const pos: number[] = [], heart: number[] = [];
  const tongue = (pts: [number, number][], sg: number, c: number, z: number) => {
    for (let i = 1; i < pts.length - 1; i++) for (const [x, y] of [pts[0]!, pts[i]!, pts[i + 1]!]) { pos.push(sg * x, y, z); heart.push(c); }
  };
  for (const sg of [1, -1]) {
    tongue([[3, 0.9], [9, 1.5], [14, 0], [9, -1.5], [3, -0.9]], sg, 0, 0);
    tongue([[3, 0.45], [8, 0.7], [10.8, 0], [8, -0.7], [3, -0.45]], sg, 1, 0.1);
  }
  const quad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], kind: number) => {
    for (const q of [a, b, c, a, c, d]) { pos.push(...q); heart.push(kind); }
  };
  // the sheet of light: from the deck up the cavity, the ring's inside width
  const y0 = ring.deckY - ring.holeY, y1 = y0 + ring.cavityL, w = ring.cavityR;
  quad([-w, y0, 0], [w, y0, 0], [w, y1, 0], [-w, y1, 0], 2);
  // the glint's strip: the near half of the hull, as high as the glint is
  const g0 = GLINT_Y - GLINT_HH - ring.holeY, g1 = GLINT_TOP - ring.holeY, N = 16;
  for (let k = 0; k < N; k++) {
    const a = (-80 + (160 * k) / N) * D2R, b = (-80 + (160 * (k + 1)) / N) * D2R;
    const ax = GLINT_R * Math.sin(a), az = GLINT_R * Math.cos(a), bx = GLINT_R * Math.sin(b), bz = GLINT_R * Math.cos(b);
    quad([ax, g0, az], [bx, g0, bz], [bx, g1, bz], [ax, g1, az], 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aHeart', new Float32BufferAttribute(heart, 1));
  return g;
}
const FLASH_VS = /* glsl */ `
  attribute float aHeart; uniform float uK; varying float vH; varying float vS; varying vec2 vAt;
  void main() {
    vH = aHeart;
    vec3 p = position;
    float out_ = max(abs(p.x) - 5.0, 0.0);
    vS = out_ / 9.0;
    // only the tongues stretch
    if (aHeart < 1.5) {
      p.x = sign(p.x) * (min(abs(p.x), 5.0) + out_ * uK);
      p.y *= 0.5 + 0.5 * uK;
    }
    vAt = p.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const FLASH_FS = /* glsl */ `
  precision highp float;
  uniform vec3 uA, uB, uGain; uniform float uOpacity, uCut, uLight, uRoll, uFront, uGlintX, uGlint, uEdge; uniform vec3 uInk; varying float vH; varying float vS; varying vec2 vAt;
  void main() {
    vec4 c;
    if (vH < 1.5) {
      // the jets, cut where they would cross the hull: the pink stays outside it
      if (abs(vAt.x) < uCut) discard;
      c = vec4(mix(uA, uB, vH), uOpacity * (1.0 - 0.6 * vS));
    } else if (vH < 2.5) {
      // the light in the ring: which opening this is seen through, counted from the one that faced us at first light
      float i = floor((asin(clamp(vAt.x / ${R_HULL.toFixed(1)}, -1.0, 1.0)) - uRoll) / ${(ring.pitchDeg * D2R).toFixed(5)} + 0.5);
      float d = abs(mod(i - uFront + 5.0, 10.0) - 5.0);
      c = vec4(vec3(1.0), uLight * (d < 0.5 ? uGain.x : (d < 1.5 ? uGain.y : uGain.z)));
    } else {
      // the glint: an upright white streak, soft at its ends, with a band of shade either side so that it shows on pale steel
      float dx = abs(vAt.x - uGlintX);
      float core = 1.0 - smoothstep(${(GLINT_HW * GLINT.core).toFixed(2)}, ${GLINT_HW.toFixed(2)}, dx), side = (1.0 - smoothstep(${GLINT_HW.toFixed(2)}, ${(GLINT_HW * GLINT.reach).toFixed(2)}, dx)) * uEdge;
      float ends = 1.0 - smoothstep(${(GLINT_HH * 0.4).toFixed(2)}, ${GLINT_HH.toFixed(2)}, abs(vAt.y - (${(GLINT_Y - ring.holeY).toFixed(2)})));
      c = vec4(mix(uInk, vec3(1.0), core), uGlint * ends * max(core, side));
    }
    if (c.a < 0.004) discard;
    gl_FragColor = c;
  }
`;

/**
 * The staging cue's latch, on the staging clock (ms; the parting is at assets/staging-light's partMs). It runs only when the clock is seen
 * to cross its start: a clock that arrives part way through (the stack was held for height, a frame was missed) leaves the cue out, as do
 * reduced motion and a strength of 0. Returns 0 while it is out, 2 on the frame it begins and 1 while it runs on.
 */
export function stageCue(was: { on: boolean; ms: number }, ms: number | undefined, strength: number, reduced: boolean): 0 | 1 | 2 {
  if (ms === undefined || !(ms >= 0 && ms <= CUE_MS) || !(strength > 0) || reduced) return 0;
  return was.on ? 1 : ms < 60 && was.ms < 0 ? 2 : 0;
}
/** How much of the ship's own exhaust shows on the staging clock: nothing until the gap opens, when the cue runs; all of it otherwise. */
export const exhaustReveal = (on: boolean, ms: number | undefined) => (on && ms !== undefined && ms >= 0 && ms <= CUE_MS ? stageValue(ms, 9) : 1);
/**
 * The fins' tilt for a turn rate (deg/s clockwise, a moment ahead), the path clock and the burn's time on it (ms), and the tuned strength: never
 * past 75 degrees. A strong strength bends towards that stop instead of running into it, so a small demand can be drawn large enough to show
 * (a flat fin is a pale square at the page's size, one past 45 degrees a thin dark bar) while the hardest turn still has somewhere to go.
 */
export const finSteer = (turn: number, flown: number, burnAt: number, strength: number) => FIN_STOP * Math.tanh((finDemand(turn, flown, burnAt) * strength) / FIN_STOP);
const FIN_STOP = 75;

// ---- the module ----
type At = {
  /** Time, s: the flame's noise, the puffs and the carry all run on it, so a pinned frame can step it. */
  t: number; camD: number;
  /** 0 flat ink as the drawing (the pad) to 1 lit, and the fade into the paper. */
  shade: number; fade?: number;
  reduced?: boolean;
  /** Puffs to add to the exhaust pool, window px (cuePuffs). */
  puffs?: Puff3[];
  /** Window y of the pad's top: the flame stops there. */
  ground?: number;
};
/** Stacked under the ship: the ship's place on screen (its camera's axis) and the hull's roll as drawn, degrees. */
export type BoosterStack = At & { x: number; y: number; roll: number };
/** Free: the middle's place on screen, px per unit there, heading (deg clockwise, 0 = nose up), depth and roll. */
export type BoosterFly = At & { x: number; y: number; u: number; a: number; z: number; roll: number };
/** What the flight hands the planet each frame (Space3D.setBooster): stacked under the ship, or its own body at a pose from core/boosterPath. */
export type BoosterFrame = Omit<At, 'camD'> & {
  finFold: number; finTilt: number; throttle: number; spread: number; flash?: number;
  /** The staging clock, ms (the parting at 120), and the strength of the light in the ring (0: the flash alone, as before). */
  stage?: number; light?: number;
  /** How strongly the glint under the ring is drawn (the `--rocket-stage-glint` tune: 1 as shipped, 0 none, up to 2 a darker edge). */
  glint?: number;
  /** Steering, on the way home: the body's turn a moment ahead (deg/s clockwise), the path clock and the landing burn's time on it (ms), and the strength (0: fins flat). Without `turn` the fins take `finTilt`. */
  turn?: number; flown?: number; burnAt?: number; steer?: number;
} & ({ stacked: true } | { stacked: false; x: number; y: number; u: number; a: number; z: number; roll: number });
/** The strip the canvas covers: its left edge in the window, its size, the camera's distance. */
export type BoosterView = { left: number; cw: number; ch: number; camD: number };

export interface Booster3D {
  /** True while it is its own body (after `fly`, until `stack` or `hide`). */
  readonly free: boolean;
  /** Grid fins: 0 out to 1 folded against the hull, and the tilt about their stalks, deg. */
  fins(fold: number, tilt: number): void;
  /** Throttle 0 to 1, how much of the cluster is lit (0 thin centre flame, 1 all), and the staging flash 0 to 1. */
  engines(throttle: number, spread: number, flash?: number): void;
  /** Attached: call once per draw, after the ship's group has its place for this frame. Its speed is read off successive `t`s, and is carried into parting. */
  stack(ship: Group, at: BoosterStack): void;
  /** Free: call once per frame; then `paint`. */
  fly(at: BoosterFly): void;
  /** How much of the ship's own exhaust to draw this frame, 0 to 1: held back while the staging light is the cue, let out as the gap opens. */
  reveal(f: BoosterFrame | null, reduced?: boolean): number;
  /** One frame of the flight's: fins, engines, then `stack` or `fly`; hidden for null, or stacked with no ship drawn. */
  apply(f: BoosterFrame | null, ship: { group: Group; x: number; y: number; roll: number } | null, camD: number, reduced?: boolean): void;
  hide(): void;
  /** Draw the free booster into the planet's canvas in its own scissored pass (nothing while stacked or hidden). Call between the planet's pass and the ship's. */
  paint(renderer: WebGLRenderer, view: BoosterView): void;
  /** After the ship's parts have taken the palette. */
  setPalette(p: Palette): void;
  /** Everything of its own that is drawn, wherever it hangs, for the planet's warm-up. */
  roots(): Object3D[];
  dispose(): void;
}

export function createBooster3D(env: { parts: RocketParts; haloMat: ShaderMaterial; flat: (c: [number, number, number], order: number) => ShaderMaterial; pal: Palette }): Booster3D {
  // the ship's own materials, found by their kind: 0 nozzle, 1 hull, 2 fin
  const ship = new Map<number, ShaderMaterial>();
  env.parts.spinParts.traverse((o) => {
    const m = (o as Mesh).material as ShaderMaterial | undefined;
    const kind = m?.defines?.KIND as number | undefined;
    if (m && kind !== undefined && !ship.has(kind)) ship.set(kind, m);
  });
  const uShade = { value: 0 }, uFade = { value: 0 };
  const like = (kind: number, inner = 0) => {
    const src = ship.get(kind);
    if (!src) throw new Error(`booster3d: the ship has no material of kind ${kind}`);
    const m = new ShaderMaterial({
      vertexShader: src.vertexShader, fragmentShader: src.fragmentShader, side: DoubleSide, defines: { ...src.defines },
      uniforms: { ...src.uniforms, uShade, uFade, uBase: { value: (src.uniforms.uBase!.value as Vector3).clone() }, uDecal: { value: 0 }, uSkin: { value: 1 }, uFace: { value: 3 }, uInner: { value: inner }, uWear: { value: 0 }, uDim: { value: 0 } },
    });
    return { m, src };
  };
  const hullMat = like(1, 1), finMat = like(2), bellMat = like(0);
  const v3 = (c: [number, number, number]) => new Vector3(c[0], c[1], c[2]);
  const flashMat = new ShaderMaterial({
    vertexShader: FLASH_VS, fragmentShader: FLASH_FS, transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: {
      uA: { value: v3(env.pal.accent) }, uB: { value: v3(env.pal.core) }, uOpacity: { value: 0 }, uK: { value: 0 }, uCut: { value: 0 },
      uLight: { value: 0 }, uGain: { value: new Vector3() }, uRoll: { value: 0 }, uFront: { value: 0 }, uGlintX: { value: 0 }, uGlint: { value: 0 },
      uEdge: { value: GLINT.edge }, uInk: { value: v3(env.pal.ink) },
    },
  });

  // ---- meshes ----
  const root = new Group(), rolling = new Group();
  const haloG = haloGeometry();
  const halo = new Mesh(haloG.geo, env.haloMat);
  halo.position.z = -11.6;
  // the keyline: the planet's flat material in ink, on a strip between the halo and everything of the booster's, so the hull hides what is behind it
  const keyMat = env.flat(env.pal.ink, 1), keyGeo = new BufferGeometry(), keyP = new Float32BufferAttribute(new Float32Array(KEY_PTS * 6), 3);
  keyP.setUsage(DynamicDrawUsage);
  keyOutline(keyP.array as Float32Array, 1, FIN, FIN / 2);
  keyGeo.setAttribute('position', keyP);
  // The shader reads no normal, but three builds one program for geometry that has normals and another for geometry that has none: with them,
  // this strip is drawn by the program the satellites' flashes already use, and the page compiles nothing new for it.
  keyGeo.setAttribute('normal', new Float32BufferAttribute(new Float32Array(KEY_PTS * 6), 3));
  keyGeo.setIndex(Array.from({ length: KEY_PTS - 1 }, (_, i) => [2 * i, 2 * i + 2, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 1]).flat());
  const key = new Mesh(keyGeo, keyMat);
  key.position.z = -11.4; key.renderOrder = -1; key.visible = false; key.frustumCulled = false;
  const hull = new Mesh(hullGeometry(), hullMat.m);
  const bells = new Mesh(bellGeometry(), bellMat.m);
  const lattice = latticeGeometry();
  const base = { p: lattice.getAttribute('position').array as Float32Array, n: lattice.getAttribute('normal').array as Float32Array };
  const finGeo = new BufferGeometry();
  const finP = new Float32BufferAttribute(new Float32Array(base.p.length * 4), 3), finN = new Float32BufferAttribute(new Float32Array(base.p.length * 4), 3);
  finGeo.setAttribute('position', finP); finGeo.setAttribute('normal', finN);
  const finMesh = new Mesh(finGeo, finMat.m);
  finMesh.frustumCulled = false;
  const soot = createSoot3D(env.pal.ink, uFade);
  rolling.add(hull, bells, finMesh, soot.mesh);
  const flash = new Mesh(flashGeometry(), flashMat);
  flash.position.y = 19.7; flash.renderOrder = 5; flash.visible = false; flash.frustumCulled = false;
  // the five bells' mouths, for the glow after cutoff: it rolls with them
  const flame = createFlame3D(env.pal, BELLS_AT.map(([x, z]) => [x, z, 1.75, 1.46] as const));
  rolling.add(flame.glow);
  flame.glow.position.y = -HALF_LEN;
  root.add(halo, key, rolling, flame.group, flash);
  root.visible = false;
  const scene = new Scene(), camera = new PerspectiveCamera(20, 1, 100, 6000);

  // ---- fins ----
  let finFold = NaN;
  /** Each fin's turn about its own stalk as last built, deg: right, left, front, back. */
  const finA = [NaN, NaN, NaN, NaN];
  const m4 = new Matrix4(), m = new Matrix4(), v = new Vector3();
  function setFins(fold: number, a0: number, a1: number, a2: number, a3: number) {
    if (Math.abs(fold - finFold) < 1e-3 && Math.abs(a0 - finA[0]!) < 0.05 && Math.abs(a1 - finA[1]!) < 0.05 && Math.abs(a2 - finA[2]!) < 0.05 && Math.abs(a3 - finA[3]!) < 0.05) return;
    finFold = fold; finA[0] = a0; finA[1] = a1; finA[2] = a2; finA[3] = a3;
    const n = base.p.length / 3;
    // right, left, front, back: each turned to its azimuth, hinged at the hull
    [0, 180, -90, 90].forEach((az, k) => {
      m4.makeRotationY(az * D2R)
        .multiply(m.makeTranslation(R_HULL + 0.35 * fold, FIN_Y, 0))
        .multiply(m.makeRotationY((fold * Math.PI) / 2))
        .multiply(m.makeTranslation((-FIN / 2) * fold, 0, 0))
        .multiply(m.makeRotationX(finA[k]! * D2R));
      for (let i = 0; i < n; i++) {
        const j = (k * n + i) * 3;
        v.fromArray(base.p, i * 3).applyMatrix4(m4).toArray(finP.array as Float32Array, j);
        v.fromArray(base.n, i * 3).transformDirection(m4).toArray(finN.array as Float32Array, j);
      }
    });
    finP.needsUpdate = finN.needsUpdate = true;
    haloG.geo.setDrawRange(0, fold > 0.5 ? haloG.body : Infinity);
  }
  /** One tilt for all four: the two side fins tilt the same way on screen. */
  const tiltFins = (fold: number, tilt: number) => { const a = tilt * (1 - fold); setFins(fold, a, -a, a, a); };
  tiltFins(0, 0);
  // ---- the keyline ----
  /** How strongly it is drawn this frame, and the strip as last built: its reach and the fins it goes round. */
  let keyK = 0;
  const keyBuilt = { g: NaN, w: NaN, h: NaN };
  /** The keyline for a free booster seen at `u` px per unit and rolled `rollDeg` (`u` 0: none, as under the ship). The strip is built again only when it has changed enough to see. */
  function keyline(u: number, rollDeg: number, fade: number) {
    keyK = u > 0 ? clamp(looks.keyline, 0, 1) * keyNear(u) * (1 - fade) : 0;
    key.visible = keyK > 0.004;
    if (!key.visible) return;
    keyMat.uniforms.uOpacity!.value = keyK;
    // the fins as seen: the pair more across the screen stands out farthest, and is the pair that tilts
    const c = Math.abs(Math.cos(rollDeg * D2R)), s = Math.abs(Math.sin(rollDeg * D2R)), tilt = finA[c >= s ? 0 : 2]! * D2R;
    const g = keyGrow(u), w = ((R_HULL + FIN) * Math.max(c, s) + 0.35 * Math.min(c, s) - R_HULL) * (1 - finFold), h = (FIN * Math.abs(Math.cos(tilt)) + 0.7 * Math.abs(Math.sin(tilt))) / 2;
    if (Math.abs(g - keyBuilt.g) < 0.03 * g && Math.abs(w - keyBuilt.w) < 0.05 && Math.abs(h - keyBuilt.h) < 0.05) return;
    keyBuilt.g = g; keyBuilt.w = w; keyBuilt.h = h;
    keyOutline(keyP.array as Float32Array, g, w, h);
    keyP.needsUpdate = true;
  }
  /** Steering: the tilt asked for (NaN: none, the fins take the frame's own), and the fold it goes with. */
  let steerTilt = NaN, steerFold = 0;
  /** The fins for the roll the hull is drawn at: the pair across the screen takes the tilt. */
  const steerFins = (rollDeg: number) => setFins(steerFold, finAngle(steerTilt, 0, rollDeg, steerFold), finAngle(steerTilt, 1, rollDeg, steerFold), finAngle(steerTilt, 2, rollDeg, steerFold), finAngle(steerTilt, 3, rollDeg, steerFold));

  // ---- engines ----
  let throttle = 0, spread = 0, flashK = 0, len = 0;
  const f3: Flame3 = { len: 0, wid: 1, th: 0, dying: 0, e: 0.8, brake: false, flick: 1, core: 0.62, parts: 1 };
  /** Which burn the flame is: the climb in air, the last of it after parting high up, and the landing burn (flame3d's looks). */
  let landing = false;
  // ---- the staging cue: its clock and strength this frame, whether it runs, the opening that faced us at first light and which way the hull was rolling ----
  let stageMs: number | undefined, light = 0, rollSeen = NaN, rollT = NaN, rollDir = 1, glintK = 1, glinting = false;
  const cue = { on: false, ms: NaN, front: 0, dir: 1 };
  /** Dev checks: hold the staging light at a moment of its clock (ms) and the fins at a tilt (deg), and read what is drawn. */
  const hook: { stage?: number; tilt?: number; state(): unknown } = {
    state: () => ({ stage: stageMs, cue: { ...cue }, light, fins: [...finA], flame: flame.look(), free, key: { k: keyK, on: key.visible, ...keyBuilt } }),
  };
  if (process.env.NODE_ENV !== 'production' && typeof window !== 'undefined') (window as unknown as { __booster3d?: unknown }).__booster3d = hook;
  /** The staging light for this frame, at the roll the hull is drawn at. */
  function stageLight(at: At) {
    const u = flashMat.uniforms, roll = rolling.rotation.y;
    // which way the near face is moving: read off successive frames, kept while it stands still
    if (at.t !== rollT) {
      const d = roll - rollSeen;
      if (Math.abs(d) > 1e-5 && Math.abs(d) < 1) rollDir = Math.sign(d);
      rollSeen = roll; rollT = at.t;
    }
    if (hook.stage !== undefined) { cue.on = hook.stage <= CUE_MS; cue.ms = hook.stage; cue.front = frontOpening(roll / D2R); cue.dir = rollDir; glinting = true; }
    else {
      const next = stageCue(cue, stageMs, light, !!at.reduced);
      if (next === 2) { cue.front = frontOpening(roll / D2R); cue.dir = rollDir; glinting = true; }
      cue.on = next > 0; cue.ms = stageMs ?? NaN;
    }
    // the glint crosses on its own, slower clock and outlives the cue (GLINT); it is owed only by a cue that began
    const gAt = hook.stage ?? stageMs, k = light > 0 ? light : 1;
    if (!glintRuns(gAt) || at.reduced || !(glintK > 0)) glinting = false;
    if (glinting) {
      const g = glintMs(gAt as number);
      u.uGlintX!.value = cue.dir * stageValue(g, 5); u.uGlint!.value = stageValue(g, 6) * k * Math.min(1, glintK) * at.shade * (1 - (at.fade ?? 0)); u.uEdge!.value = Math.min(0.8, GLINT.edge * glintK);
    } else u.uGlint!.value = 0;
    // the jets are cut at the hull whenever the light is in use, so the pink never lies on the steel
    u.uCut!.value = light > 0 ? R_HULL : 0;
    if (!cue.on) { u.uLight!.value = 0; u.uK!.value = 0.35 + 0.65 * flashK; u.uOpacity!.value = flashK; }
    else {
      const ms = cue.ms;
      u.uLight!.value = stageValue(ms, 1) * k;
      (u.uGain!.value as Vector3).set(stageValue(ms, 2), stageValue(ms, 3), stageValue(ms, 4));
      u.uRoll!.value = roll; u.uFront!.value = cue.front;
      u.uK!.value = stageValue(ms, 7); u.uOpacity!.value = stageValue(ms, 8);
    }
    flash.visible = u.uOpacity!.value > 0.01 || u.uLight!.value > 0.01 || u.uGlint!.value > 0.01;
  }
  /** Place the flame and step its puffs: `rx, ry` is the window point on the camera's axis, `by` the booster's middle, `u` its px per unit. */
  function burn(at: At, rx: number, ry: number, by: number, u: number, a: number, fz: number) {
    len = throttle <= 0.005 ? 0 : (lerp(0.5, 2.0, throttle) + 0.4 * spread * throttle) * Math.min(1, throttle / 0.12);
    // in air the cluster's plume is a long lance (flame3d narrows it; the length is ours, before the ground stops it)
    f3.burn = landing ? 'landing' : free ? 'high' : 'air';
    if (!free) len *= 1 + 0.3 * looks.flame;
    const down = Math.cos(a * D2R);
    if (at.ground !== undefined && down > 0.3) len = Math.min(len, Math.max(0.1, (at.ground - by - HALF_LEN * u * down) / (down * u * FLAME_LEN)));
    f3.len = len; f3.wid = lerp(0.5, 1.75, spread); f3.th = throttle * 1.15; f3.brake = throttle > 0.8 && spread > 0.5;
    const opacity = Math.min(1, throttle / 0.1) * (1 - 0.5 * (at.fade ?? 0));
    // the lit bells' width: the middle one alone, out to the whole cluster
    flame.update(f3, { t: at.t, opacity, reduced: !!at.reduced, base: -HALF_LEN, noz: lerp(1.75, 6.35, spread) });
    root.updateWorldMatrix(true, true);
    flame.tick({ t: at.t, f: f3, opacity, reduced: !!at.reduced, fz, rx, ry, ppu: u, rocket: root, base: -HALF_LEN, puffsIn: at.puffs, hide: false });
    stageLight(at);
    uShade.value = at.shade; uFade.value = at.fade ?? 0;
  }

  // ---- places ----
  let free = false;
  /** The last stacked frame on screen, its speed, and after parting what is left of the difference from the path. */
  let from: { x: number; y: number; vx: number; vy: number; u: number; z: number; q: Quaternion; roll: number; t: number } | null = null;
  let carry: { dx: number; dy: number; su: number; dz: number; q: Quaternion; roll: number; t: number } | null = null;
  const seen = { x: 0, y: 0, u: 1 };
  const P = new Vector3(), S = new Vector3(), Q = new Quaternion(), Zed = new Vector3(0, 0, 1), part = new Quaternion();

  function hide() {
    free = false; from = null; carry = null;
    if (!root.visible) return;   // the planet asks on every draw
    root.visible = false;
    flame.tick({ t: -1, f: f3, opacity: 0, reduced: true, fz: 1, rx: 0, ry: 0, ppu: 1, rocket: root, base: -HALF_LEN, hide: true });
    flame.rest();
    cue.on = false; cue.ms = NaN; rollSeen = rollT = NaN;
    keyline(0, 0, 0);
  }

  const api: Booster3D = {
    get free() { return free; },
    fins: tiltFins,
    engines(th, sp, fl = 0) { throttle = clamp(th, 0, 1); spread = clamp(sp, 0, 1); flashK = clamp(fl, 0, 1); },
    stack(group, at) {
      if (free) { free = false; from = null; carry = null; }
      if (root.parent !== group) {
        group.add(root);
        root.position.set(0, -PIVOT_GAP, 0); root.quaternion.identity(); root.scale.setScalar(1);
      }
      if (group.parent && flame.puffs.parent !== group.parent) group.parent.add(flame.puffs);
      root.visible = true;
      rolling.rotation.y = at.roll * D2R;
      if (!Number.isNaN(steerTilt)) steerFins(at.roll);
      keyline(0, 0, 0);
      root.updateWorldMatrix(true, false);
      root.matrixWorld.decompose(P, Q, S);
      const fz = at.camD / (at.camD - P.z), x = at.x + P.x * fz, y = at.y - P.y * fz, u = S.x * fz;
      // a redraw at the same time (the planet's loop drawing between two of the flight's) changes nothing on record
      if (!from || at.t !== from.t) {
        const dt = from ? at.t - from.t : 0, moving = dt > 1e-4 && dt < 0.1;
        from = {
          x, y, u, z: P.z, q: Q.clone(), roll: at.roll, t: at.t,
          vx: moving ? (x - from!.x) / dt : 0, vy: moving ? (y - from!.y) / dt : 0,
        };
      }
      seen.x = x; seen.y = y; seen.u = u;
      // the heading on screen, for the ground clip
      const e = v.set(0, 1, 0).applyQuaternion(Q);
      burn(at, at.x, at.y, y, u, Math.atan2(e.x, e.y) / D2R, fz);
    },
    fly(at) {
      const target = Q.setFromAxisAngle(Zed, -at.a * D2R);
      if (!free) {
        free = true;
        carry = null;
        const gap = from ? at.t - from.t : -1;
        if (from && gap >= 0 && gap < 0.2) {
          const roll = ((((from.roll - at.roll) % 360) + 540) % 360) - 180;
          carry = {
            dx: from.x + from.vx * gap - at.x, dy: from.y + from.vy * gap - at.y, su: from.u / at.u, dz: from.z - at.z,
            q: from.q.clone().multiply(target.clone().invert()), roll, t: from.t,
          };
        }
      }
      if (root.parent !== scene) { scene.add(root); scene.add(flame.puffs); }
      root.visible = true;
      const w = carry ? 1 - smooth((at.t - carry.t) / CARRY) : 0;
      const x = at.x + (carry?.dx ?? 0) * w, y = at.y + (carry?.dy ?? 0) * w, u = at.u * (1 + ((carry?.su ?? 1) - 1) * w), z = at.z + (carry?.dz ?? 0) * w;
      const fz = at.camD / (at.camD - z);
      root.position.set(0, 0, z);
      root.scale.setScalar(u / fz);
      root.quaternion.copy(target);
      if (carry && w > 0) root.quaternion.premultiply(part.identity().slerp(carry.q, w));
      const roll = at.roll + (carry?.roll ?? 0) * w;
      rolling.rotation.y = roll * D2R;
      if (!Number.isNaN(steerTilt)) steerFins(roll);
      keyline(u, roll, at.fade ?? 0);
      seen.x = x; seen.y = y; seen.u = u;
      burn(at, x, y, y, u, at.a, fz);
    },
    reveal: (f, reduced) => (!f || reduced || f.reduced || hook.stage !== undefined ? 1 : exhaustReveal(cue.on, f.stage)),
    apply(f, under, camD, reduced) {
      if (!f || (f.stacked && !under)) { hide(); return; }
      // steering: the fins are built in `stack` or `fly`, once the roll they are seen at is known
      steerFold = f.finFold;
      steerTilt = hook.tilt !== undefined ? hook.tilt : f.turn !== undefined && !f.stacked ? finSteer(f.turn, f.flown ?? 0, f.burnAt ?? Number.POSITIVE_INFINITY, f.steer ?? 1) : NaN;
      if (Number.isNaN(steerTilt)) api.fins(f.finFold, f.finTilt);
      api.engines(f.throttle, f.spread, f.flash);
      stageMs = f.stage; light = clamp(f.light ?? 0, 0, 1); glintK = clamp(f.glint ?? 1, 0, 2);
      landing = !f.stacked && f.flown !== undefined && f.burnAt !== undefined && f.flown >= f.burnAt;
      soot.set(wear());
      const still = reduced || f.reduced;
      if (f.stacked && under) api.stack(under.group, { ...f, camD, reduced: still, x: under.x, y: under.y, roll: under.roll });
      else if (!f.stacked) api.fly({ ...f, camD, reduced: still });
    },
    hide,
    paint(renderer, view) {
      if (!free || !root.visible) return;
      const cx = seen.x - view.left, cy = seen.y, FR = Math.max(cx, view.cw - cx, cy, view.ch - cy) + 2;
      camera.position.set(0, 0, view.camD);
      camera.fov = (2 * Math.atan(FR / view.camD)) / D2R;
      camera.aspect = 1;
      camera.setViewOffset(2 * FR, 2 * FR, FR - cx, FR - cy, view.cw, view.ch);
      camera.updateProjectionMatrix();
      // the box it needs: the body and its flame, and every puff still in the air
      const reach = Math.max(REACH + 2, HALF_LEN + len * FLAME_LEN * 1.15) * seen.u + 8;
      let x0 = cx - reach, x1 = cx + reach, y0 = cy - reach, y1 = cy + reach;
      const puffs = flame.puffs as InstancedMesh, at = puffs.instanceMatrix.array;
      const fz = view.camD / (view.camD - root.position.z);
      for (let i = 0; i < puffs.count; i++) {
        const k = i * 16, px = cx + at[k + 12]! * fz, py = cy - at[k + 13]! * fz, r = at[k]! * fz * 1.6 + 2;
        x0 = Math.min(x0, px - r); x1 = Math.max(x1, px + r); y0 = Math.min(y0, py - r); y1 = Math.max(y1, py + r);
      }
      x0 = clamp(Math.floor(x0), 0, view.cw); x1 = clamp(Math.ceil(x1), 0, view.cw);
      y0 = clamp(Math.floor(y0), 0, view.ch); y1 = clamp(Math.ceil(y1), 0, view.ch);
      if (x1 <= x0 || y1 <= y0) return;
      renderer.setScissor(x0, view.ch - y1, x1 - x0, y1 - y0);
      renderer.setScissorTest(true);
      renderer.render(scene, camera);
      renderer.setScissorTest(false);
    },
    setPalette(p) {
      for (const { m: own, src } of [hullMat, finMat, bellMat]) (own.uniforms.uBase!.value as Vector3).copy(src.uniforms.uBase!.value as Vector3);
      flashMat.uniforms.uA!.value.set(...p.accent); flashMat.uniforms.uB!.value.set(...p.core); flashMat.uniforms.uInk!.value.set(...p.ink);
      (keyMat.uniforms.uCol!.value as Vector3).set(...p.ink);
      flame.setPalette(p);
      soot.setInk(p.ink);
    },
    roots: () => [root, flame.puffs],
    dispose() {
      const held = typeof window !== 'undefined' ? (window as unknown as { __booster3d?: unknown }) : null;
      if (held && held.__booster3d === hook) delete held.__booster3d;
      root.removeFromParent(); flame.puffs.removeFromParent(); soot.dispose();
      haloG.geo.dispose(); hull.geometry.dispose(); bells.geometry.dispose(); lattice.dispose(); finGeo.dispose(); flash.geometry.dispose();
      hullMat.m.dispose(); finMat.m.dispose(); bellMat.m.dispose(); flashMat.dispose(); flame.dispose(); keyGeo.dispose(); keyMat.dispose();
    },
  };
  return api;
}
