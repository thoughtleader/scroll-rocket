/**
 * The rocket's flame in 3D. planet3d owns the scene and hands this module the rocket frame; the flame lives in the rocket's own scene,
 * so it is depth-tested against the ring, the moons and the hull like any other body. The old flame was a flat 2D shape billboarded behind the nozzle.
 *
 * Shape: two nested bodies of revolution on the nozzle's axis (a teardrop envelope and a hot core inside it), one shared unit mesh, drawn with soft alpha (the canvas is
 * transparent over light paper, so additive glow would vanish). Volume comes from the view-dependent falloff |n.v|: dense down the middle, feathered at the rim, so it reads
 * as a solid body of gas from any angle while the rocket rolls, banks or flips.
 *
 * Life: the vertex shader displaces the surface with scrolling 3D value noise: the tip wavers sideways, the skin ripples, the length breathes; all weighted by distance from
 * the nozzle (s^2) so the base stays anchored. The fragment shader tears the tip with the same noise. Time is the rocket frame's `t`, so a pinned frame can step it.
 *
 * Geometry contract with Rocket (its pad-fan clip uses it): base at the nozzle's lower face (model y = pivotY - 28), exactly 12 model units long at len 1,
 * base radius 3.5 at wid 1 (the nozzle's radius). Parent: the rocket group (not its rolling part), on the axis at z = 0.
 *
 * Exhaust and RCS: a pool of soft instanced puffs, kept in WINDOW px plus depth (not in the rocket's scene coordinates, which travel with the rocket because its camera is
 * re-centred on it every frame), mapped into the rocket's scene each frame relative to the rocket's window position. Exhaust is shed from the tip, drifts back and fades;
 * RCS puffs are handed over by Rocket (same timing, place and velocity as the 2D ones) while the 3D flier is drawn.
 *
 * Looks by setting (assets/flames): the plume is one shape no longer. In air it is a long narrow lance out of the nozzle; above the clouds
 * it is broader, shorter and more translucent; the braking burn in vacuum is a short wide bell of white with a pale edge that grows; a landing
 * burn narrows as it goes and flutters once before it is out; and a first light in air catches twice, white at the heart, before it holds.
 * `flameLook` is the whole of it, a pure function of the frame and three clocks, and it only ever shortens a plume the host has clipped.
 * After cutoff a band of light is left up each bell from its lip, drawing back down to the lip as it cools (`glow`; the pack's two thirds of a
 * second, held `looks.coolHold` times as long).
 *
 * The heart (assets/flames `engineEnd.heart`): a core that burns out to the paper's white is a hole in the flame on a pale page, two prongs with
 * nothing between them. With a heart the hot middle stays a pale accent, the first third of the axis a little deeper, and a plume in vacuum keeps
 * a line of the accent just inside its rim near the nozzle (`heartLook`). Colour only: the shapes, the clocks and the meshes are as they were.
 *
 * Drawn whole (assets/flames `flameWhole`, `wholeLook`): the booster's pale core, between two sides of accent, read as a fork at a reader's size, so in
 * air and at the landing burn the core goes over into the skin's own colour down the flame (it is faded out over the skin, which is then what is seen
 * there) and the skin is a little paler for it. The ship's plume above the clouds started wider than its engines, a square-cornered box: it now leaves
 * the nozzle at the nozzle's own width and swells to its full width over the first third, never wider than it was anywhere, its rim line fading in.
 *
 * Palette: ink, paper and accent only. Reduced motion: noise frozen, no wobble or ripple, no particles: a soft static flame.
 */
import {
  DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, BufferGeometry, Object3D, Quaternion,
  ShaderMaterial, Vector3,
} from 'three';
import {
  type Burn, bellLine, bellTo, closeAt, closeFrom, closeThin, closeThinShare, closeTrim, coolValue, coolingGain, engineEnd, envelopes, flameMove,
  flameValue, flameWhole, heartEdge, heartLine,
} from './assets/flames';
import { looks } from './assets/looks';
import type { Palette } from './planet3d';

/** What Rocket knows about the plume this frame (jitter-free: the shader does the flicker). */
export type Flame3 = {
  /** Length and width as the old flame's scales (1 = 12 model units long, nozzle wide), after the pad-fan clip. */
  len: number; wid: number;
  /** The throttle, 0 to ~1.25 (the braking burn is the top of it), and 0..1 how deep into a post-burn decay (a bump: 0 at both ends). */
  th: number; dying: number;
  /** 0 in vacuum to 1 in air (the old flame widened and faded in vacuum), and a hard braking burn. */
  e: number; brake: boolean;
  /** Tuner: flicker speed (x), core length as a share of the envelope's, exhaust amount (x). */
  flick: number; core: number; parts: number;
  /** Which burn this is, where the host knows; otherwise it is read off `e` and `brake`. */
  burn?: Setting;
};
/** The settings a plume has a look for (a first light is a spell of the one in air). */
export type Setting = Exclude<Burn, 'ignition'>;
/** A puff to hand the flame's pool, in window px, px/s, s, and the 2D puff's scale (7 px element x scale = diameter) and opacity. */
export type Puff3 = { x: number; y: number; vx: number; vy: number; life: number; s0: number; s1: number; a: number; m?: number };

export const FLAME_LEN = 12, FLAME_R = 3.5;
const N_PUFF = 72, SEG = 28, RINGS = 36;

const GLSL_NOISE = /* glsl */ `
  float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
`;

const FLAME_VS = /* glsl */ `
  attribute float aS; attribute float aT;
  uniform float uR, uL, uTime, uMove, uCore, uBell, uBase, uOpen, uMouth;
  varying float vS; varying vec3 vN; varying vec3 vV; varying vec3 vP;
  ${GLSL_NOISE}
  // the envelope's profile: full radius at the nozzle, a slight belly, then a long taper to the tip. uBase is the nozzle's width as a share of
  // the plume's (a lance narrows from it, a bell opens out of it), uBell rounds the far end off. By uOpen the near end instead leaves at uMouth, the
  // nozzle's own width as a share of the plume's, and swells with a round shoulder to the full width, no wider anywhere than it is without.
  float prof(float s) {
    float body = pow(max(1.0 - s, 0.0), mix(0.82, 0.56, uBell)) * (1.0 + 0.2 * sin(3.14159 * min(s * 2.4, 1.0)));
    float r = body * mix(uBase, 1.0, smoothstep(0.0, 0.3, s));
    float open = min(r, mix(uMouth, body, sin(1.5708 * min(s / ${bellTo.toFixed(2)}, 1.0))));
    return mix(r, open, uOpen);
  }
  void main() {
    float s = aS, th = aT, c = cos(th), sn = sin(th);
    float f = prof(s);
    float d = 0.002;
    float fp = (prof(min(s + d, 1.0)) - prof(max(s - d, 0.0))) / (min(s + d, 1.0) - max(s - d, 0.0));
    // slower and gentler inside, like a core that sits calmer than its skin
    float tt = uTime * (1.0 - 0.25 * uCore);
    float rip = 1.0 + uMove * 0.17 * (vnoise(vec3(c * 1.7, sn * 1.7, s * 3.6 - tt * 3.2 + uCore * 9.0)) - 0.5) * 2.0 * smoothstep(0.0, 0.22, s);
    float len = uL * (1.0 + uMove * 0.07 * (vnoise(vec3(tt * 2.1, 3.0 + uCore, 1.0)) - 0.5) * 2.0);
    float amp = uMove * min(0.13 * len, 1.5 * uR) * (1.0 + 0.5 * uCore) * s * s;
    vec2 wob = vec2(vnoise(vec3(tt * 1.4, s * 1.6, 2.0)) - 0.5, vnoise(vec3(5.0, s * 1.6, tt * 1.2 + 7.0)) - 0.5) * 2.0;
    vec3 p = vec3(uR * f * rip * c + amp * wob.x, -len * s, uR * f * rip * sn + amp * wob.y);
    vec3 n = normalize(vec3(len * c, uR * fp, len * sn));
    vS = s; vP = p;
    vN = normalize(normalMatrix * n);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;

const FLAME_FS = /* glsl */ `
  precision highp float;
  uniform vec3 uA, uB, uPaper;
  uniform float uTime, uMove, uCore, uOpacity, uHeat, uFall, uDie, uL, uPale, uHeart, uEdge, uOpen, uClose, uThin, uReach;
  varying float vS; varying vec3 vN; varying vec3 vV; varying vec3 vP;
  ${GLSL_NOISE}
  void main() {
    float s = vS;
    float fac = abs(dot(normalize(vN), normalize(vV)));
    float vol = pow(fac, uFall);
    float tt = uTime * (1.0 - 0.25 * uCore);
    // tongues: noise scrolling down the flame, tearing the tip and thinning the skin
    float n1 = vnoise(vec3(vP.x * 0.55 + uCore * 4.0, vP.z * 0.55, vP.y * 0.16 + tt * 4.2));
    float tear = 1.0 - smoothstep(0.5, 1.0, s + (n1 - 0.5) * 0.42 * uMove);
    float flick = 1.0 + uDie * (vnoise(vec3(tt * 17.0, uCore, 3.0)) - 0.5) * 0.9;
    float a = vol * tear * smoothstep(0.0, 0.05, s) * mix(1.0, 0.5 + 0.9 * n1, 0.55 * uMove) * flick;
    vec3 col; float line = 0.0;
    if (uCore > 0.5) {
      // hot centre: pale accent to paper-white, whiter the harder it burns, brightest where we look straight through it. With a heart it keeps
      // that much of the pale accent instead (white on paper is a hole), and the first third of its axis is a little deeper (uB)
      col = mix(uA, uPaper, clamp(pow(fac, 2.0) * (0.55 + 0.45 * uHeat) + 0.35 * uHeat, 0.0, 1.0) * (1.0 - uHeart));
      col = mix(col, uB, uHeart * ${heartLine.toFixed(2)} * smoothstep(0.72, 0.97, fac) * (1.0 - smoothstep(0.18, 0.36, s)));
      // soft shock bands in the core under a hard burn
      float band = 0.5 + 0.5 * cos(s * uL * 0.9 - tt * 6.0);
      a *= (0.72 + 0.28 * uHeat) * (1.0 + 0.3 * uHeat * band * band * band);
      // the booster's: the pale core goes over into the skin under it down the flame (uReach puts the core's length in the flame's), and some of the
      // way everywhere in a flame too narrow for two colours
      a *= 1.0 - uClose * max(smoothstep(${closeFrom.toFixed(2)}, ${closeAt.toFixed(2)}, s * uReach), ${closeThinShare.toFixed(2)} * uThin);
    } else {
      // envelope: the accent, thinning toward a paler tip
      col = mix(uA, uB, smoothstep(0.3, 1.0, s));
      // a thin plume high up: paler, and palest at its rim
      col = mix(col, uPaper, uPale * (0.45 + 0.55 * (1.0 - fac)));
      a *= 0.9 + 0.3 * uHeat;
      // in vacuum, with a heart: a line of the accent just inside the rim, firmest at the nozzle and gone by the plume's middle (uEdge is its opacity)
      line = uEdge * smoothstep(0.04, 0.3, fac) * (1.0 - smoothstep(0.3, 0.64, fac)) * smoothstep(0.0, mix(0.05, ${bellLine.toFixed(2)}, uOpen), s) * (1.0 - smoothstep(0.1, 0.45, s));
      col = mix(col, uA, smoothstep(0.0, 0.2, line));
    }
    a = clamp(a * uOpacity + line, 0.0, 1.0);
    if (a < 0.004) discard;
    gl_FragColor = vec4(col, a);
  }
`;

const PUFF_VS = /* glsl */ `
  attribute float aA; attribute float aC;
  varying vec3 vN; varying vec3 vV; varying float vA; varying float vC;
  void main() {
    mat4 m = modelMatrix * instanceMatrix;
    vN = normalize(mat3(viewMatrix) * mat3(m) * normal);
    vec4 mv = viewMatrix * m * vec4(position, 1.0);
    vV = -mv.xyz; vA = aA; vC = aC;
    gl_Position = projectionMatrix * mv;
  }
`;
const PUFF_FS = /* glsl */ `
  precision highp float;
  uniform vec3 uHot, uSoot, uRcs, uPaper;
  varying vec3 vN; varying vec3 vV; varying float vA; varying float vC;
  void main() {
    vec3 n = normalize(vN);
    float fac = abs(dot(n, normalize(vV)));
    // a little volume: lit from the upper left, soft toward the rim
    float lit = 0.8 + 0.2 * dot(n, normalize(vec3(-0.5, 0.6, 0.65)));
    // (a thruster puff: 2 and up, and what it is over 2 is its mark, which takes its grey further from the paper toward the ink)
    vec3 col = vC > 1.5 ? uPaper + (uRcs - uPaper) * (1.0 + 1.75 * (vC - 2.0)) : mix(uHot, uSoot, smoothstep(0.0, 0.7, vC));
    float a = vA * pow(fac, 1.25);
    if (a < 0.004) discard;
    gl_FragColor = vec4(col * lit, a);
  }
`;

function flameGeometry() {
  const pos: number[] = [], aS: number[] = [], aT: number[] = [], idx: number[] = [];
  for (let i = 0; i <= RINGS; i++) {
    const s = i / RINGS;
    for (let j = 0; j <= SEG; j++) { pos.push(0, 0, 0); aS.push(s); aT.push((j / SEG) * Math.PI * 2); }
  }
  for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEG; j++) {
    const a = i * (SEG + 1) + j, b = a + 1, c = a + SEG + 1, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aS', new Float32BufferAttribute(aS, 1));
  g.setAttribute('aT', new Float32BufferAttribute(aT, 1));
  g.setIndex(idx);
  return g;
}

const GLOW_VS = /* glsl */ `
  attribute float aH; varying float vH;
  void main() { vH = aH; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const GLOW_FS = /* glsl */ `
  precision highp float;
  uniform vec3 uW; uniform float uCool, uBand; varying float vH;
  // light left in the metal: full at the lip, gone a band's height up the bell
  void main() {
    float a = uCool * (1.0 - smoothstep(0.55 * uBand, uBand, vH));
    if (a < 0.004) discard;
    gl_FragColor = vec4(uW, a);
  }
`;

/** An engine's mouth for the glow: where its axis is (x, z), its radius at the lip and at the band's top, and how high the band is (`GLOW_H` units if not said). */
export type Lip = readonly [x: number, z: number, r: number, rUp: number, h?: number];
const GLOW_H = 1.4;
/** The glow's mesh: for each mouth a band up the outside of the bell from its lip (y = 0) and a disc across the mouth. `aH` is the height above the lip, as a share of the band's times `GLOW_H`. */
function glowGeometry(lips: readonly Lip[]) {
  const pos: number[] = [], h: number[] = [], N = 20;
  for (const [x, z, r, rUp, top = GLOW_H] of lips) for (let j = 0; j < N; j++) {
    const a0 = (j / N) * Math.PI * 2, a1 = ((j + 1) / N) * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const lo = r * 1.04, hi = rUp * 1.04, in_ = r * 0.96;
    pos.push(x + lo * c0, 0, z + lo * s0, x + lo * c1, 0, z + lo * s1, x + hi * c0, top, z + hi * s0, x + lo * c1, 0, z + lo * s1, x + hi * c1, top, z + hi * s1, x + hi * c0, top, z + hi * s0);
    h.push(0, 0, GLOW_H, 0, GLOW_H, GLOW_H);
    pos.push(x, -0.06, z, x + in_ * c0, -0.06, z + in_ * s0, x + in_ * c1, -0.06, z + in_ * s1);
    h.push(0, 0, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aH', new Float32BufferAttribute(h, 1));
  return g;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const mixn = (a: number, b: number, k: number) => a + (b - a) * k;
const ease = (k: number) => { const t = clamp(k, 0, 1); return t * t * (3 - 2 * t); };
/** 1 at `c`, 0 from `w` away. */
const bump = (x: number, c: number, w: number) => ease(1 - Math.abs(x - c) / w);

/** How much of each setting's look a plume has (they sum to 1). */
export type Weights = Record<Setting, number>;
/**
 * What a setting does to the host's plume. `len`, `wid`, `outer`, `inner` and `coreLen` multiply the host's length, width, the two shells'
 * opacities and the core's share of the length; `edge` is the envelope's width over the plume's; `coreR` the core's radius as a share of
 * the plume's; `pin` how far the nozzle end is held to the nozzle's own width; `bell` how round the far end is; `pale` and `soft` the
 * envelope's paleness and how feathered its rim is; `move` the wobble; `heat` and `die` the core's whiteness and the flicker.
 */
export type FlameLook = { len: number; wid: number; edge: number; coreLen: number; coreR: number; pin: number; bell: number; pale: number; soft: number; outer: number; inner: number; move: number; heat: number; die: number };
/** The old plume: one shape in every setting. */
export const PLAIN: Readonly<FlameLook> = { len: 1, wid: 1, edge: 1, coreLen: 1, coreR: 0.5, pin: 0, bell: 0, pale: 0, soft: 0, outer: 1, inner: 1, move: 1, heat: 0, die: 0 };
// In air a long narrow lance with a long hot core. Above the clouds broader, shorter, thinner and paler, a small core. Braking in vacuum a short
// wide bell, mostly white core, a pale feathered edge. Landing as in air, with a shorter core; its narrowing and flutter are in flameLook.
const LOOK: Record<Setting, Omit<FlameLook, 'edge' | 'move' | 'heat' | 'die'>> = {
  air: { len: 1, wid: 0.62, coreLen: 1.15, coreR: 0.5, pin: 1, bell: 0, pale: 0, soft: 0, outer: 1, inner: 1 },
  high: { len: 0.8, wid: 1.25, coreLen: 0.6, coreR: 0.42, pin: 0.7, bell: 0.7, pale: 0.2, soft: 0.5, outer: 0.78, inner: 0.8 },
  brake: { len: 0.5, wid: 1.45, coreLen: 1.25, coreR: 0.66, pin: 1, bell: 1, pale: 0.25, soft: 1, outer: 0.9, inner: 1 },
  landing: { len: 1, wid: 1, coreLen: 0.85, coreR: 0.5, pin: 1, bell: 0, pale: 0, soft: 0, outer: 1, inner: 1 },
};
const SETTINGS = ['air', 'high', 'brake', 'landing'] as const, SPELLS = ['brake', 'landing'] as const;
const KEYS = ['len', 'wid', 'coreLen', 'coreR', 'pin', 'bell', 'pale', 'soft', 'outer', 'inner'] as const;
/** A first light lasts this long, ms, and ends at the pack's last key: its lengths and widths are read as shares of that one. */
export const IGNITE_MS = 900;
const IGN_WID = flameValue('ignition', IGNITE_MS, 2), IGN_CORE = flameValue('ignition', IGNITE_MS, 3);
// The catch: the host already grows the plume as its engines come up, so of the first light's lengths only the falls back are taken, each
// as its share of the line between the catches either side of it. Times in ms, from the same keys.
const IG = envelopes.ignition;
const fallBack = (k: number) => IG[k]![1] / mixn(IG[k - 1]![1], IG[k + 1]![1], (IG[k]![0] - IG[k - 1]![0]) / (IG[k + 1]![0] - IG[k - 1]![0]));
const CATCH: readonly (readonly [number, number])[] = [[0, 0], [IG[1][0], 1], [IG[2][0], fallBack(2)], [IG[3][0], 1], [IG[4][0], fallBack(4)], [IG[5][0], 1]];
/** How much of its length a first light has `ms` after it: lit, back to about a third, lit again, back to two thirds, and held. */
export function catchAt(ms: number) {
  let k = 1;
  while (k < CATCH.length - 1 && CATCH[k]![0] < ms) k++;
  const a = CATCH[k - 1]!, b = CATCH[k]!;
  return mixn(a[1], b[1], ease((ms - a[0]) / (b[0] - a[0])));
}
/** The braking burn's edge is out after this long, ms, and a landing burn has narrowed after this long. */
export const EDGE_MS = 600, NARROW_MS = 1100;
/** Where the landing flutter is, as the burn's share of a working one (`flutterAt`): a dip, back, a smaller dip, and out. */
const FLUTTER = { dip: 0.47, again: 0.27 } as const;

/** The setting a frame is in: the host's word, or a braking burn in vacuum, a hard burn in air (the landing), and otherwise air to high by `e`. */
export function burnWeights(f: Pick<Flame3, 'e' | 'brake' | 'burn'>, out: Weights = { air: 0, high: 0, brake: 0, landing: 0 }): Weights {
  out.air = out.high = out.brake = out.landing = 0;
  if (f.burn) { out[f.burn] = 1; return out; }
  if (f.brake) { out[f.e < 0.5 ? 'brake' : 'landing'] = 1; return out; }
  out.high = ease((1 - clamp(f.e, 0, 1)) / 0.7);
  out.air = 1 - out.high;
  return out;
}
/** How far a landing burn is from out, 1 a working burn to 0: the throttle falling away, or the plume shortening against the ground. */
export const flutterAt = (th: number, len: number) => Math.min(th / 0.6, len / 0.7);

/**
 * The look of a plume: the settings' looks by their weights, then what moves. `igniteMs` since a first light and `ign` how much of one this
 * is (0: none); `brakeMs` and `landMs` since the braking and the landing burn began; `th` and `len` the host's; `k` the tuned strength, 0 for
 * the plain plume. Nothing here lengthens a plume: `len` is at most 1.
 */
export function flameLook(w: Weights, c: { igniteMs: number; ign: number; brakeMs: number; landMs: number; th: number; len: number; heat: number; k: number }, out: FlameLook = { ...PLAIN }): FlameLook {
  const k = clamp(c.k, 0, 1);
  let move = 0;
  for (const key of KEYS) {
    let v = 0;
    for (const s of SETTINGS) v += w[s] * LOOK[s][key];
    out[key] = mixn(PLAIN[key], v, k);
  }
  for (const s of SETTINGS) move += w[s] * (flameMove[s] / flameMove.ignition);
  out.move = mixn(1, move, k); out.heat = c.heat; out.die = 0; out.edge = 1;
  // the braking burn's pale edge starts inside the bell and grows out past it, softer as it goes
  const edge = ease(c.brakeMs / EDGE_MS), wb = w.brake * k;
  out.edge = mixn(1, mixn(0.8, 1.15, edge), wb);
  out.soft *= mixn(1, 0.55 + 0.45 * edge, w.brake);
  // a landing burn narrows as it goes, and flutters once before it is out
  const wl = w.landing * k, r = flutterAt(c.th, c.len), dip = bump(r, FLUTTER.dip, 0.08), again = bump(r, FLUTTER.again, 0.06);
  out.wid *= mixn(1, mixn(1, 0.68, ease(c.landMs / NARROW_MS)) * (1 - 0.3 * dip), wl);
  out.len *= mixn(1, 1 - 0.55 * dip - 0.3 * again, wl);
  out.die = wl * Math.min(1, 0.75 * dip + 0.85 * again);
  // a first light: it catches, falls back and catches again, white at the heart, its pink edge uneven
  const wi = c.igniteMs >= 0 && c.igniteMs < IGNITE_MS ? clamp(c.ign, 0, 1) * k : 0;
  if (wi > 0) {
    const ms = c.igniteMs;
    out.len *= mixn(1, catchAt(ms), wi);
    // (narrow while it catches, but never a hairline: the root of the delivered width)
    out.wid *= mixn(1, Math.sqrt(flameValue('ignition', ms, 2) / IGN_WID), wi);
    out.coreLen *= mixn(1, flameValue('ignition', ms, 3) / IGN_CORE, wi);
    out.coreR = mixn(out.coreR, 0.66, wi * (1 - ease(ms / IGNITE_MS)));
    out.heat = mixn(out.heat, Math.max(c.heat, flameValue('ignition', ms, 5)), wi);
    out.pale = mixn(out.pale, flameValue('ignition', ms, 6), wi);
    out.outer *= mixn(1, flameValue('ignition', ms, 7), wi);
    out.die = Math.max(out.die, wi * flameValue('ignition', ms, 8));
    out.move = mixn(out.move, 1, wi * (1 - ease(ms / IGNITE_MS)));
  }
  return out;
}
/** The glow left in a bell `ms` after cutoff: its strength, 0 to 1, by the settings the burn was in, and the band's height in units. */
export function coolLook(ms: number, w: Weights, k: number, out = { a: 0, band: 1 }) {
  let gain = 0;
  for (const s of SETTINGS) gain += w[s] * coolingGain[s];
  out.a = ms >= 0 ? clamp(coolValue('brake', ms, 1) * gain * k, 0, 1) : 0;
  out.band = coolValue('brake', Math.max(0, ms), 2);
  return out;
}

/**
 * The same glow held `hold` times as long, and starting that much higher up the bell (by the root of it): two thirds of a second of white on a
 * bell two px tall is over before a reader has looked. The white draws back down to the lip as it goes, which is what reads as cooling.
 * `hot` is how much of the heat is still in the metal (1 at cutoff, 0 when the glow is gone): white on grey steel is a faint change at a
 * reader's size, so the glow starts in the flame's own colour and pales to white by it.
 */
export function coolHeld(ms: number, w: Weights, k: number, hold: number, out = { a: 0, band: 1, hot: 0 }) {
  const h = Math.max(hold, 0.1);
  coolLook(ms < 0 ? ms : ms / h, w, k, out);
  out.band *= Math.sqrt(h);
  out.hot = ms >= 0 ? coolValue('brake', ms / h, 1) / COOL_AT_CUT : 0;
  return out;
}
const COOL_AT_CUT = coolValue('brake', 0, 1);

/** The paper's share of the heart's deeper line (the rest is the accent). */
const DEEP = 0.4;
/**
 * The heart of a plume: `core` is how much of the pale accent its hot middle keeps instead of going out to white, and `edge` the opacity of
 * the line of accent a plume in vacuum keeps inside its rim (none in air or at a landing, where the envelope is solid accent already).
 * `heart` is the tuned strength, 0 for the flame as it was; `opacity` the plume's own.
 */
export function heartLook(heart: number, w: Weights, opacity: number, out = { core: 0, edge: 0 }) {
  const h = clamp(heart, 0, 1);
  out.core = h;
  out.edge = clamp(h * heartEdge * clamp(w.high + w.brake, 0, 1) * clamp(opacity, 0, 1), 0, 1);
  return out;
}

/**
 * What draws a flame whole, from the tuned strengths (`close` and `bell`, 0 for the flame as it was) and the settings' weights. `close` is how much of
 * the booster's core goes over into its skin: only the booster's, and only in air and at the landing burn; it rises fast, so that the shipped 0.7 is
 * all but closed. `open` is how far the near end of the ship's plume is a bell out of the nozzle: only the ship's, only above the clouds, and it goes
 * with the looks by setting (`looksK`, 0 for one shape). The braking burn has neither.
 */
export function wholeLook(booster: boolean, w: Weights, close: number, bell: number, looksK: number, out = { close: 0, open: 0 }) {
  const c = clamp(close, 0, 1);
  out.close = booster ? c * (2 - c) * clamp(w.air + w.landing, 0, 1) : 0;
  out.open = booster ? 0 : clamp(bell, 0, 1) * clamp(w.high, 0, 1) * clamp(looksK, 0, 1);
  return out;
}
/** How much a flame `px` wide is one too narrow for two colours: 1 from `closeThin[0]` down, 0 from `closeThin[1]` up. */
export const thinLook = (px: number) => ease((closeThin[1] - px) / (closeThin[1] - closeThin[0]));

type P = { live: boolean; x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number; r0: number; r1: number; a: number; rcs: boolean; drag: number; m: number };

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export interface Flame3D {
  /** Added to the rocket group (outside its rolling part). */
  group: Group;
  /** Added to the rocket's scene (not the rocket): the puffs, whose positions are window-anchored. */
  puffs: Object3D;
  /** The light left in the bells after cutoff. It hangs in `group`, its y = 0 at the nozzle face; a host whose bells are off the axis hangs it on what rolls. */
  glow: Mesh;
  setPalette(p: Palette): void;
  /** Place and shade the flame for this frame. `base` = nozzle face y (model units); `noz` the lit nozzle's radius where it is not the ship's (so
   * a flame given one is the booster's: `wholeLook`). */
  update(f: Flame3, opts: { t: number; opacity: number; reduced: boolean; base: number; noz?: number }): void;
  /** Out and cold (the host has put the engine away): the next light is a first one, and no glow is owed. */
  rest(): void;
  /** Dev checks: the look as last drawn, the settings' weights, and the glow. */
  look(): { look: FlameLook; w: Weights; glow: number; igniteMs: number; whole: { close: number; open: number; thin: number } };
  /** Step the puffs once per new rocket frame, then write them (window px -> the rocket's scene). */
  tick(o: { t: number; f: Flame3; opacity: number; reduced: boolean; fz: number; rx: number; ry: number; ppu: number; rocket: Object3D; base: number; puffsIn?: Puff3[]; hide: boolean }): void;
  dispose(): void;
}

// (with no mouths given: one nozzle the plume's own width and 2 units tall, which is the ship's)
export function createFlame3D(pal: Palette, lips: readonly Lip[] = [[0, 0, FLAME_R, FLAME_R, 2]]): Flame3D {
  const geo = flameGeometry();
  const v3 = (c: [number, number, number]) => new Vector3(c[0], c[1], c[2]);
  const mk = (core: boolean, a: [number, number, number], b: [number, number, number]) => new ShaderMaterial({
    vertexShader: FLAME_VS, fragmentShader: FLAME_FS, transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: {
      uR: { value: FLAME_R }, uL: { value: FLAME_LEN }, uTime: { value: 0 }, uMove: { value: 1 }, uCore: { value: core ? 1 : 0 },
      uA: { value: v3(a) }, uB: { value: v3(b) }, uPaper: { value: v3(pal.paper) }, uOpacity: { value: 0 }, uHeat: { value: 0 }, uFall: { value: core ? 0.9 : 1.25 }, uDie: { value: 0 },
      uBell: { value: 0 }, uBase: { value: 1 }, uPale: { value: 0 }, uHeart: { value: 0 }, uEdge: { value: 0 },
      uOpen: { value: 0 }, uMouth: { value: 1 }, uClose: { value: 0 }, uThin: { value: 0 }, uReach: { value: 1 },
    },
  });
  const outerMat = mk(false, pal.accent, mix3(pal.accent, pal.paper, 0.55));
  // (the core's second colour is its heart's deeper line: the accent, a little over half of it)
  const coreMat = mk(true, pal.core, mix3(pal.accent, pal.paper, DEEP));
  const outer = new Mesh(geo, outerMat), core = new Mesh(geo, coreMat);
  outer.renderOrder = 3; core.renderOrder = 4;
  outer.frustumCulled = core.frustumCulled = false;
  // the glow in the bells: white, on the metal
  const glowGeo = glowGeometry(lips);
  const glowMat = new ShaderMaterial({
    vertexShader: GLOW_VS, fragmentShader: GLOW_FS, transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { uW: { value: new Vector3(1, 1, 1) }, uCool: { value: 0 }, uBand: { value: 1 } },
  });
  const glow = new Mesh(glowGeo, glowMat);
  glow.renderOrder = 4; glow.frustumCulled = false; glow.visible = false;
  const group = new Group();
  group.add(outer, core, glow);

  // ---- the look's clocks: all on the frame's own time, stepped once per new frame ----
  const w: Weights = { air: 1, high: 0, brake: 0, landing: 0 }, to: Weights = { air: 1, high: 0, brake: 0, landing: 0 }, hotW: Weights = { air: 1, high: 0, brake: 0, landing: 0 };
  const lk: FlameLook = { ...PLAIN }, clocks = { igniteMs: -1, ign: 0, brakeMs: 0, landMs: 0, th: 0, len: 0, heat: 0, k: 1 }, cool = { a: 0, band: 1, hot: 0 }, heart = { core: 0, edge: 0 }, whole = { close: 0, open: 0 };
  let upT = NaN, on = false, offT = -Infinity, igT = -Infinity, hot = false, cutT = -Infinity, lenK = 1;
  /** The braking and the landing burn: lit now, when it began and when it last went out. */
  const spell = { brake: { on: false, t0: -Infinity, off: -Infinity }, landing: { on: false, t0: -Infinity, off: -Infinity } };
  /** Out and cold: the next light is a first one, and nothing is left of the last burn. */
  function rest() {
    upT = NaN; on = hot = false; offT = igT = cutT = -Infinity;
    for (const s of [spell.brake, spell.landing]) { s.on = false; s.t0 = s.off = -Infinity; }
  }
  /** One new frame: which setting it is in (eased over a tenth of a second, so a change of setting is not a pop), and when each spell began. */
  function step(f: Flame3, o: { t: number; opacity: number }) {
    if (o.t < upT) rest(); // the clock went back (a pinned frame, a new page): nothing carries over
    const dt = o.t - upT, jump = !(dt > 0 && dt < 0.25);
    upT = o.t;
    burnWeights(f, to);
    for (const name of SPELLS) {
      const s = spell[name], lit = to[name] > 0.5;
      // (a burn that only blinks goes on from where it was)
      if (lit && !s.on && o.t - s.off > 0.3) s.t0 = o.t;
      if (!lit && s.on) s.off = o.t;
      s.on = lit;
    }
    const k = jump ? 1 : 1 - Math.exp(-dt / 0.09);
    for (const s of SETTINGS) w[s] += (to[s] - w[s]) * k;
    // a first light: lit after more than a second out
    const lit = o.opacity > 0.02 && f.th > 0.04;
    if (lit && !on && o.t - offT > 1.2) igT = o.t;
    if (!lit && on) offT = o.t;
    on = lit;
    // the glow: after a burn that was working, from the moment it is out
    if (o.opacity > 0.3 && f.th > 0.3) { hot = true; cutT = -Infinity; hotW.air = w.air; hotW.high = w.high; hotW.brake = w.brake; hotW.landing = w.landing; }
    else if (hot && (o.opacity < 0.03 || f.th < 0.06)) { hot = false; cutT = o.t; }
  }

  // the puffs
  const pg = new IcosahedronGeometry(1, 1);
  const aA = new InstancedBufferAttribute(new Float32Array(N_PUFF), 1), aC = new InstancedBufferAttribute(new Float32Array(N_PUFF), 1);
  pg.setAttribute('aA', aA); pg.setAttribute('aC', aC);
  const soot = mix3(pal.ink, pal.paper, 0.78);
  const puffMat = new ShaderMaterial({
    vertexShader: PUFF_VS, fragmentShader: PUFF_FS, transparent: true, depthWrite: false,
    uniforms: { uHot: { value: v3(mix3(pal.accent, pal.paper, 0.25)) }, uSoot: { value: v3(soot) }, uRcs: { value: v3(mix3(pal.paper, pal.ink, 0.2)) }, uPaper: { value: v3(pal.paper) } },
  });
  const mesh = new InstancedMesh(pg, puffMat, N_PUFF);
  mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.count = 0; mesh.visible = false;
  const pool: P[] = Array.from({ length: N_PUFF }, () => ({ live: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, r0: 1, r1: 1, a: 0, rcs: false, drag: 1, m: 0 }));
  let lastT = -1, acc = 0;
  const m4 = new Matrix4(), q0 = new Quaternion(), vp = new Vector3(), vs = new Vector3(), tip = new Vector3(), axis = new Vector3();
  const free = () => pool.find((p) => !p.live);

  function mix3(a: [number, number, number], b: [number, number, number], k: number): [number, number, number] {
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }

  let accent = pal.accent;
  const api: Flame3D = {
    group,
    puffs: mesh,
    glow,
    setPalette(p) {
      accent = p.accent;
      outerMat.uniforms.uA!.value.set(...p.accent); outerMat.uniforms.uB!.value.set(...mix3(p.accent, p.paper, 0.55)); outerMat.uniforms.uPaper!.value.set(...p.paper);
      coreMat.uniforms.uA!.value.set(...p.core); coreMat.uniforms.uB!.value.set(...mix3(p.accent, p.paper, DEEP)); coreMat.uniforms.uPaper!.value.set(...p.paper);
      puffMat.uniforms.uHot!.value.set(...mix3(p.accent, p.paper, 0.25)); puffMat.uniforms.uSoot!.value.set(...mix3(p.ink, p.paper, 0.78));
      puffMat.uniforms.uRcs!.value.set(...mix3(p.paper, p.ink, 0.2)); puffMat.uniforms.uPaper!.value.set(...p.paper);
    },
    update(f, o) {
      if (o.t !== upT) step(f, o);
      // the look for this setting. Reduced motion: the shapes, settled, and nothing that moves (no catching, no flutter, no glow)
      const still = o.reduced;
      clocks.igniteMs = still ? -1 : (o.t - igT) * 1000; clocks.ign = f.burn ? w.air : w.air * ease((f.e - 0.45) / 0.35);
      clocks.brakeMs = still ? 1e9 : (o.t - spell.brake.t0) * 1000; clocks.landMs = still ? 1e9 : (o.t - spell.landing.t0) * 1000;
      clocks.th = still ? 9 : f.th; clocks.len = still ? 9 : f.len;
      clocks.heat = Math.max(f.brake ? 1 : 0, clamp((f.th - 0.45) / 0.8, 0, 1)); clocks.k = looks.flame;
      flameLook(w, clocks, lk);
      const heat = lk.heat;
      lenK = lk.len;
      // the radius: the nozzle's at wid 1; a hard burn swells it a touch; a stub of a flame (idle ember) is not wider than it is long
      const L = FLAME_LEN * Math.max(0.001, f.len * lk.len), stub = 0.45 * L + 1.6;
      const R = Math.min(FLAME_R * f.wid * lk.wid * (1 + 0.16 * heat), stub), noz = Math.min(o.noz ?? FLAME_R, stub);
      const cr = clamp(f.core / 0.62, 0.4, 1.6);
      const time = still ? 0 : o.t * (f.flick > 0 ? f.flick : 1);
      group.position.y = o.base;
      const u = outerMat.uniforms, c = coreMat.uniforms, Ro = R * lk.edge, Rc = R * lk.coreR * Math.pow(cr, 0.6);
      u.uR!.value = Ro; c.uR!.value = Rc;
      u.uL!.value = L; c.uL!.value = L * clamp(f.core * lk.coreLen, 0.15, 0.97);
      wholeLook(o.noz !== undefined, w, flameWhole.close, flameWhole.bell, looks.flame, whole);
      c.uClose!.value = whole.close; c.uReach!.value = c.uL!.value / L;
      u.uOpacity!.value = clamp(o.opacity * (0.55 + 0.35 * clamp(f.th, 0, 1.25)) * (0.55 + 0.45 * f.e + 0.2), 0, 1.2) * lk.outer * (1 - closeTrim * whole.close);
      c.uOpacity!.value = clamp(o.opacity * (0.55 + 0.45 * clamp(f.th, 0, 1.25)), 0, 1.2) * lk.inner;
      // the nozzle end: the envelope leaves at the nozzle's width, the core at the same share of it as it has of the plume
      u.uBase!.value = mixn(1, noz / Math.max(Ro, 0.01), lk.pin); c.uBase!.value = mixn(1, noz / Math.max(R, 0.01), lk.pin);
      // (a bell out of the nozzle: all the way to the nozzle's width, the core at the same share of it)
      u.uMouth!.value = Math.min(1, noz / Math.max(Ro, 0.01)); c.uMouth!.value = Math.min(1, noz / Math.max(R, 0.01));
      u.uOpen!.value = c.uOpen!.value = whole.open;
      u.uFall!.value = 1.25 + 0.95 * lk.soft; u.uPale!.value = lk.pale;
      u.uBell!.value = c.uBell!.value = lk.bell; u.uTime!.value = c.uTime!.value = time; u.uMove!.value = c.uMove!.value = still ? 0 : lk.move;
      u.uHeat!.value = c.uHeat!.value = heat; u.uDie!.value = c.uDie!.value = still ? 0 : Math.max(f.dying, lk.die);
      heartLook(engineEnd.heart, w, o.opacity, heart);
      c.uHeart!.value = heart.core; u.uEdge!.value = heart.edge;
      outer.visible = core.visible = o.opacity > 0.01;
      // the glow in the bells
      coolHeld(still ? -1 : (o.t - cutT) * 1000, hotW, looks.cooling, looks.coolHold, cool);
      glowMat.uniforms.uCool!.value = cool.a; glowMat.uniforms.uBand!.value = cool.band;
      const tint = cool.hot * looks.coolTint;
      (glowMat.uniforms.uW!.value as Vector3).set(1 + (accent[0] - 1) * tint, 1 + (accent[1] - 1) * tint, 1 + (accent[2] - 1) * tint);
      glow.visible = cool.a > 0.004;
      group.visible = outer.visible || (glow.visible && glow.parent === group);
    },
    rest() { rest(); glow.visible = false; glowMat.uniforms.uCool!.value = 0; },
    look: () => ({ look: { ...lk }, w: { ...w }, glow: cool.a, igniteMs: clocks.igniteMs, whole: { ...whole, thin: coreMat.uniforms.uThin!.value as number } }),
    tick(o) {
      const { f, fz, rx, ry, ppu } = o;
      const dt = lastT < 0 ? 0 : clamp(o.t - lastT, 0, 0.1);
      const fresh = o.t !== lastT;
      lastT = o.t;
      // how wide the flame is on screen, which only this call knows (`ppu`); the frame is drawn after it
      coreMat.uniforms.uThin!.value = thinLook(2 * (outerMat.uniforms.uR!.value as number) * ppu);
      if (o.hide || o.reduced) { for (const p of pool) p.live = false; mesh.count = 0; mesh.visible = false; acc = 0; return; }
      if (fresh) {
        // age and move
        for (const p of pool) {
          if (!p.live) continue;
          const k = (o.t - p.t) / p.life;
          if (k >= 1 || k < -0.5) { p.live = false; continue; }
          const dr = Math.exp(-p.drag * dt);
          p.vx *= dr; p.vy *= dr; p.vz *= dr;
          p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        }
        for (const q of o.puffsIn ?? []) {
          const p = free(); if (!p) break;
          Object.assign(p, { live: true, x: q.x, y: q.y, z: o.rocket.position.z, vx: q.vx, vy: q.vy, vz: 0, t: o.t, life: Math.max(0.05, q.life), r0: 3.5 * q.s0, r1: 3.5 * q.s1, a: q.a, rcs: true, drag: 3, m: q.m ?? 0 });
        }
        // shed from the tip: a few per second at a cruise burn, more at the brake, none when it is only an ember
        const rate = o.f.parts * (f.th > 0.2 ? (3 + 16 * clamp(f.th, 0, 1.25)) * (0.4 + 0.6 * f.e) : 0) * (1 - f.dying * 0.6);
        acc += rate * dt;
        const L = FLAME_LEN * Math.max(0.001, f.len * lenK); // the tip as drawn (update's look)
        while (acc >= 1) {
          acc -= 1;
          const p = free(); if (!p) break;
          tip.set(rnd(-0.6, 0.6), o.base - L * rnd(0.82, 1.0), rnd(-0.6, 0.6));
          o.rocket.localToWorld(tip);
          axis.set(0, -1, 0).transformDirection(o.rocket.matrixWorld);
          const sp = rnd(22, 60) * ppu;
          Object.assign(p, {
            live: true, x: rx + tip.x * fz, y: ry - tip.y * fz, z: tip.z,
            vx: axis.x * sp + rnd(-14, 14) * ppu, vy: -axis.y * sp + rnd(-14, 14) * ppu, vz: axis.z * sp + rnd(-10, 10) * ppu,
            t: o.t, life: rnd(0.5, 0.95), r0: rnd(0.5, 0.95) * ppu, r1: rnd(1.5, 2.3) * ppu, a: rnd(0.5, 0.8) * clamp(0.5 + f.th, 0.5, 1.3) * o.opacity, rcs: false, drag: 1.6, m: 0,
          });
        }
      }
      // write: window px -> the rocket's scene (camera axis through the rocket: world = (window - rocket) / fz)
      let n = 0;
      for (const p of pool) {
        if (!p.live) continue;
        const k = (o.t - p.t) / p.life;
        if (k < 0) continue;
        const r = (p.r0 + (p.r1 - p.r0) * (1 - (1 - k) * (1 - k))) / fz;
        vp.set((p.x - rx) / fz, -(p.y - ry) / fz, p.z);
        vs.set(r, r, r);
        m4.compose(vp, q0, vs);
        mesh.setMatrixAt(n, m4);
        // (a marked thruster puff keeps more of itself for longer, and carries its mark to the shader for its grey)
        const fade = Math.pow(1 - k, p.rcs ? 2 - 0.9 * Math.min(1, p.m) : 1.5) * Math.min(1, k / 0.08 + 0.15);
        aA.array[n] = p.a * fade;
        aC.array[n] = p.rcs ? 2 + p.m : k;
        n++;
      }
      mesh.count = n; mesh.visible = n > 0;
      if (n > 0) { mesh.instanceMatrix.needsUpdate = true; aA.needsUpdate = true; aC.needsUpdate = true; }
    },
    dispose() { geo.dispose(); pg.dispose(); outerMat.dispose(); coreMat.dispose(); puffMat.dispose(); mesh.dispose(); glow.removeFromParent(); glowGeo.dispose(); glowMat.dispose(); },
  };
  return api;
}
