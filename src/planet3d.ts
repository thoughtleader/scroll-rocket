/**
 * The scroll target's three.js space. Loaded lazily by ScrollTarget after first paint. ScrollTarget (the planet, its moons)
 * and Rocket (the flier) own all motion state and hand it over each frame as a PlanetFrame and a RocketFrame; this module only draws them
 * into ONE transparent canvas, so the rocket and the planet share a depth buffer: the rocket passes in front of or behind the ring for real.
 * It is written to be tweaked, not small: every look value is a named constant or a uniform fed from the CSS custom properties.
 *
 * Canvas: a fixed strip down the window's right edge (the planet's column, the rocket's lane and the pad), full window height, above the pill
 * (z 901, below the rocket layer, which keeps the vapour, plasma and the grab area). Frames are in window px; the renderer maps them to the strip.
 *
 * World: CSS px, y up, the planet at the origin (its centre, at z = zp), the camera on +z camD px away. The camera's view window is shifted every
 * frame so the planet sits on the optical axis (no off-axis skew however far down the page it is); the rocket, wherever it is, is turned to face the
 * eye (a billboard), so a flier far from the planet still looks head-on, exactly as the flat art does.
 *
 * Planet look (flat / illustrative): a quantised lambert ramp in the paper palette resolved from the CSS tokens. Bands, streaks, spot and the accent band
 * are analytic (no textures), so they wrap the sphere, foreshorten at the limb and spin by offsetting longitude. The axis can tilt toward the viewer
 * and precess (the ring tilts with it); the terminator is a real day/night edge from the light-angle slider; the ring is a real tilted plane with a thin
 * lip, crisp sub-bands and a dark gap, casting a shadow band on the disc while the planet shadows the back of the ring (all analytic, in the shaders).
 *
 * Rocket: the same drawing as RocketArt in 3D (a body of revolution, four fin plates, the window and band as decals, the grey nozzle), flat
 * ink at rest so the pad looks the same, lit and spinning in flight; its halo and flame are flat billboards in the same scene.
 */
import {
  BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, IcosahedronGeometry, Mesh, PerspectiveCamera,
  Quaternion, RingGeometry, Scene, Shape, ShapeGeometry, ShaderMaterial, SphereGeometry, Vector2, Vector3, Vector4, WebGLRenderer, BufferAttribute,
  PlaneGeometry, Points,
} from 'three';
import { BLAST, DUST_STRIDE, SHARD_STRIDE, type MoonFx } from './moonBlast';
import { createRocketParts, noseProfile } from './rocketParts3d';
import { createFlame3D, type Flame3, type Puff3 } from './flame3d';
import { createBooster3D, type BoosterFrame } from './booster3d';
import { createSaucer3D, type SaucerFrame } from './saucer3d';
import { swarmBusy, type Swarm } from './core/swarm';
import { MOONS } from './core/moons';
import { PREC_DEG, PREC_T } from './core/arc';
import type { HullLight } from './core/wear';
import { extrasOn } from './core/extras';
import { moonShadow } from './assets/planet-day';
import { detailAt, planetEcho } from './assets/small-details';
import { createSats3D, solid } from './sats3d';
import { fragments, moonPieces } from './assets/wreckage';
import { scrollTarget } from './ScrollTarget';
import { handed, type PlanetSays } from './core/frames';
import { webglAvailable } from './webglProbe';
import { orGrounded } from './grounded';
import { RING_SPAN, WORLDS, type World } from './core/tune';
import type { RocketParts } from './rocketParts3d';

/**
 * The ring's bands (inner radius, outer radius, density; disc radii, the gaps between them are the dark gaps), the body's grey belts and the place of its pink
 * band are a world's (core/tune WORLDS): the first world is the planet as first drawn, and what every uniform below starts as. RING_IN to RING_OUT is the most
 * any world's ring covers (the mesh); a world's own ring may start farther out (uSpan).
 */
const RING_IN = RING_SPAN[0], RING_OUT = RING_SPAN[1];
/** The ink in the ring's gaps, unless the world says another. */
const RING_GAP_INK = 0.3;
/** How many ring bands and body belts the shaders read (a world with fewer leaves the rest empty). */
const BAND_N = 8, BELT_N = 6;
/** The ring's thin lip (its edge thickness) and where its walls stand, disc radii. */
const LIP_H = 0.045, LIP_OUT = 1.52, LIP_IN = 1.1;
/**
 * The line round the planet's edge (PlanetFrame.line): its width as a share of the planet's radius on screen (the weight of the dark line the ring ends in,
 * so the two grow together as the planet comes near) and its least width (CSS px), how much ink it is at full strength on the shade side (x the strength,
 * so the shipped 0.6 is about two thirds ink), the share of that the lit side keeps, and over how many CSS px it fades out where the window's edge cuts
 * the planet.
 */
const EDGE_W = 0.025, EDGE_W_MIN = 1, EDGE_INK = 1.1, EDGE_LIT = 0.7, EDGE_FADE = 6;
/**
 * The half-tone step the planet's lit side ends in (PlanetFrame.dayEdge): how far it reaches from the light's first step toward the shade and toward the
 * light, in the light's cosine, at full strength. At the shipped 0.6 it is 5 to 7 px wide on the planet at the end of a page.
 */
const DAY_EDGE = { shade: 0.103, lit: 0.047 } as const;
/**
 * The moons' night side (PlanetFrame.moonNight). `ink` is how far a night side goes toward ink as the light draws it (the planet's own night), `back` how much
 * of that is taken back at full strength, and `rim` how far a face must be turned from the eye to keep the whole of it: one darker step round the outline,
 * so that a paler moon still closes as a shape.
 */
const MOON_NIGHT = { ink: 0.62, back: 0.533, rim: 0.5 } as const;
/** How light a colour is, 0 to 1. */
const grey = (c: { x: number; y: number; z: number }) => 0.2126 * c.x + 0.7152 * c.y + 0.0722 * c.z;
/**
 * How far the moons' night side goes toward ink at strength `k` (0 to 1; 0: as far as the planet's, MOON_NIGHT.ink). It is never paler than the planet's own
 * night beside it: `moon`, `lit` and `ink` are how light the moon's colour, the planet's surface and the ink are (0 to 1), `lift` how far the planet's night
 * is lightened now (PlanetFrame.lift).
 */
export function moonNightInk(k: number, moon: number, lit: number, ink: number, lift = 0) {
  const want = MOON_NIGHT.ink - MOON_NIGHT.back * Math.min(1, Math.max(0, k));
  // the planet's night as the light draws it (its surface so far toward ink, then lightened), and the least ink that keeps the moon's as dark
  const planet = lit + (ink - lit) * MOON_NIGHT.ink * (1 - Math.min(1, Math.max(0, lift))), span = moon - ink;
  const least = span > 1e-6 ? (moon - planet) / span : 0;
  return Math.min(MOON_NIGHT.ink, Math.max(want, least, 0));
}
/** The rocket: its depth weave (px, s), how hard it leans toward the planet, and how far (px) the planet pulls at it. */
const R_WEAVE = 46, R_WEAVE_T = 6.5, R_LEAN = 0.4, R_LEAN_REACH = 380;
/** Bank: degrees of roll about its own axis per px/s of sideways speed (capped at BANK_MAX) and how quickly it settles (s). */
const BANK_K = 0.3, BANK_MAX = 38, BANK_TAU = 0.25;
/** The rocket's drawing frame (RocketArt): the pivot the flier turns about is (12, 14.6) of its 24 x 40 box. */
const PIVOT_Y = 14.6;

export type Palette = {
  lit: [number, number, number]; muted: [number, number, number]; ink: [number, number, number]; accent: [number, number, number];
  zone: [number, number, number]; zoneCloud: [number, number, number]; zoneWave: [number, number, number];
  ring: [number, number, number]; moon: [number, number, number];
  paper: [number, number, number]; core: [number, number, number]; band: [number, number, number];
};
/** CSS expressions the palette is resolved from (the stylesheet uses the same mixes for the SVG planet). */
export const PALETTE_CSS: Record<keyof Palette, string> = {
  lit: 'color-mix(in oklab, var(--muted) 24%, var(--paper))',
  muted: 'var(--muted)',
  ink: 'var(--ink)',
  accent: 'var(--accent)',
  zone: 'color-mix(in oklab, color-mix(in oklab, var(--accent) var(--target-band-mix, 55%), var(--paper)), white var(--target-band-light, 12%))',
  zoneCloud: 'color-mix(in oklab, var(--accent) 22%, white)',
  zoneWave: 'color-mix(in oklab, var(--accent) calc(var(--target-band-mix, 55%) + 4%), var(--paper))',
  ring: 'color-mix(in oklab, var(--muted) 72%, var(--paper))',
  moon: 'color-mix(in oklab, var(--muted) 86%, var(--paper))',
  paper: 'var(--paper)',
  core: 'color-mix(in oklab, var(--accent) 30%, var(--paper))',
  band: 'color-mix(in oklab, var(--muted) 70%, var(--paper))',
};
const FALLBACK: Palette = {
  lit: [0.88, 0.87, 0.85], muted: [0.42, 0.42, 0.4], ink: [0.1, 0.1, 0.1], accent: [0.84, 0, 0.16],
  zone: [0.95, 0.7, 0.72], zoneCloud: [0.99, 0.92, 0.93], zoneWave: [0.93, 0.62, 0.66], ring: [0.55, 0.54, 0.52], moon: [0.5, 0.5, 0.48],
  paper: [0.98, 0.97, 0.95], core: [0.96, 0.8, 0.8], band: [0.6, 0.6, 0.58],
};

/** A moon relative to the planet's centre: world px (x right, y DOWN as ScrollTarget computes it, z toward the viewer) and its world radius. */
export type FrameMoon = { x: number; y: number; z: number; r: number };
export type PlanetFrame = {
  /** The planet's centre, window px. */
  cx: number; cy: number;
  /** World radius (px), its depth (zp, toward the viewer) and the camera's distance (px). With perspective on the swell is a dolly: zp > 0 as it comes near. */
  Rw: number; zp: number; camD: number;
  /** Leaving: how far what goes round it (the satellites, their pieces) has been gathered in behind it, 0 to 1. */
  gather?: number;
  /** Phases, radians: the surface, the band's two weather layers. */
  spin: number; zoneA: number; zoneB: number;
  moons: FrameMoon[]; moonsOn: boolean;
  /** Tuned look controls: light azimuth (deg), ring opening (deg), ring contrast, toon steps. */
  light: number; ringTilt: number; ringContrast: number; steps: number;
  /** The 3D behaviours, each its own switch. */
  tiltOn: boolean; termOn: boolean; shadowOn: boolean; limbOn: boolean; glintOn: boolean;
  /**
   * The day: the planet, its ring and its moons have a light of their own, which follows the reader down the page (the ship keeps `light`). Its angle
   * (deg; absent: `light`), the gain on the ring's shadow on the disc (absent: 1), how much of the bands' ink is held back, how far every tone of the light
   * is brought back toward the surface's colour and how far the night side is lightened (each 0 to 1, absent: 0), and how strong the moons' shadows on the
   * planet and the ring are (0 or absent: none).
   */
  dayLight?: number; ringShade?: number; pale?: number; soft?: number; lift?: number; moonCast?: number;
  /**
   * Where the night is wide: how wide the flat half-tone step is that the lit side ends in (0 to 1; 0 or absent: none, it ends in one line), and how far the
   * moons' night side is taken back from ink (0 to 1; 0 or absent: as dark as the planet's night).
   */
  dayEdge?: number; moonNight?: number;
  /** How strong the planet's reflection on the ship's steel is on a close pass (0 or absent: never). */
  echo?: number;
  /**
   * The ink line round the planet's edge, 0 to 1 (0 or absent: none, the edge is its two limb steps), and how solid the near half of the ring is where it
   * crosses the disc, 0 to 1 (0 or absent: the disc and its accent band show through it; 1: it is there the same greys it is against the page).
   */
  line?: number; ringSolid?: number;
  /** How much paper is laid under the ring where a moon is behind it (0 to 1; absent or 0: none). */
  ringOverMoon?: number;
  /** Which planet this is (core/tune WORLDS): its ring's bands, its belts, its pink band's place, its greys and its turn on screen. Absent: the first, the planet as first drawn. */
  world?: World;
  /**
   * The world's own act (core/arc), each absent: none. `acting`: one is playing. `tip`: how far the ring and the axis with it are tipped from their opening to
   * edge-on, 0 to 1. `wobbleLag`: how far the axis's wobble has been held back, s. `sweep`: how strong the bright sweep along the ring's near half is, 0 to 1,
   * and `sweepAt` how far along its way it is, 0 to 1.
   */
  acting?: boolean; tip?: number; wobbleLag?: number; sweep?: number; sweepAt?: number;
  /** How many times the reach of one pixel the edges of the ring's shadow on the disc are softened over (0 or absent: the fixed, fine edge). */
  shadowSoft?: number;
  /** The pink band's spot and clouds are as wide as the body's own latitude makes them, the spot a little smaller on a much widened band (false or absent: as the band's latitude makes them). */
  poleTrue?: boolean;
  /** Time, s (precession, the moons' tumble). */
  t: number;
  /** A clicked moon (moonBlast): its flash, shards and dust, and each moon's own scale and opacity. Absent: nothing is broken. */
  fx?: MoonFx;
};
export type RocketFrame = {
  /** The pivot the flier turns about (the SVG's (12, 14.6)), window px. */
  x: number; y: number;
  /** Px per drawing unit (the flier's size x its growth), the heading (deg clockwise, 0 = nose up) and the roll program's angle (deg). */
  u: number; a: number; roll: number;
  /** Velocity, px/s. */
  vx: number; vy: number;
  /** Out-of-plane pitch (deg) while it turns end for end: the nose swings toward the eye, so the flip reads in 3D. */
  tilt?: number;
  /** 0 on the pad, 1 once clear of it: how much of the 3D look (light, depth weave) is in. */
  shade: number;
  /** The flame's scale about the nozzle (x, y) and its opacity (the SVG flame's, with its per-frame jitter; the 3D flame reads `fl3` instead, `fo` stays its master opacity). */
  fx: number; fy: number; fo: number;
  /** The 3D flame's jitter-free plume (flame3d); absent (a pinned debug frame): derived from fx, fy. */
  fl3?: Flame3;
  /** RCS puffs emitted since the last frame, window px (flame3d). */
  puffs?: Puff3[];
  /** Switches: bank and pitch; the depth weave. */
  bankOn: boolean; depthOn: boolean;
  /** Depth scale: how far it is into the scene, 0 on the pad's plane to 1 at the planet's depth, and the distance between those planes (world px; 0: off, the rocket stays on one plane). */
  zf: number; zN: number;
  /** The rocket's depth now (world z, before the weave): the pad's plane at zf 0, parked in front of the planet at zf 1. */
  zr: number;
  /** Without its paper outline: in orbit, where it turns out of the page and the flat outline would show beside it. */
  bare?: boolean;
  /** In its slow orbit, with time for what it unfolds there (rocketParts3d); absent: told from its speed, depth and flame. */
  park?: boolean;
  /** A good moment to open the hatch: in orbit, with the slow near side ahead, where what unfolds will be seen (absent: any moment). */
  show?: boolean;
  /** How deep in the planet's shadow it is, 0 to 1: it goes dark as it passes behind. */
  dim?: number;
  /** How startled it is, 0 to 1 (a piece of wreckage is coming for it: flight/flight's step aside): the porthole opens that much of the way to wide. */
  alarm?: number;
  /** How much of the porthole's pinch at the alarm's first moment is drawn, 0 to 1 (the `--rocket-dodge-flinch` tune; 1 if not said). */
  flinch?: number;
  /** What its flights home have left on the tiles, 0 (new) to 3. */
  wear?: number;
  /** The heat of a flight home on the hull, and a reflection and a shadow passing over it (core/wear HullLight); absent: none of it. */
  hull?: HullLight;
  /** Debug only (pin): draw it in the planet's wide camera as it was first drawn, to compare the takeoff stretch. */
  oneCam?: boolean;
  /** Atmospheric fade with depth, 0 (none) to 1 (into the paper). */
  fade: number;
  /** Time, s. */
  t: number;
};

export interface Space3D {
  canvas: HTMLCanvasElement;
  /** Size the strip (CSS px) and say where its left edge is in the window. */
  resize(w: number, h: number, left: number): void;
  setPalette(p: Partial<Palette>): void;
  /** Hand over this frame's planet (or null: hidden); drawn before the frame is painted. */
  setPlanet(f: PlanetFrame | null): void;
  /** Hand over this frame's rocket (or null: it is the SVG, or on the pad); drawn before the frame is painted. */
  setRocket(f: RocketFrame | null): void;
  /** Hand over this frame's booster (or null: none, or it is the SVG) and draw; `later` when setRocket follows and draws both. */
  setBooster(f: BoosterFrame | null, later?: boolean): void;
  /** Hand over the saucer (or null); the next planet or rocket frame draws it. */
  setSaucer(f: SaucerFrame | null): void;
  /** Hand over the satellites and their pieces (or null); the next planet or rocket frame draws them as they are then. */
  setSats(s: Swarm | null): void;
  /**
   * At idle: build the break-up's shards for `n` fragments, then, in short slices, make every shader program the scene will need and draw each thing
   * once where it cannot be seen, so that neither the planet's arrival, a satellite, debris nor the first click on a moon stops to compile.
   */
  prewarm(n: number): void;
  /**
   * Every program has linked, so a draw no longer stops to wait for one. Until then nothing is painted here and the ship stays the flat one (flight/draw
   * asks this each frame); it turns to the 3D one on the first frame after. Always true while a motion-trace harness drives the page.
   */
  ready(): boolean;
  dispose(): void;
}

/** A step of the warm-up; false: not ready yet, ask again in the next slice. */
export type WarmStep = () => boolean | void;
/** Runs `steps` in order in slices of about `budget` ms (one step at least), each handed to `later`; `after` ends every slice. Stops for good once `go` says no. */
export function inSlices(steps: WarmStep[], later: (f: () => void) => void, go: () => boolean, after: () => void = () => {}, budget = 5, now = () => performance.now()) {
  let i = 0;
  const slice = () => {
    if (!go()) return;
    const t0 = now();
    while (i < steps.length && steps[i]!() !== false) { i++; if (now() - t0 >= budget) break; }
    after();
    if (i < steps.length) later(slice);
  };
  later(slice);
}

const GLSL_COMMON = /* glsl */ `
  const float PI = 3.14159265;
  const float D2R = 0.01745329;
  uniform vec3 uL;        // unit vector toward the light, world
  uniform float uSteps;
  uniform float uTerm;    // 1: a real terminator (night side, crisp day/night edge); 0: the soft half-lambert wrap
  uniform float uDayEdge; // the half-tone step the lit side ends in, 0 to 1: how wide it is (0: none, the lit side ends in one line)
  // quantise x (0..1) into n flat levels, 1px soft edges; returns 0..1
  float quant(float x, float n) {
    float s = clamp(x, 0.0, 1.0) * n;
    float e = max(fwidth(s) * 0.8, 1e-3);
    float fl = floor(s);
    float v = fl + smoothstep(0.0, e, s - fl);
    return clamp((v - 1.0) / max(n - 1.0, 1.0), 0.0, 1.0);
  }
  // the toon light: col is the surface, d = n.l, sh (0..1) an extra cast shadow on the day side
  // (one way out, at the end: with a return inside the branch some shader compilers warn that the result may be unset, once for each program)
  vec3 toonLight(vec3 col, vec3 muted, vec3 ink, float d, float sh) {
    vec3 c;
    if (uTerm > 0.5) {
      float e = fwidth(d) * 0.9 + 0.07;
      float day = smoothstep(-e, e, d);
      float lv = quant(clamp(d, 0.0, 1.0), max(uSteps - 1.0, 2.0));
      vec3 night = mix(col, ink, 0.62);
      vec3 shade = mix(col, muted, 0.55);
      c = mix(night, shade, day);
      // The lit side ends at the light's first step, a line straight across the belts where the light is nearly side on. With the edge on it ends in a
      // flat step instead, half way to the shade tone, from a little on the lit side of that line to further on the shaded side: the limb's two flat steps.
      if (uDayEdge > 0.0) {
        float n = max(uSteps - 1.0, 2.0), at = 1.0 / n, e1 = max(fwidth(d) * 0.8, 1e-4);
        float lo = at - ${DAY_EDGE.shade.toFixed(3)} * uDayEdge, hi = at + ${DAY_EDGE.lit.toFixed(3)} * uDayEdge;
        lv = mix(0.5 / (n - 1.0) * smoothstep(lo, lo + e1, d), lv, smoothstep(hi, hi + e1, d));
      }
      c = mix(c, col, day * lv);
      c = mix(c, mix(col, ink, 0.5), clamp(sh, 0.0, 1.0) * day);
    } else {
      float x = d * 0.5 + 0.56 - 0.34 * sh;
      float lit = quant(x, uSteps);
      c = mix(mix(col, muted, 0.55), col, lit);
    }
    return c;
  }
`;
const GLSL_RING = /* glsl */ `
  uniform vec3 uBands[${BAND_N}];
  uniform float uContrast;
  float bandDensity(float r, float aa, out float cover) {
    float d = 0.0; cover = 0.0;
    for (int i = 0; i < ${BAND_N}; i++) {
      vec3 b = uBands[i];
      float a = smoothstep(b.x - aa, b.x + aa, r) - smoothstep(b.y - aa, b.y + aa, r);
      cover = max(cover, a);
      d = max(d, a * mix(0.55, b.z, uContrast));
    }
    return clamp(d, 0.0, 1.0);
  }
`;

/** A moon's shadow on the planet and on the ring: the point is behind the moon as the light sees it, within the moon's radius of the line through it along the light. */
const GLSL_CAST = /* glsl */ `
  uniform vec4 uMoonCast[2];   // each moon from the planet's centre, disc radii (xyz), and its radius (w; 0: it casts nothing)
  uniform float uCastK;        // the shadow's depth (0: none)
  float moonCast(vec3 p) {
    if (uCastK <= 0.0) return 0.0;
    float s = 0.0;
    for (int i = 0; i < 2; i++) {
      vec4 m = uMoonCast[i];
      vec3 v = m.xyz - p;
      float a = dot(v, uL);
      if (m.w > 0.0 && a > 0.0) s = max(s, 1.0 - smoothstep(${moonShadow.core.toFixed(2)} * m.w, ${moonShadow.edge.toFixed(2)} * m.w, length(v - a * uL)));
    }
    return s * uCastK;
  }
`;

/** How many times as wide as first drawn a pink band may be and still take its spot with it (`--target-pole-true`). */
export const SPOT_MOST = 1.7;

const SPHERE_VS = /* glsl */ `
  varying vec3 vObj; varying vec3 vN; varying vec3 vW;
  void main() {
    vObj = position;
    vN = normalize(mat3(modelMatrix) * normal);   // a sphere about the planet's centre: this is also the unit world direction
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const SPHERE_FS = /* glsl */ `
  precision highp float;
  varying vec3 vObj; varying vec3 vN; varying vec3 vW;
  uniform vec3 uLit, uMuted, uInk, uAccent, uZone, uZoneCloud, uZoneWave;
  uniform float uSpin, uZoneA, uZoneB, uShadow, uShadowSoft, uLimb, uPale, uSoft, uLift, uPoleTrue;
  uniform vec3 uRingN, uCam;
  uniform vec4 uEdge;     // the edge line: its strength (0: none), its width and its fade at the window's edge (device px), and the canvas's width (device px)
  uniform vec3 uBelts[${BELT_N}];   // this world's grey belts: from and to (degrees of latitude) and weight (an empty one is all zeros)
  uniform vec3 uLook;     // this world's pink band: how far north of its first place it sits (radians) and how many times as wide; and how much ink its heaviest belt is
  ${GLSL_COMMON}
  ${GLSL_RING}
  ${GLSL_CAST}

  float wrapd(float a) { return mod(a + PI, 2.0 * PI) - PI; }
  float stripe(float lat, float lo, float hi, float aa) {
    return smoothstep(lo * D2R - aa, lo * D2R + aa, lat) - smoothstep(hi * D2R - aa, hi * D2R + aa, lat);
  }
  // rounded box on the surface: f = (lon, lat, half length, half thickness), degrees
  // (cw: how wide a degree of longitude is there, the cosine of the latitude on the body; lat may be the band's own)
  float feat(float lon, float lat, float cw, vec4 f, float aa) {
    vec2 p = vec2(wrapd(lon - f.x * D2R) * cw, lat - f.y * D2R);
    vec2 h = vec2(f.z, f.w) * D2R;
    vec2 q = abs(p) - h + h.y;
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - h.y;
    return 1.0 - smoothstep(-aa, aa, d);
  }
  float ell(float lon, float lat, float cw, vec4 f, float aa) {
    vec2 p = vec2(wrapd(lon - f.x * D2R) * cw, lat - f.y * D2R) / (vec2(f.z, f.w) * D2R);
    float d = (length(p) - 1.0) * min(f.z, f.w) * D2R;
    return 1.0 - smoothstep(-aa, aa, d);
  }

  const vec4 STREAKS[9] = vec4[9](
    vec4(-70.0, 33.5, 17.0, 2.3), vec4(30.0, 8.0, 25.0, 3.4), vec4(-48.0, -17.5, 12.0, 2.3),
    vec4(62.0, -39.0, 20.0, 3.4), vec4(-8.0, -41.0, 10.0, 2.3), vec4(150.0, 22.0, 20.0, 3.0),
    vec4(205.0, -30.0, 18.0, 3.0), vec4(125.0, -9.0, 28.0, 3.4), vec4(-135.0, 12.0, 14.0, 2.5));
  const vec4 LENS[5] = vec4[5](
    vec4(-70.0, 0.5, 26.0, 2.1), vec4(-22.0, -8.0, 20.0, 2.2), vec4(28.0, 2.5, 33.0, 1.9), vec4(5.0, -12.5, 14.0, 1.7), vec4(80.0, -4.0, 15.0, 2.1));
  const vec4 SWIRL[3] = vec4[3](vec4(-62.0, -10.0, 13.0, 1.3), vec4(2.0, -2.0, 16.0, 1.2), vec4(48.0, -12.0, 14.0, 1.2));
  const vec4 SPOT = vec4(-24.0, -5.7, 8.0, 4.1);
  const float SPOT_MOST = ${SPOT_MOST.toFixed(2)};   // round, the spot draws the eye: it does not grow with a band made wider than this many times

  void main() {
    vec3 o = normalize(vObj);
    float lat = asin(clamp(o.y, -1.0, 1.0));
    float lon = atan(o.z, o.x);
    float aa = max(length(fwidth(o)) * 0.8, 1e-4);

    // bands (fixed in latitude), then the streaks that turn with the surface: all on the sphere, so they curve and foreshorten toward the limb
    float bands = 0.0;
    for (int i = 0; i < ${BELT_N}; i++) bands += uBelts[i].z * stripe(lat, uBelts[i].x, uBelts[i].y, aa);
    vec3 col = uLit;
    float surf = 1.0 - uPale;   // the morning at the top of the page: the bands and streaks are fainter
    col = mix(col, uInk, uLook.z * surf * clamp(bands, 0.0, 1.0));
    float ls = lon - uSpin;
    float st = 0.0;
    for (int i = 0; i < 9; i++) st = max(st, feat(ls, lat, cos(lat), STREAKS[i], aa));
    col = mix(col, uInk, 0.2 * surf * st);

    // the accent band: lighter accent, its weather layers sliding at their own speeds (the churn). It, its weather and the spot are drawn in a latitude of
    // their own (zl), which is the body's latitude on the first world and is moved north or south and widened on another
    float zl = (lat - uLook.x) / uLook.y;
    float zm = smoothstep(-17.5 * D2R, -10.5 * D2R, zl) * (1.0 - smoothstep(0.0, 5.7 * D2R, zl));
    // (their widths go by the body's latitude: by the band's own, a band moved up to a pole draws the spot and the clouds as slivers standing toward it)
    float zw = cos(uPoleTrue > 0.5 ? lat : zl);
    float small = uPoleTrue > 0.5 ? min(1.0, SPOT_MOST / uLook.y) : 1.0;
    float cloud = 0.0;
    for (int i = 0; i < 5; i++) cloud = max(cloud, feat(lon - uZoneA, zl, zw, LENS[i], aa));
    float swirl = 0.0;
    for (int i = 0; i < 3; i++) swirl = max(swirl, ell(lon - uZoneB, zl, zw, SWIRL[i], aa));
    float wl = zl + 4.4 * D2R - 1.5 * D2R * sin((lon - uZoneB) * 4.0 + 0.6);
    swirl = max(swirl, 1.0 - smoothstep(0.55 * D2R - aa, 0.55 * D2R + aa, abs(wl)));
    col = mix(col, uZone, 0.9 * zm);
    col = mix(col, uZoneCloud, zm * cloud);
    col = mix(col, uZoneWave, zm * 0.8 * swirl);
    col = mix(col, uAccent, ell(ls, zl, zw, vec4(SPOT.xy, SPOT.zw * small), aa));

    vec3 n = normalize(vN);
    // limb shading: the surface turning away from the eye goes darker in two flat steps, so the curve reads
    if (uLimb > 0.5) {
      float rim = 1.0 - clamp(dot(n, normalize(uCam - vW)), 0.0, 1.0);
      float e = fwidth(rim) * 0.8 + 1e-3;
      col = mix(col, uInk, 0.16 * smoothstep(0.62 - e, 0.62 + e, rim) + 0.2 * smoothstep(0.86 - e, 0.86 + e, rim));
    }
    // the ring's shadow on the disc: where the ray toward the light crosses the ring plane inside a band
    float lr = dot(uL, uRingN);
    float t = -dot(n, uRingN) / (abs(lr) < 0.02 ? 0.02 : lr);
    float rr = length(n + t * uL);
    // (softened over what one pixel covers of the ring plane: with a fixed edge a thin band lying almost along the light breaks into a row of dots)
    float cv; float rd = bandDensity(rr, max(0.02, fwidth(rr) * uShadowSoft), cv);
    float ringSh = t > 0.0 ? rd * uShadow : 0.0;
    float d = dot(n, uL);
    vec3 c = toonLight(col, uMuted, uInk, d, max(ringSh, moonCast(n)));
    // a wide night side is kept a grey beside the text: some of its ink is taken back
    if (uLift > 0.0 && uTerm > 0.5) { float e = fwidth(d) * 0.9 + 0.07; c = mix(c, col, uLift * (1.0 - smoothstep(-e, e, d))); }
    // a broad, pale light (the morning): every tone sits nearer the surface's own colour
    c = mix(c, col, uSoft);
    // the edge line: one thin ink step at the very edge, over the light (so the day and the night read under it). Its width is measured in pixels from the
    // silhouette (q is 0 there and falls inward, carried on past it for the pixels the antialiasing asks about beyond the edge), full on the shade side,
    // fainter on the lit side, and gone over the last few pixels before the window's edge
    if (uEdge.x > 0.0) {
      float ce = dot(n, normalize(uCam - vW));
      float q = (1.0 - sqrt(max(1.0 - ce * ce, 0.0))) * sign(ce);
      float px = max(q, 0.0) / max(length(vec2(dFdx(q), dFdy(q))), 1e-5);
      float k = 1.0 - smoothstep(uEdge.y - 0.5, uEdge.y + 0.5, px);
      k *= mix(${EDGE_LIT.toFixed(2)}, 1.0, 1.0 - smoothstep(-0.15, 0.55, d));
      k *= smoothstep(0.0, uEdge.z, uEdge.w - gl_FragCoord.x);
      c = mix(c, uInk, min(${EDGE_INK.toFixed(2)} * uEdge.x * k, 1.0));
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

const RING_VS = /* glsl */ `
  varying vec2 vLocal; varying vec3 vUnit;
  void main() {
    vLocal = position.xy;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vUnit = (w.xyz - modelMatrix[3].xyz) / length(modelMatrix[0].xyz);    // planet-relative world position in disc radii
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const RING_FS = /* glsl */ `
  precision highp float;
  varying vec2 vLocal; varying vec3 vUnit;
  uniform vec3 uRing, uInk, uPaper;
  uniform float uOpacity, uGap, uFar, uTiltS, uShadow, uGlint, uGlintA;
  uniform vec2 uSpan;     // where this world's ring starts and ends, disc radii
  uniform vec4 uOver;     // the eye from the planet's centre, disc radii (xyz), and how solid the ring is where the disc is behind it (w; 0: as see-through as anywhere)
  uniform vec4 uUnder[2];  // each moon from the planet's centre, disc radii (xyz), and how far its lumps reach (w)
  uniform vec2 uUnderK;    // how much paper goes under the ring where that moon is behind it (0: none)
  uniform vec4 uWall;      // the ring's up (xyz), and how far its walls hang under it, disc radii (w; 0: no walls)
  uniform vec2 uSweep;     // the act's bright sweep along the near half: where it is (an angle, as uGlintA) and how strong (0: none)
  ${GLSL_COMMON}
  ${GLSL_RING}
  ${GLSL_CAST}
  // the paper laid under the ring here for a moon behind it: this pixel's line of sight passes within the moon's reach, and the moon is farther along it than
  // the ring. disc: 1 where the line of sight meets the planet, which hides a moon on its far side (the disc's own paper, below, is what shows there).
  float moonUnder(vec3 p, float disc) {
    vec3 ray = p - uOver.xyz;
    float here = length(ray);
    ray /= here;
    float most = 0.0;
    for (int i = 0; i < 2; i++) {
      vec4 m = uUnder[i];
      vec3 v = m.xyz - uOver.xyz;
      float along = dot(v, ray);
      float off = length(v - along * ray);
      float e = fwidth(off) + 1e-4;
      if (uUnderK[i] > 0.0) {
        float k = uUnderK[i] * (1.0 - smoothstep(m.w - e, m.w + e, off)) * smoothstep(-m.w, 0.0, along - here);
        most = max(most, k * (1.0 - (m.z < 0.0 ? disc : 0.0)));
      }
    }
    return most;
  }
  // the walls hang under the ring's plane and are drawn before it: 1 where the line of sight runs into one just past this point of the ring (the inner wall
  // stands where this world's ring starts), so no paper for a moon goes over it
  float wallUnder(vec3 p) {
    vec3 ray = normalize(p - uOver.xyz);
    float fall = -dot(ray, uWall.xyz);
    vec3 q = p + ray * (uWall.w / max(fall, 0.02));   // where that line is at the walls' lower edge
    float r0 = length(p - dot(p, uWall.xyz) * uWall.xyz), r1 = length(q - dot(q, uWall.xyz) * uWall.xyz);
    float e = fwidth(r0) * 0.7 + 1e-4;
    vec2 wall = vec2(uSpan.x, ${LIP_OUT.toFixed(2)});
    vec2 hit = smoothstep(min(r0, r1) - e, min(r0, r1) + e, wall) * (1.0 - smoothstep(max(r0, r1) - e, max(r0, r1) + e, wall));
    return uWall.w > 0.0 && fall > 0.0 ? max(hit.x, hit.y) : 0.0;
  }
  void main() {
    float r = length(vLocal);
    float aa = fwidth(r) * 0.7 + 1e-4;
    float cover;
    float dens = bandDensity(r, aa, cover);
    float inside = smoothstep(uSpan.x - aa, uSpan.x + aa, r) - smoothstep(uSpan.y - aa, uSpan.y + aa, r);
    float gap = max(inside - cover, 0.0);
    // the planet's shadow on the ring: behind the planet, inside the cylinder along the light
    float t = dot(vUnit, uL);
    float perp = length(vUnit - t * uL);
    float shadow = uShadow > 0.5 && t < 0.0 ? 1.0 - smoothstep(0.97, 1.03, perp) : 0.0;
    // the back half fades in tone, not in focus
    float near = clamp(vUnit.z / (max(r, 0.5) * max(uTiltS, 0.05)) * 0.5 + 0.5, 0.0, 1.0);
    float farK = mix(uFar, 1.0, near);
    vec3 col = mix(uRing, uInk, max(shadow, moonCast(vUnit)) * 0.55);
    float a = dens * uOpacity * farK;
    float g = gap * uGap * farK;
    // the glint: a bright dash riding the outer edge of the near half
    if (uGlint > 0.5) {
      float ang = atan(vLocal.y, vLocal.x);
      float da = mod(ang - uGlintA + PI, 2.0 * PI) - PI;
      float front = smoothstep(0.0, 0.5, -sin(ang));
      float gl = exp(-da * da / 0.0098) * smoothstep(1.46, 1.51, r) * (1.0 - smoothstep(1.555, 1.58, r)) * front * (1.0 - shadow);
      col = mix(col, uPaper, gl);
      a = max(a, gl * 0.95);
    }
    // the broad world's act: the glint widened into one slow bright sweep along the near half, just inside the outer edge, which keeps its line
    if (uSweep.y > 0.0) {
      float ang = atan(vLocal.y, vLocal.x);
      float da = mod(ang - uSweep.x + PI, 2.0 * PI) - PI;
      float wide = mix(0.07, 0.4, uSweep.y);
      float sw = uSweep.y * exp(-da * da / (2.0 * wide * wide)) * smoothstep(1.22, 1.4, r) * (1.0 - smoothstep(1.505, 1.545, r)) * smoothstep(0.0, 0.15, -sin(ang)) * (1.0 - shadow);
      col = mix(col, uPaper, sw * 0.9);
    }
    float tot = a + g;
    vec3 sum = col * a + uInk * g;
    // over the disc (the line of sight passes within a radius of the planet's centre; only the near half is drawn there) what shows through the ring is
    // paper, not the disc: there the ring is the greys it is against the page, and the accent band stops cleanly at its two edges
    // and so where a moon is behind the ring: it shows faintly through the bands, and whole through a gap that has no ink
    float miss = length(cross(uOver.xyz, normalize(vUnit - uOver.xyz)));
    float e = fwidth(miss) + 1e-4;   // (it ends a pixel or two outside the disc, where it changes nothing against the page, so the disc's own soft edge is under it too)
    float moon = moonUnder(vUnit, 1.0 - smoothstep(1.0, 1.0 + e, miss)) * (uGap > 0.0 ? inside : cover) * (1.0 - wallUnder(vUnit));
    float s = max(uOver.w * inside * (1.0 - smoothstep(1.0 + e, 1.0 + 3.0 * e, miss)), moon) * (1.0 - tot);
    sum += uPaper * s;
    tot += s;
    if (tot < 0.002) discard;
    gl_FragColor = vec4(sum / tot, tot);
  }
`;

const LIP_FS = /* glsl */ `
  precision highp float;
  varying vec3 vN; varying vec3 vW;
  uniform vec3 uCol, uMuted, uInk;
  ${GLSL_COMMON}
  void main() {
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
    gl_FragColor = vec4(toonLight(uCol, uMuted, uInk, dot(n, uL), 0.0), 1.0);
  }
`;

const MOON_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vW;
  void main() {
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const MOON_FS = /* glsl */ `
  precision highp float;
  varying vec3 vN; varying vec3 vW;
  uniform vec3 uMoon, uMuted, uInk, uPC;
  uniform float uPR;       // planet radius, px (for its shadow)
  uniform float uAlpha;    // 1 whole; below that it is forming (or fading) and drawn blended
  uniform float uNightBack;   // how much of the night side's ink is taken back (0: none, it is as dark as the planet's night)
  ${GLSL_COMMON}
  void main() {
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;   // a shard's inner faces show as it tumbles
    vec3 rel = vW - uPC;
    float t = dot(rel, uL);
    float perp = length(rel - t * uL);
    float inShadow = (t < 0.0 && perp < uPR) ? 1.0 : 0.0;
    float d = dot(n, uL);
    if (uTerm > 0.5) {
      float dn = inShadow > 0.5 ? -0.5 : d;
      vec3 c = toonLight(uMoon, uMuted, uInk, dn, 0.0);
      // The night side is a grey of the moon's own, not near black (beside the planet the ship is the one black shape): some of its ink is taken back, all but
      // on the faces turned furthest from the eye, which keep it, one darker step round the outline.
      if (uNightBack > 0.0) {
        float e = fwidth(dn) * 0.9 + 0.07;
        float rim = 1.0 - clamp(dot(n, normalize(cameraPosition - vW)), 0.0, 1.0), er = fwidth(rim) * 0.8 + 1e-3;
        c += (uMoon - uInk) * uNightBack * (1.0 - smoothstep(-e, e, dn)) * (1.0 - smoothstep(${MOON_NIGHT.rim.toFixed(2)} - er, ${MOON_NIGHT.rim.toFixed(2)} + er, rim));
      }
      gl_FragColor = vec4(c, uAlpha);
      return;
    }
    float x = d * 0.5 + 0.56 - 0.5 * inShadow;
    float lit = quant(x, uSteps);
    vec3 shade = mix(uMoon, uMuted, 0.6);
    gl_FragColor = vec4(mix(shade, uMoon * 1.08, lit), uAlpha);
  }
`;
/** The flash of a moon breaking: a soft accent disc in the moon's plane, brightest in the middle. */
const FLASH_VS = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }
`;
const FLASH_FS = /* glsl */ `
  precision highp float;
  varying vec2 vUv; uniform vec3 uCol; uniform float uOpacity;
  void main() {
    float d = length(vUv * 2.0 - 1.0);
    float a = uOpacity * pow(1.0 - smoothstep(0.0, 1.0, d), 1.5);
    if (a < 0.003) discard;
    gl_FragColor = vec4(uCol, a);
  }
`;
/** Dust: round grains, a fixed size on the screen scaled with depth (the camera's distance over theirs). */
const DUST_VS = /* glsl */ `
  attribute float aA; varying float vA; uniform float uSize, uDpr, uCamD;
  void main() {
    vA = aA;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize * uDpr * uCamD / max(-mv.z, 1.0);
  }
`;
const DUST_FS = /* glsl */ `
  precision highp float;
  varying float vA; uniform vec3 uCol;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = vA * (1.0 - smoothstep(0.3, 0.5, d));
    if (a < 0.003) discard;
    gl_FragColor = vec4(uCol, a);
  }
`;

const FLAT_FS = /* glsl */ `
  precision highp float;
  uniform vec3 uCol; uniform float uOpacity;
  void main() { gl_FragColor = vec4(uCol, uOpacity); }
`;
const FLAT_VS = /* glsl */ `
  void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }
`;

/** A low-poly rock: an icosahedron pushed about by a few low waves, flat shaded. `seed` picks the shape. */
function rockGeometry(seed: number) {
  const g = new IcosahedronGeometry(1, 1);
  let a = seed * 9301 + 49297;
  const rnd = () => { a = (a * 9301 + 49297) % 233280; return a / 233280; };
  const waves = Array.from({ length: 4 }, () => ({
    d: new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(), f: 1.4 + rnd() * 2.2, p: rnd() * 6.28, k: 0.07 + rnd() * 0.08,
  }));
  const pos = g.getAttribute('position') as BufferAttribute;
  const v = new Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let s = 1;
    for (const w of waves) s += w.k * Math.sin(v.dot(w.d) * w.f * 2 + w.p);
    v.multiplyScalar(s);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  // the vertices were duplicated per face (non-indexed), so the per-vertex normals are flat per face
  g.computeVertexNormals();
  return g;
}

/**
 * The moon as it breaks (moonBlast): the rock's 80 faces grouped into `n` irregular clusters by nearest seeded direction. Each cluster is a solid-looking
 * shard (every face a shallow pyramid down to a point inside the cluster) re-centred on its own middle, so it tumbles about itself. `cents` is where each cluster sat
 * on the unit moon (the shard starts there). Built once per (rock, n).
 */
const shardPlans = new Map<string, { geos: BufferGeometry[]; cents: Float32Array }>();
export function shardPlan(seed: number, n: number) {
  const key = `${seed}:${n}`;
  const hit = shardPlans.get(key);
  if (hit) return hit;
  const g = rockGeometry(seed);
  const pos = g.getAttribute('position') as BufferAttribute;
  const nf = Math.floor(pos.count / 3);
  let a = seed * 7919 + 104729;
  const rnd = () => { a = (a * 9301 + 49297) % 233280; return a / 233280; };
  // seeds: a Fibonacci spread, each knocked about, with its own reach so the pieces differ in size
  const dirs: Vector3[] = [], reach: number[] = [];
  for (let k = 0; k < n; k++) {
    const y = 1 - (2 * (k + 0.5)) / n, rr = Math.sqrt(1 - y * y), ph = k * 2.399963 + rnd() * 0.6;
    dirs.push(new Vector3(Math.cos(ph) * rr + (rnd() - 0.5) * 0.35, y + (rnd() - 0.5) * 0.35, Math.sin(ph) * rr + (rnd() - 0.5) * 0.35).normalize());
    reach.push(0.85 + rnd() * 0.3);
  }
  const faces: number[][] = Array.from({ length: n }, () => []);
  const fc: Vector3[] = [];
  for (let f = 0; f < nf; f++) {
    const c = new Vector3();
    for (let v = 0; v < 3; v++) c.add(new Vector3().fromBufferAttribute(pos, f * 3 + v));
    c.multiplyScalar(1 / 3);
    fc.push(c);
    const d = c.clone().normalize();
    let best = 0, bs = -9;
    for (let k = 0; k < n; k++) { const sc = d.dot(dirs[k]!) * reach[k]!; if (sc > bs) { bs = sc; best = k; } }
    faces[best]!.push(f);
  }
  // a cluster that won no face takes the face its direction points at best, from the biggest cluster
  for (let k = 0; k < n; k++) {
    if (faces[k]!.length) continue;
    let big = 0;
    for (let j = 1; j < n; j++) if (faces[j]!.length > faces[big]!.length) big = j;
    if (faces[big]!.length < 2) break;
    let bi = 0, bs = -9;
    faces[big]!.forEach((f, i) => { const sc = fc[f]!.clone().normalize().dot(dirs[k]!); if (sc > bs) { bs = sc; bi = i; } });
    faces[k]!.push(faces[big]!.splice(bi, 1)[0]!);
  }
  const cents = new Float32Array(n * 3), geos: BufferGeometry[] = [];
  const v = [new Vector3(), new Vector3(), new Vector3()], apex = new Vector3(), c = new Vector3();
  for (let k = 0; k < n; k++) {
    c.set(0, 0, 0);
    for (const f of faces[k]!) c.add(fc[f]!);
    if (faces[k]!.length) c.multiplyScalar(1 / faces[k]!.length); else c.copy(dirs[k]!);
    cents.set([c.x, c.y, c.z], k * 3);
    apex.copy(c).multiplyScalar(-0.62);   // local: a point 0.38 of the way from the moon's middle to the cluster
    const out: number[] = [];
    const tri = (p: Vector3, q: Vector3, r: Vector3) => out.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
    for (const f of faces[k]!) {
      for (let j = 0; j < 3; j++) v[j]!.fromBufferAttribute(pos, f * 3 + j).sub(c);
      tri(v[0]!, v[1]!, v[2]!);
      tri(v[1]!, v[0]!, apex); tri(v[2]!, v[1]!, apex); tri(v[0]!, v[2]!, apex);
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(out, 3));
    geo.computeVertexNormals();
    geos.push(geo);
  }
  g.dispose();
  // Three of them, spread round the moon, are whole stones of three sizes (assets/wreckage) in place of a cluster of its faces: what is left of a moon reads as stone. No more pieces than before.
  moonPieces.forEach((name, i) => { const k = Math.floor((i * n) / moonPieces.length); if (i < n) { geos[k]!.dispose(); geos[k] = solid(fragments[name].positions); } });
  const plan = { geos, cents };
  shardPlans.set(key, plan);
  return plan;
}

// ---- the rocket's drawing (RocketArt), in model units: x across, y up, the pivot (12, 14.6) of the 24 x 40 box at the origin ----
/** The hull's half outline, nose to the start of the straight run, as (radius, model y): the rounded nose of rocketParts3d (the drawing's ogive, blunted). */
const HULL_PROFILE: Vector2[] = noseProfile();
const HULL_BOTTOM = PIVOT_Y - 26;
/** The halo: the hull's flat silhouette and both fins, grown by 1 unit all round (the drawing's 2-unit paper stroke): the shape drawn at 12 offsets round a circle. */
function haloGeometry() {
  const shapes: Shape[] = [];
  const hull = new Shape();
  hull.moveTo(0, PIVOT_Y - 1);
  for (const p of HULL_PROFILE) hull.lineTo(p.x, p.y);
  hull.lineTo(6, HULL_BOTTOM); hull.lineTo(-6, HULL_BOTTOM);
  for (const p of HULL_PROFILE.slice().reverse()) hull.lineTo(-p.x, p.y);
  hull.closePath();
  shapes.push(hull);
  for (const sg of [1, -1]) {
    const f = new Shape();
    f.moveTo(6 * sg, PIVOT_Y - 18); f.lineTo(11 * sg, PIVOT_Y - 27.5); f.lineTo(6 * sg, PIVOT_Y - 25.5); f.closePath();
    shapes.push(f);
  }
  const base = new ShapeGeometry(shapes).toNonIndexed().getAttribute('position').array as Float32Array;
  const offs: [number, number][] = [[0, 0]];
  for (let k = 0; k < 12; k++) offs.push([Math.cos((k / 12) * 2 * Math.PI), Math.sin((k / 12) * 2 * Math.PI)]);
  const out = new Float32Array(base.length * offs.length);
  offs.forEach(([ox, oy], j) => { for (let i = 0; i < base.length; i += 3) { out[j * base.length + i] = base[i]! + ox; out[j * base.length + i + 1] = base[i + 1]! + oy; out[j * base.length + i + 2] = 0; } });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(out, 3));
  return g;
}
/** Reduced motion (or the debug override, as ScrollTarget's __moonReduced): a soft static flame, no noise, no wobble, no puffs. */
let reduceMq: MediaQueryList | null = null;
const flameReduced = () => { reduceMq ??= matchMedia('(prefers-reduced-motion: reduce)'); return !!(window as unknown as { __flameReduced?: boolean }).__flameReduced || reduceMq.matches; };

const smooth = (k: number) => { const t = Math.min(1, Math.max(0, k)); return t * t * (3 - 2 * t); };

export function createSpace3D(host: HTMLElement, onLost: () => void): Space3D | null {
  if (!webglAvailable()) return null;   // no WebGL: the SVG planet stays, without three.js logging an error for it
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power', premultipliedAlpha: true });
  } catch {
    return null;
  }
  const gl = renderer.getContext();
  if (!gl || gl.isContextLost()) { renderer.dispose(); return null; }
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'scroll-target__gl';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);
  /** Which warm-up is the current one: a newer one, a lost context and `dispose` each end the one before. */
  let warmRun = 0;
  const lost = (e: Event) => { e.preventDefault(); warmRun++; onLost(); };
  canvas.addEventListener('webglcontextlost', lost);

  const scene = new Scene();
  const camera = new PerspectiveCamera(20, 1, 100, 6000);

  const pal: Palette = { ...FALLBACK };
  const v3 = (c: [number, number, number]) => new Vector3(c[0], c[1], c[2]);
  // The world drawn now (a PlanetFrame's `world`; `setWorld` below): the uniforms start as the first world, the planet as first drawn.
  let world: World = WORLDS[0]!;
  const rows = (of: World['ring'], n: number) => Array.from({ length: n }, (_, i) => new Vector3(...(of[i] ?? [0, 0, 0])));
  const U = {
    uL: { value: new Vector3(-1, 0.3, 0.5).normalize() },
    uSteps: { value: 3 },
    uTerm: { value: 0 },
    uBands: { value: rows(world.ring, BAND_N) },
    uContrast: { value: 1 },
  };

  // The planet, its ring and its moons take their light from here: the same table, with a direction of its own that follows the reader down the page
  // (the day). The ship, the satellites and the saucer keep U's, so they look the same wherever the page is.
  const PU = { ...U, uL: { value: U.uL.value.clone() }, uDayEdge: { value: 0 } };
  // (the moons' and their shards' own: how much of their night side's ink is taken back)
  const nightBack = { value: 0 };
  const CU = { uMoonCast: { value: [new Vector4(), new Vector4()] }, uCastK: { value: 0 } };

  const sphereMat = new ShaderMaterial({
    vertexShader: SPHERE_VS, fragmentShader: SPHERE_FS,
    uniforms: {
      ...PU, ...CU,
      uLit: { value: v3(pal.lit) }, uMuted: { value: v3(pal.muted) }, uInk: { value: v3(pal.ink) }, uAccent: { value: v3(pal.accent) },
      uZone: { value: v3(pal.zone) }, uZoneCloud: { value: v3(pal.zoneCloud) }, uZoneWave: { value: v3(pal.zoneWave) },
      uSpin: { value: 0 }, uZoneA: { value: 0 }, uZoneB: { value: 0 }, uRingN: { value: new Vector3(0, 1, 0) }, uCam: { value: new Vector3(0, 0, 1300) },
      uShadow: { value: 1 }, uShadowSoft: { value: 0 }, uLimb: { value: 0 }, uPale: { value: 0 }, uSoft: { value: 0 }, uLift: { value: 0 }, uPoleTrue: { value: 0 },
      uEdge: { value: new Vector4(0, EDGE_W_MIN, EDGE_FADE, 1) },
      uBelts: { value: rows(world.belts, BELT_N) }, uLook: { value: new Vector3((world.zoneLat * Math.PI) / 180, world.zoneWide, world.beltInk) },
    },
  });
  // The ring writes depth where it is drawn, so the rocket's flame (drawn after it) can sit behind it; the opaque rocket and the sphere are drawn first and win or lose by depth.
  const ringMat = new ShaderMaterial({
    vertexShader: RING_VS, fragmentShader: RING_FS, transparent: true, depthWrite: true, side: DoubleSide,
    uniforms: {
      ...PU, ...CU,
      uRing: { value: v3(pal.ring) }, uInk: { value: v3(pal.ink) }, uPaper: { value: v3(pal.paper) },
      uOpacity: { value: 0.92 }, uGap: { value: RING_GAP_INK }, uFar: { value: 0.58 }, uTiltS: { value: 0.25 },
      uShadow: { value: 1 }, uGlint: { value: 0 }, uGlintA: { value: 0 }, uSweep: { value: new Vector2() },
      uOver: { value: new Vector4(0, 0, 8, 0) }, uSpan: { value: new Vector2(RING_IN, RING_OUT) },
      uUnder: { value: [new Vector4(), new Vector4()] }, uUnderK: { value: new Vector2() }, uWall: { value: new Vector4() },
    },
  });
  const lipMat = new ShaderMaterial({
    vertexShader: MOON_VS, fragmentShader: LIP_FS, side: DoubleSide,
    uniforms: { ...PU, uCol: { value: v3(pal.ring) }, uMuted: { value: v3(pal.muted) }, uInk: { value: v3(pal.ink) } },
  });
  const moonMats = [0, 1].map(() => new ShaderMaterial({
    vertexShader: MOON_VS, fragmentShader: MOON_FS,
    uniforms: { ...PU, uMoon: { value: v3(pal.moon) }, uMuted: { value: v3(pal.muted) }, uInk: { value: v3(pal.ink) }, uPC: { value: new Vector3() }, uPR: { value: 32 }, uAlpha: { value: 1 }, uNightBack: nightBack },
  }));

  const planet = new Group();
  const roll = new Group();                  // the planet's axis rolled with the screen (the ring with it), as far as its world says (`setWorld`)
  roll.rotation.z = (world.roll * Math.PI) / 180;
  const body = new Mesh(new SphereGeometry(1, 72, 48), sphereMat);
  const ringPivot = new Group();             // the ring's plane: tilts toward the viewer (and precesses with the axis when the tilt switch is on)
  const ring = new Mesh(new RingGeometry(RING_IN, RING_OUT, 200, 1), ringMat);
  ring.rotation.x = -Math.PI / 2;            // XY plane -> the equatorial plane, top face up
  ring.renderOrder = 2;
  const lipGeo = (r: number) => new CylinderGeometry(r, r, LIP_H, 160, 1, true);
  const lipOut = new Mesh(lipGeo(LIP_OUT), lipMat), lipIn = new Mesh(lipGeo(LIP_IN), lipMat);
  lipOut.position.y = lipIn.position.y = -LIP_H / 2;
  ringPivot.add(ring, lipOut, lipIn);
  roll.add(body, ringPivot);
  planet.add(roll);
  scene.add(planet);

  // Another world (core/tune WORLDS): the same meshes and the same programs, other numbers. Its ring's bands (the planet's shadow table with them), where its
  // ring starts (the inner wall moves out with it; no bands: no ring and no walls), its belts, its pink band's place, its greys, the ink in its ring's gaps,
  // and how the whole of it is turned on screen (body, ring and the ring's shadow together; the light stays where it is). Asked for by a frame's `world`, so
  // it happens while the planet is out of sight; the first world puts back exactly what the uniforms started as.
  const tint = () => {
    const toward = (u: Vector3, c: [number, number, number], k: number) => { const to = k < 0 ? pal.paper : pal.muted, a = Math.min(1, Math.abs(k)); u.set(c[0] + (to[0] - c[0]) * a, c[1] + (to[1] - c[1]) * a, c[2] + (to[2] - c[2]) * a); };
    toward(sphereMat.uniforms.uLit!.value, pal.lit, world.tone);
    toward(ringMat.uniforms.uRing!.value, pal.ring, world.ringTone); toward(lipMat.uniforms.uCol!.value, pal.ring, world.ringTone);
  };
  const setWorld = (w: World) => {
    world = w;
    const fill = (to: Vector3[], of: World['ring']) => to.forEach((v, i) => { const r = of[i]; if (r) v.set(r[0], r[1], r[2]); else v.set(0, 0, 0); });
    fill(U.uBands.value, w.ring); fill(sphereMat.uniforms.uBelts!.value, w.belts);
    (sphereMat.uniforms.uLook!.value as Vector3).set((w.zoneLat * Math.PI) / 180, w.zoneWide, w.beltInk);
    const from = w.ring.length ? w.ring[0]![0] : RING_IN;
    (ringMat.uniforms.uSpan!.value as Vector2).set(from, RING_OUT);
    lipIn.scale.set(from / LIP_IN, 1, from / LIP_IN);
    ring.visible = w.ring.length > 0;
    roll.rotation.z = (w.roll * Math.PI) / 180;
    ringMat.uniforms.uGap!.value = w.gapInk ?? RING_GAP_INK;
    tint();
  };

  const MOON_SEEDS = [3, 11];
  const moons = MOON_SEEDS.map((seed, i) => {
    const m = new Mesh(rockGeometry(seed), moonMats[i]);
    m.visible = false;
    scene.add(m);
    return m;
  });

  // ---- a clicked moon (moonBlast): the flash, the shards, the dust; and the moons' own scale and opacity while one re-forms ----
  const flashMat = new ShaderMaterial({ vertexShader: FLASH_VS, fragmentShader: FLASH_FS, transparent: true, depthWrite: false, uniforms: { uCol: { value: v3(pal.accent) }, uOpacity: { value: 0 } } });
  const flashes = [0, 1].map(() => { const m = new Mesh(new PlaneGeometry(2, 2), flashMat.clone()); m.visible = false; m.renderOrder = 4; scene.add(m); return m; });
  const dustMat = new ShaderMaterial({ vertexShader: DUST_VS, fragmentShader: DUST_FS, transparent: true, depthWrite: false, uniforms: { uCol: { value: v3(pal.muted) }, uSize: { value: 2.2 }, uDpr: { value: 1 }, uCamD: { value: 620 } } });
  const dustGeo = new BufferGeometry();
  const dustPos = new Float32Array(MOON_SEEDS.length * BLAST.maxDust * 3), dustA = new Float32Array(MOON_SEEDS.length * BLAST.maxDust);
  dustGeo.setAttribute('position', new BufferAttribute(dustPos, 3));
  dustGeo.setAttribute('aA', new BufferAttribute(dustA, 1));
  const dust = new Points(dustGeo, dustMat);
  dust.frustumCulled = false; dust.visible = false; dust.renderOrder = 3;
  scene.add(dust);
  // shards: one mesh and one material per (moon, cluster), made when first needed. The materials share the moon's own colour and light uniforms, so the palette reaches them.
  const shardPool: ({ mesh: Mesh; mat: ShaderMaterial } | undefined)[][] = MOON_SEEDS.map(() => []);
  const shardOf = (mo: number, k: number) => {
    let it = shardPool[mo]![k];
    if (!it) {
      const mm = moonMats[mo]!.uniforms;
      const mat = new ShaderMaterial({
        vertexShader: MOON_VS, fragmentShader: MOON_FS, side: DoubleSide, transparent: true, depthWrite: false,
        uniforms: { ...PU, uMoon: mm.uMoon!, uMuted: mm.uMuted!, uInk: mm.uInk!, uPC: mm.uPC!, uPR: mm.uPR!, uAlpha: { value: 1 }, uNightBack: nightBack },
      });
      const mesh = new Mesh(undefined, mat);
      mesh.frustumCulled = false; mesh.visible = false; mesh.rotation.order = 'XYZ';
      scene.add(mesh);
      it = shardPool[mo]![k] = { mesh, mat };
    }
    return it;
  };
  const hideFx = () => {
    // (by index: this runs every frame the planet is whole, and nothing is made in a frame)
    for (let r = 0; r < shardPool.length; r++) { const row = shardPool[r]!; for (let k = 0; k < row.length; k++) { const it = row[k]; if (it) it.mesh.visible = false; } }
    for (let k = 0; k < flashes.length; k++) flashes[k]!.visible = false;
    dust.visible = false;
  };
  const applyFx = (pf: PlanetFrame) => {
    const fx = pf.fx;
    for (let i = 0; i < moons.length; i++) {
      const m = moons[i]!;
      const sc = fx ? fx.moonS[i] : 1, al = fx ? fx.moonA[i] : 1;
      if (m.visible && (sc! <= 0.001 || al! <= 0.001)) m.visible = false;
      else if (m.visible) { m.scale.multiplyScalar(sc!); moonMats[i]!.uniforms.uAlpha!.value = al; moonMats[i]!.transparent = al! < 0.999; moonMats[i]!.depthWrite = al! >= 0.999; }
    }
    if (!fx || !pf.moonsOn) { hideFx(); return; }
    for (let i = 0; i < flashes.length; i++) {
      const f = flashes[i]!, o = i * 5, a = fx.flash[o + 4]!;
      f.visible = a > 0.003;
      if (f.visible) { f.position.set(fx.flash[o]!, fx.flash[o + 1]!, pf.zp + fx.flash[o + 2]!); f.scale.setScalar(fx.flash[o + 3]!); (f.material as ShaderMaterial).uniforms.uOpacity!.value = a; }
    }
    for (const row of shardPool) for (const it of row) if (it) it.mesh.visible = false;
    for (let j = 0; j < fx.shardN; j++) {
      const o = j * SHARD_STRIDE, mo = fx.shards[o]! | 0, k = fx.shards[o + 1]! | 0, a = fx.shards[o + 10]!;
      if (a <= 0.003) continue;
      const it = shardOf(mo, k);
      const plan = shardPlan(MOON_SEEDS[mo]!, fx.counts[mo]!);
      if (!plan.geos[k]) continue;
      it.mesh.geometry = plan.geos[k];
      it.mesh.position.set(fx.shards[o + 2]!, fx.shards[o + 3]!, pf.zp + fx.shards[o + 4]!);
      it.mesh.quaternion.set(fx.shards[o + 5]!, fx.shards[o + 6]!, fx.shards[o + 7]!, fx.shards[o + 8]!);
      it.mesh.scale.setScalar(fx.shards[o + 9]!);
      it.mat.uniforms.uAlpha!.value = a;
      it.mesh.visible = true;
    }
    const nd = fx.dustN;
    dust.visible = nd > 0;
    if (nd > 0) {
      for (let j = 0; j < nd; j++) {
        const o = j * DUST_STRIDE;
        dustPos[j * 3] = fx.dust[o]!; dustPos[j * 3 + 1] = fx.dust[o + 1]!; dustPos[j * 3 + 2] = pf.zp + fx.dust[o + 2]!; dustA[j] = fx.dust[o + 3]!;
      }
      (dustGeo.getAttribute('position') as BufferAttribute).needsUpdate = true;
      (dustGeo.getAttribute('aA') as BufferAttribute).needsUpdate = true;
      dustGeo.setDrawRange(0, nd);
      dustMat.uniforms.uDpr!.value = renderer.getPixelRatio();
      dustMat.uniforms.uCamD!.value = pf.camD;
    }
  };

  // ---- the rocket ----
  const RU = {
    uShade: { value: 0 }, uFade: { value: 0 }, uInk: { value: v3(pal.ink) }, uPaper: { value: v3(pal.paper) }, uMuted: { value: v3(pal.muted) }, uBandC: { value: v3(pal.band) },
  };
  // The small marks a hull shader may draw (assets/small-details, smallSurface): xy is the planet's reflection on the steel (its model y, its strength), zw another
  // mark's. It rides in the table every hull material is made from; whoever comes first makes it.
  const uSmall = ((RU as Record<string, { value: unknown }>).uSmall ??= { value: new Vector4() }) as { value: Vector4 };
  const flatMat = (c: [number, number, number], order: number) => {
    const m = new ShaderMaterial({ vertexShader: FLAT_VS, fragmentShader: FLAT_FS, side: DoubleSide, transparent: order > 0, depthWrite: order === 0, uniforms: { uCol: { value: v3(c) }, uOpacity: { value: 1 } } });
    return m;
  };
  const haloMat = flatMat(pal.paper, 0);
  const saucer = createSaucer3D(flatMat, pal, U.uL);
  let saucerF: SaucerFrame | null = null;
  scene.add(saucer.group);
  const sats = createSats3D(flatMat, pal, U.uL);
  let satsS: Swarm | null = null;
  scene.add(sats.group);
  const flame3 = createFlame3D(pal);
  const rocket = new Group();
  rocket.visible = false;
  const spin = new Group();
  const parts = createRocketParts({ common: GLSL_COMMON, U, RU, pal, pivotY: PIVOT_Y });
  spin.add(parts.spinParts);
  const halo = new Mesh(haloGeometry(), haloMat);
  halo.position.z = -11.6;
  rocket.add(halo, flame3.group, spin, parts.attached);
  scene.add(parts.free);
  const booster = createBooster3D({ parts, haloMat, flat: flatMat, pal });
  // The flier gets a scene and camera of its own: the same depth range (so it still sorts against the ring and the moons in the planet's depth buffer), but its optical
  // axis runs through the flier. One shared wide camera, centred on the planet, drew a flier a screen away from the planet (the pad, the takeoff) with the oblique stretch
  // of a wide lens (its height 1.5x its pad height); on its own axis it is drawn undistorted wherever it is.
  const sceneR = new Scene();
  const cameraR = new PerspectiveCamera(20, 1, 100, 6000);
  sceneR.add(rocket, flame3.puffs);

  // ---- state ----
  let cw = 0, ch = 0, left = 0, dpr = 0, curCX = 0, curCY = 0, curCamD = 620;
  let planetF: PlanetFrame | null = null, rocketF: RocketFrame | null = null, boosterF: BoosterFrame | null = null;
  let bankS = 0, lastRT = -1, lastPlanet = new Vector3();
  const frameMs: number[] = [];
  const dbg: { frameMs: number[]; renderer: WebGLRenderer; planet?: PlanetFrame | null; rocket?: RocketFrame | null; pin?: Partial<RocketFrame> & { dx?: number; dy?: number; z?: number; bank?: number; pitch?: number }; bank?: number; rz?: number; lean?: number; parts?: RocketParts['debug'] } = { frameMs, renderer };
  dbg.parts = parts.debug;
  // For captures and checks, in a development build only. (What the star field needs of this drawing it is handed through core/frames `handed`, below.)
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __planet3d?: unknown }).__planet3d = dbg;
  (dbg as { draw?: () => void }).draw = () => { stale = true; paint(); };
  const tmpW = new Vector3(), tmpP = new Vector3(), tmpE = new Vector3(), tmpN = new Vector3(), tmpA = new Vector3(), Z = new Vector3(0, 0, 1);
  const qb = new Quaternion(), qh = new Quaternion(), ql = new Quaternion();

  // What else is going on round the planet (the saucer, satellites and their pieces, something out of the hatch, a broken moon): the rare quiet events
  // (here and in the star field) wait for none of it. Asked only when one of them might start, not every frame.
  const says: PlanetSays = { rocket: null, busy: () => !!saucerF || (!!satsS && swarmBusy(satsS)) || parts.deployed() || !!planetF?.fx || !!planetF?.acting };
  (dbg as { busy?: () => boolean }).busy = says.busy;
  handed.planet = says;

  // ---- the planet's reflection on the ship's steel (assets/small-details, planetEcho) ----
  // On a close pass in front of the planet, with the steel side toward the eye, a pale bowed limb crosses the steel once (a sweep of under a second), at most
  // once a pass and with a long rest after. Never under a motion trace or with motion reduced. This only publishes where the limb is (uSmall.xy): the hull's
  // shader draws it.
  const ECHO_MS = planetEcho.track[planetEcho.track.length - 1]![0];
  let echoT0 = -1, echoNext = 0, echoSpent = false, echoSeen = 0, echoForce = false;
  const stepEcho = (rf: RocketFrame, pf: PlanetFrame | null, rz: number, camD: number, rollDeg: number) => {
    const t = rf.t * 1000, k = pf?.echo ?? 0;
    if (t < echoSeen) { echoT0 = -1; echoNext = 0; }   // another flight: its clock starts over
    echoSeen = t;
    const near = !!pf && rz > pf.zp && Math.hypot(rf.x - pf.cx, rf.y - pf.cy) <= planetEcho.maxR * pf.Rw * (camD / (camD - pf.zp));
    if (!near) echoSpent = false;
    const turned = Math.abs(((rollDeg % 360) + 540) % 360 - 180) >= planetEcho.minRollDeg;
    if (echoT0 < 0 && k > 0 && (echoForce || (near && !echoSpent && t >= echoNext && !!rf.bare && turned && (rf.fl3?.th ?? 1) < 0.05 && !parts.deployed() && extrasOn() && !flameReduced()))) { echoT0 = t; echoSpent = true; echoForce = false; }
    if (echoT0 >= 0 && t - echoT0 >= ECHO_MS) { echoT0 = -1; echoNext = t + planetEcho.cooldownMs; }
    if (echoT0 < 0 || k <= 0) { uSmall.value.y = 0; return; }
    uSmall.value.x = detailAt(planetEcho.track, t - echoT0, 1, true);
    uSmall.value.y = k * detailAt(planetEcho.track, t - echoT0, 2);
  };
  // Dev: where the reflection is and how strong, and start it now, whatever the ship is doing.
  if (process.env.NODE_ENV !== 'production') {
    (dbg as { echo?: () => { y: number; k: number; next: number } }).echo = () => ({ y: uSmall.value.x, k: uSmall.value.y, next: echoNext });
    (dbg as { echoNow?: () => void }).echoNow = () => { echoForce = true; };
  }

  const BASE_R: RocketFrame = { x: 0, y: 0, u: 1, a: 0, roll: 0, vx: 0, vy: 0, shade: 0, fx: 1, fy: 0.001, fo: 0, bankOn: false, depthOn: false, zf: 0, zN: 0, zr: 0, fade: 0, t: 0 };

  // ---- the scene is worked out and rendered once per frame ----
  // The planet's loop and the rocket's loop each hand in their frame and `mark` the picture as out of date; `draw` works it out and it is rendered once, after
  // both. A ResizeObserver told to look again reports after the frame's rAF callbacks and before the paint, so the canvas never lags
  // the page's own layers, whichever loop ran last (or ran alone).
  let stale = false, dirty = false, drawn: RocketFrame | null = null;
  const paint = () => {
    // Not before every program has linked (see `hold`): what is owed is painted by the warm-up, the moment they have.
    if (hold()) { if (!warming) warm(); return; }
    const t0 = performance.now();
    if (stale) draw();
    if (!dirty) return;
    dirty = false;
    renderer.autoClear = false;
    renderer.clear();
    renderer.render(scene, camera);
    booster.paint(renderer, { left, cw, ch, camD: curCamD });
    if (drawn) renderer.render(drawn.oneCam ? scene : sceneR, drawn.oneCam ? camera : cameraR);
    frameMs.push(performance.now() - t0);
    if (frameMs.length > 1200) frameMs.splice(0, 600);
  };
  const flush = new ResizeObserver(paint);
  const mark = () => { stale = true; flush.unobserve(canvas); flush.observe(canvas); };

  const draw = () => {
    stale = false;
    const pf = planetF;
    let rf = rocketF;
    const pin = dbg.pin;
    if (pin) {
      rf = { ...BASE_R, ...(rocketF ?? {}), ...pin } as RocketFrame;
      if (pin.dx !== undefined && pf) rf.x = pf.cx + pin.dx;
      if (pin.dy !== undefined && pf) rf.y = pf.cy + pin.dy;
    }
    const show = !!pf || !!rf || (!!boosterF && !boosterF.stacked);
    if (!show) scrollTarget.stow.busy = false;
    canvas.style.visibility = show ? 'visible' : 'hidden';
    if (!show || cw === 0) { dirty = false; return; }
    // The camera: the view window is shifted so the optical axis passes through the planet (or, with no planet, the rocket).
    const camD = pf?.camD ?? curCamD;
    if (pf) { curCX = pf.cx - left; curCY = pf.cy; curCamD = pf.camD; }
    // With no planet the axis stays where it was unless the rocket shares this camera: a detached probe is a body of this scene and must not ride along with the rocket.
    else if (rf && (rf.oneCam || !parts.free.visible)) { curCX = rf.x - left; curCY = rf.y; }
    const F = Math.max(curCX, cw - curCX, curCY, ch - curCY) + 2;
    camera.position.set(0, 0, camD);
    camera.fov = (2 * Math.atan(F / camD) * 180) / Math.PI;
    camera.aspect = 1;
    camera.setViewOffset(2 * F, 2 * F, F - curCX, F - curCY, cw, ch);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    if (pf) {
      if ((pf.world ?? WORLDS[0]) !== world) setWorld(pf.world ?? WORLDS[0]!);
      const az = (pf.light * Math.PI) / 180;
      U.uL.value.set(-Math.cos(az), 0.3, Math.sin(az)).normalize();
      const dz = ((pf.dayLight ?? pf.light) * Math.PI) / 180;
      PU.uL.value.set(-Math.cos(dz), 0.3, Math.sin(dz)).normalize();
      U.uSteps.value = Math.max(2, Math.round(pf.steps));
      U.uTerm.value = pf.termOn ? 1 : 0;
      PU.uDayEdge.value = Math.min(1, Math.max(0, pf.dayEdge ?? 0));
      const mu = moonMats[0]!.uniforms;
      nightBack.value = pf.moonNight ? MOON_NIGHT.ink - moonNightInk(pf.moonNight, grey(mu.uMoon!.value), grey(sphereMat.uniforms.uLit!.value), grey(mu.uInk!.value), pf.lift ?? 0) : 0;
      U.uContrast.value = pf.ringContrast * (1 - 0.8 * (pf.pale ?? 0));   // in the pale morning the ring's bands are nearer one grey; they are clear by the first third
      planet.visible = true;
      planet.position.set(0, 0, pf.zp);
      planet.scale.setScalar(pf.Rw);
      // the axis: tilted toward the viewer by the ring's opening and wobbling on a cone (precession); with the switch off the sphere's axis stays in the screen plane
      const tau = (pf.ringTilt * Math.PI) / 180, w = (2 * Math.PI * (pf.t - (pf.wobbleLag ?? 0))) / PREC_T, pr = (PREC_DEG * Math.PI) / 180;
      const ex = pf.tiltOn ? pr * Math.sin(w) : 0, ez = pf.tiltOn ? pr * Math.cos(w) : 0;
      // (a tip takes the whole opening, the wobble's part with it, to nothing and back: the ring, the axis and so the ring's shadow together)
      const open = (tau + ex) * (1 - (pf.tip ?? 0));
      ringPivot.rotation.set(open, 0, ez);
      body.rotation.set(pf.tiltOn ? open : 0, 0, pf.tiltOn ? ez : 0);
      ringMat.uniforms.uTiltS!.value = Math.sin(open);
      scene.updateMatrixWorld();
      tmpN.set(0, 0, 1).transformDirection(ring.matrixWorld);
      (sphereMat.uniforms.uRingN!.value as Vector3).copy(tmpN);
      (sphereMat.uniforms.uCam!.value as Vector3).set(0, 0, camD);
      sphereMat.uniforms.uSpin!.value = pf.spin;
      sphereMat.uniforms.uZoneA!.value = pf.zoneA;
      sphereMat.uniforms.uZoneB!.value = pf.zoneB;
      sphereMat.uniforms.uShadow!.value = pf.shadowOn ? pf.ringShade ?? 1 : 0;
      sphereMat.uniforms.uShadowSoft!.value = pf.shadowSoft ?? 0;
      sphereMat.uniforms.uPoleTrue!.value = pf.poleTrue ? 1 : 0;
      sphereMat.uniforms.uPale!.value = pf.pale ?? 0;
      sphereMat.uniforms.uSoft!.value = pf.soft ?? 0;
      sphereMat.uniforms.uLift!.value = pf.lift ?? 0;
      ringMat.uniforms.uShadow!.value = pf.shadowOn ? 1 : 0;
      sphereMat.uniforms.uLimb!.value = pf.limbOn ? 1 : 0;
      const edgeW = Math.max(EDGE_W_MIN, (EDGE_W * pf.Rw * camD) / Math.max(camD - pf.zp, 1));   // (the radius on screen: the swell is a dolly)
      (sphereMat.uniforms.uEdge!.value as Vector4).set(Math.min(1, Math.max(0, pf.line ?? 0)), edgeW * dpr, EDGE_FADE * dpr, cw * dpr);
      (ringMat.uniforms.uOver!.value as Vector4).set(0, 0, (camD - pf.zp) / pf.Rw, Math.min(1, Math.max(0, pf.ringSolid ?? 0)));
      ringMat.uniforms.uGlint!.value = pf.glintOn ? 1 : 0;
      ringMat.uniforms.uGlintA!.value = (pf.spin * 0.6) % (2 * Math.PI) - Math.PI;
      // (the sweep goes the glint's way, from the near half's left end to where it passes out of the window)
      (ringMat.uniforms.uSweep!.value as Vector2).set(-Math.PI * (1 - 0.72 * smooth(pf.sweepAt ?? 0)), pf.glintOn ? pf.sweep ?? 0 : 0);
      lipOut.visible = lipIn.visible = pf.shadowOn && ring.visible;
      (ringMat.uniforms.uWall!.value as Vector4).set(tmpN.x, tmpN.y, tmpN.z, lipOut.visible ? LIP_H : 0);
      lastPlanet.set(0, 0, pf.zp);
      for (let i = 0; i < moons.length; i++) {
        const m = moons[i]!, s = pf.moons[i];
        if (!pf.moonsOn || !s) { m.visible = false; continue; }
        m.visible = true;
        m.position.set(s.x, -s.y, pf.zp + s.z);
        m.scale.setScalar(s.r);
        m.rotation.set(pf.t * (0.35 + 0.2 * i), pf.t * (0.5 - 0.15 * i), 0.4 * i);
        moonMats[i]!.uniforms.uPR!.value = pf.Rw;
        (moonMats[i]!.uniforms.uPC!.value as Vector3).set(0, 0, pf.zp);
      }
      applyFx(pf);
      // and the paper under the ring for a moon behind it (a moon that is forming has as much as it is there)
      const under = Math.min(1, Math.max(0, pf.ringOverMoon ?? 0)), uk = ringMat.uniforms.uUnderK!.value as Vector2;
      for (let i = 0; i < moons.length; i++) {
        const m = moons[i]!;
        (ringMat.uniforms.uUnder!.value as Vector4[])[i]!.set(m.position.x / pf.Rw, m.position.y / pf.Rw, (m.position.z - pf.zp) / pf.Rw, (m.scale.x * MOONS[i]!.reach) / pf.Rw);
        uk.setComponent(i, m.visible ? under * moonMats[i]!.uniforms.uAlpha!.value : 0);
      }
      // the moons' shadows: where each moon is and how big, for the planet's and the ring's shaders (a moon that is forming casts a smaller one)
      const ck = pf.moonCast ?? 0;
      CU.uCastK.value = ck * moonShadow.strength;
      for (let i = 0; i < moons.length; i++) {
        const m = moons[i]!, c = CU.uMoonCast.value[i]!;
        if (ck > 0 && m.visible) c.set(m.position.x / pf.Rw, m.position.y / pf.Rw, (m.position.z - pf.zp) / pf.Rw, (m.scale.x * moonMats[i]!.uniforms.uAlpha!.value) / pf.Rw);
        else c.w = 0;
      }
    } else {
      planet.visible = false;
      for (const m of moons) m.visible = false;
      hideFx();
    }

    if (rf) {
      rocket.visible = true;
      halo.visible = !rf.bare;
      // One depth axis: the planet sits at z ~ 0 (world origin, its size on screen is as drawn); the pad's plane is zN nearer the viewer. The flier's z
      // runs from the pad's plane (zf 0) to the planet's depth (zf 1), and the camera scales it: u is its size on the pad plane, so on the pad it is exactly
      // u and at the planet it is u x (camD - zN) / camD. Its place on screen is the flight's (x, y) whatever its depth (the world offset undoes the perspective).
      const zN = rf.zN, zRef = zN > 0 ? zN : 0;
      let rz = (zN > 0 ? rf.zr : 0) + (rf.depthOn ? R_WEAVE * rf.zf * Math.sin((2 * Math.PI * rf.t) / R_WEAVE_T + 0.7) : 0);
      if (pin?.z !== undefined) rz = pin.z;
      dbg.rz = rz;
      const fz = camD / (camD - rz), fRef = camD / (camD - zRef);
      const X = (rf.x - left - curCX) / fz, Y = -(rf.y - curCY) / fz;
      // where it is relative to the planet (for its lean toward it), and where it is drawn: on its own axis (on screen at x, y) unless the debug switch puts it back in the planet's camera
      tmpP.set(X, Y, rz);
      const oneCam = !!rf.oneCam;
      if (oneCam) { if (rocket.parent !== scene) scene.add(rocket); rocket.position.copy(tmpP); }
      else {
        if (rocket.parent !== sceneR) sceneR.add(rocket);
        rocket.position.set(0, 0, rz);
        const rx = rf.x - left, ry = rf.y, FR = Math.max(rx, cw - rx, ry, ch - ry) + 2;
        cameraR.position.set(0, 0, camD);
        cameraR.fov = (2 * Math.atan(FR / camD) * 180) / Math.PI;
        cameraR.aspect = 1;
        cameraR.setViewOffset(2 * FR, 2 * FR, FR - rx, FR - ry, cw, ch);
        cameraR.updateProjectionMatrix();
        cameraR.updateMatrixWorld();
      }
      rocket.scale.setScalar(rf.u / fRef);
      // face the eye (a billboard; on its own axis that is straight on), then the heading: the flat art's rotate(a), clockwise on the screen
      if (oneCam) tmpE.set(0, 0, camD).sub(tmpP).normalize(); else tmpE.set(0, 0, 1);
      qb.setFromUnitVectors(Z, tmpE);
      qh.setFromAxisAngle(Z, (-rf.a * Math.PI) / 180);
      qb.multiply(qh);
      if (rf.tilt) {
        const ar = (rf.a * Math.PI) / 180;
        tmpA.set(Math.cos(ar), -Math.sin(ar), 0);
        ql.setFromAxisAngle(tmpA, (rf.tilt * Math.PI) / 180);
        qb.premultiply(ql);
      }
      // pitch toward the planet: the nose leans toward it, more the nearer it is (in the screen plane too, on top of the flight's own lean)
      let lean = 0;
      if (rf.bankOn && pf) {
        tmpN.set(0, 1, 0).applyQuaternion(qb);
        const d = lastPlanet.clone().sub(tmpP), dist = d.length();
        lean = R_LEAN * smooth(1 - dist / R_LEAN_REACH) * rf.shade;
        if (pin?.pitch !== undefined) lean = pin.pitch;
        d.normalize();
        const nose2 = tmpN.clone().addScaledVector(d, lean).normalize();
        ql.setFromUnitVectors(tmpN, nose2);
        qb.premultiply(ql);
      }
      dbg.lean = lean;
      rocket.quaternion.copy(qb);
      const bank = pin?.bank !== undefined ? pin.bank : bankS;
      dbg.bank = bank;
      spin.rotation.y = ((rf.roll + (rf.bankOn ? bank : 0)) * Math.PI) / 180;
      RU.uShade.value = rf.shade; RU.uFade.value = rf.fade;
      stepEcho(rf, pf, rz, camD, (spin.rotation.y * 180) / Math.PI);
      parts.update({
        rf, pf, quat: qb, spinRoll: spin.rotation.y, X: oneCam ? 0 : X, Y: oneCam ? 0 : Y, rz, fz, scale: rocket.scale.x, left, cw, ch, camD, rocket, stowReq: scrollTarget.stow.req, cargo: scrollTarget.stow.cargo, sats: pf ? satsS : null,
        toWorld: (px, py, z) => { const f = camD / (camD - z); return tmpW.set((px - left - curCX) / f, -(py - curCY) / f, z); },
        toScreen: (w) => { const f = camD / (camD - w.z); return { x: w.x * f + curCX + left, y: curCY - w.y * f }; },
      });
      scrollTarget.stow.busy = parts.deployed();
      const st = scrollTarget.stow;
      st.open = parts.bayOpen();
      st.kick = parts.kick; parts.glance(st.escapes); // the probe's push, for the thrusters; a ship that has got away looks back
      if (st.open) {
        const a = parts.mouth, b = parts.nose, f = camD / (camD - a.z), g = camD / (camD - b.z);
        st.x = a.x * f + curCX + left; st.y = curCY - a.y * f;
        const dx = b.x * g + curCX + left - st.x, dy = curCY - b.y * g - st.y, d = Math.hypot(dx, dy) || 1;
        st.dx = dx / d; st.dy = dy / d;
      }
      // the flame: the frame's jitter-free plume (a pinned debug frame without one: from the old scales); noise time is the frame's t, so a pin can step it
      const f3: Flame3 = rf.fl3 ?? { len: rf.fy, wid: rf.fx, th: Math.min(1.25, Math.pow(Math.max(0, rf.fy - 0.12) / 4.2, 1 / 1.1)), dying: 0, e: 1, brake: false, flick: 1, core: 0.62, parts: 1 };
      const reduced = flameReduced();
      // (at hot staging the booster holds the ship's exhaust back until the gap between them opens)
      const fo = rf.fo * (1 - 0.5 * rf.fade) * booster.reveal(boosterF, reduced);
      flame3.update(f3, { t: rf.t, opacity: fo, reduced, base: PIVOT_Y - 28 });
      rocket.updateMatrixWorld(true);
      flame3.tick({ t: rf.t, f: f3, opacity: fo, reduced, fz, rx: rf.x, ry: rf.y, ppu: rocket.scale.x * fz, rocket, base: PIVOT_Y - 28, puffsIn: rf.puffs, hide: oneCam });
    } else { uSmall.value.y = 0; echoT0 = -1; scrollTarget.stow.open = false; rocket.visible = false; flame3.tick({ t: 0, f: BASE_R.fl3 ?? { len: 0.001, wid: 1, th: 0, dying: 0, e: 1, brake: false, flick: 1, core: 0.62, parts: 1 }, opacity: 0, reduced: true, fz: 1, rx: 0, ry: 0, ppu: 1, rocket, base: 0, hide: true }); parts.update({ rf: null, pf, quat: qb, spinRoll: 0, X: 0, Y: 0, rz: 0, fz: 1, scale: 1, left, cw, ch, camD, rocket, toWorld: (px, py, z) => tmpW.set(px - left - curCX, -(py - curCY), z), toScreen: (w) => ({ x: w.x + curCX + left, y: curCY - w.y }) }); }

    saucer.apply(pf ? saucerF : null, { left, cx: curCX, cy: curCY, camD, t: pf?.t ?? 0 }); // only with the planet: without it the axis moves onto the rocket
    sats.apply(pf ? satsS : null, pf, { left, cx: curCX, cy: curCY, camD });
    booster.apply(boosterF, rf ? { group: rocket, x: rf.x, y: rf.y, roll: (spin.rotation.y * 180) / Math.PI } : null, camD, flameReduced());

    drawn = rf; dirty = true;
  };

  // ---- warming ----
  // compile() starts the programs (with KHR_parallel_shader_compile, off the main thread). Once all have linked, each thing is drawn once into one
  // corner pixel of the canvas itself (another target would want other programs): that draw is where their logs and uniforms are read and the
  // geometry goes to the GPU. Not compileAsync: it waits only for the last side of a two-sided see-through material, and on a lost context never stops asking.
  // Until they have all linked nothing else is drawn either: the first draw with a program that is still linking waits for it on the main thread, 100 ms
  // and more in a browser that has never seen the page. A flight that starts first paints nothing here and keeps the flat ship (`ready`, asked by
  // flight/draw) for those frames; the planet is still far off the screen then. Not with motion reduced (the warm-up stands still there, and the planet's
  // still picture must not wait for it), and not under a motion-trace harness, which replays as it always has.
  const calm = orGrounded(matchMedia('(prefers-reduced-motion: reduce)'));
  let warming = false, drew = false, linkedAll = '__trace' in window;
  const hold = () => !linkedAll && !calm.matches;
  const later = (f: () => void) => setTimeout(() => { if (window.requestIdleCallback) window.requestIdleCallback(f, { timeout: 200 }); else f(); }, 16);
  const speck = (o: Mesh) => () => {
    const many = o as Mesh & { count?: number }, { visible, frustumCulled } = o, count = many.count;
    o.visible = true; o.frustumCulled = false;
    if (count === 0) many.count = 1;
    renderer.autoClear = false;
    renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true);
    try { renderer.render(o, camera); } catch { /* a lost context */ }
    renderer.setScissorTest(false);
    o.visible = visible; o.frustumCulled = frustumCulled;
    if (count === 0) many.count = 0;
    drew = true;
  };
  const warm = () => {
    const run = ++warmRun, things: Mesh[] = [], seen = new Set<string>();
    // the flier's first, then the booster's, then the planet's: the order they are first seen in, should a flight start at once
    for (const root of [sceneR, ...booster.roots(), scene]) root.traverse((o) => {
      const m = o as Mesh;
      if (!m.material) return;
      const key = `${(m.material as ShaderMaterial).uuid}:${m.geometry.uuid}`;
      if (!seen.has(key)) { seen.add(key); things.push(m); }
    });
    const linked = () => (renderer.info.programs ?? []).every((p) => (p as unknown as { isReady(): boolean }).isReady());
    warming = true;
    inSlices(
      [...things.map((o) => () => { try { renderer.compile(o, camera, scene); } catch { /* a lost context */ } }), linked, () => { linkedAll = true; if (stale || dirty) paint(); }, ...things.map(speck), () => { warming = false; }],
      later,
      () => run === warmRun && !gl.isContextLost() && !calm.matches,
      () => {
        if (!drew) return;
        drew = false;
        // the specks are in the buffer that is shown next: draw the picture again over them, or wipe them
        if (canvas.style.visibility === 'visible') { dirty = true; paint(); } else renderer.clear();
      },
    );
  };
  // Switched to reduced motion half way: it stops where it is, and starts over if motion comes back.
  const onCalm = () => { if (!calm.matches && warming) warm(); };
  calm.addEventListener('change', onCalm);

  const api: Space3D = {
    canvas,
    resize(w, h, leftEdge) {
      const d = Math.min(window.devicePixelRatio || 1, 2);
      if (d !== dpr) { dpr = d; renderer.setPixelRatio(d); cw = 0; }
      if (w !== cw || h !== ch) { cw = w; ch = h; renderer.setSize(w, h, false); canvas.style.width = `${w}px`; canvas.style.height = `${h}px`; }
      left = leftEdge;
    },
    setPalette(p) {
      Object.assign(pal, p);
      const set = (m: ShaderMaterial, k: string, c: [number, number, number]) => { const u = m.uniforms[k]; if (u) u.value.set(c[0], c[1], c[2]); };
      set(sphereMat, 'uLit', pal.lit); set(sphereMat, 'uMuted', pal.muted); set(sphereMat, 'uInk', pal.ink); set(sphereMat, 'uAccent', pal.accent);
      set(sphereMat, 'uZone', pal.zone); set(sphereMat, 'uZoneCloud', pal.zoneCloud); set(sphereMat, 'uZoneWave', pal.zoneWave);
      set(ringMat, 'uRing', pal.ring); set(ringMat, 'uInk', pal.ink); set(ringMat, 'uPaper', pal.paper);
      set(lipMat, 'uCol', pal.ring); set(lipMat, 'uMuted', pal.muted); set(lipMat, 'uInk', pal.ink);
      for (const m of moonMats) { set(m, 'uMoon', pal.moon); set(m, 'uMuted', pal.muted); set(m, 'uInk', pal.ink); }
      RU.uInk.value.set(...pal.ink); RU.uPaper.value.set(...pal.paper); RU.uMuted.value.set(...pal.muted); RU.uBandC.value.set(...pal.band);
      parts.setPalette(pal);
      booster.setPalette(pal);
      saucer.setPalette(pal);
      sats.setPalette(pal);
      set(haloMat, 'uCol', pal.paper); flame3.setPalette(pal);
      for (const f of flashes) set(f.material as ShaderMaterial, 'uCol', pal.accent);
      set(dustMat, 'uCol', pal.muted);
      tint();
    },
    setPlanet(f) { planetF = f; dbg.planet = f; mark(); },
    prewarm(n) {
      for (let mo = 0; mo < MOON_SEEDS.length; mo++) {
        const plan = shardPlan(MOON_SEEDS[mo]!, n);
        for (let k = 0; k < plan.geos.length; k++) shardOf(mo, k).mesh.geometry = plan.geos[k]!;
      }
      warm();
    },
    setRocket(f) {
      if (f) {
        // the bank follows the sideways speed through a low-pass, once per rocket frame (not per draw)
        const dt = lastRT < 0 ? 0 : Math.min(0.1, Math.max(0, f.t - lastRT));
        lastRT = f.t;
        const target = Math.max(-BANK_MAX, Math.min(BANK_MAX, f.vx * BANK_K));
        bankS += (target - bankS) * (1 - Math.exp(-dt / BANK_TAU));
      } else lastRT = -1;
      rocketF = f; dbg.rocket = says.rocket = f; mark();
    },
    ready: () => !hold(),
    setSaucer(f) { saucerF = f; },
    setSats(s) { satsS = s; },
    setBooster(f, later) { if (!f && !boosterF) return; boosterF = f; if (!later) mark(); },
    dispose() {
      if (handed.planet === says) handed.planet = null;
      if (process.env.NODE_ENV !== 'production') {
        const held = window as unknown as { __planet3d?: unknown };
        if (held.__planet3d === dbg) delete held.__planet3d;
      }
      canvas.removeEventListener('webglcontextlost', lost);
      calm.removeEventListener('change', onCalm); warmRun++;
      flush.disconnect(); stale = dirty = false;
      scene.traverse((o) => { const m = o as Mesh; m.geometry?.dispose?.(); });
      sphereMat.dispose(); ringMat.dispose(); lipMat.dispose(); for (const m of moonMats) m.dispose();
      saucer.dispose(); sats.dispose(); booster.dispose(); parts.dispose(); sceneR.traverse((o) => { const m = o as Mesh; m.geometry?.dispose?.(); });
      haloMat.dispose(); flame3.dispose();
      flashMat.dispose(); dustMat.dispose(); for (const f of flashes) (f.material as ShaderMaterial).dispose(); for (const row of shardPool) for (const it of row) it?.mat.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
  return api;
}

/** Resolve CSS colour expressions (with var() and color-mix()) to sRGB 0..1 by letting the browser compute them. */
export function resolvePalette(): Partial<Palette> {
  const probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden;pointer-events:none';
  document.documentElement.appendChild(probe);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const out: Partial<Palette> = {};
  if (cx) {
    for (const k of Object.keys(PALETTE_CSS) as (keyof Palette)[]) {
      probe.style.color = '';
      probe.style.color = PALETTE_CSS[k];
      const computed = getComputedStyle(probe).color;
      cx.clearRect(0, 0, 1, 1);
      cx.fillStyle = '#ff00ff';
      cx.fillStyle = computed;
      cx.fillRect(0, 0, 1, 1);
      const d = cx.getImageData(0, 0, 1, 1).data;
      out[k] = [d[0]! / 255, d[1]! / 255, d[2]! / 255];
    }
  }
  probe.remove();
  return out;
}

/** A palette `k` of the way (0 to 1) from `a` to `b`: what is drawn while the 3D eases to colours the host has changed (a colour `a` has not: `b`'s). */
export function mixPalette(a: Partial<Palette>, b: Partial<Palette>, k: number): Partial<Palette> {
  const out: Partial<Palette> = {};
  for (const key of Object.keys(b) as (keyof Palette)[]) {
    const from = a[key] ?? b[key]!, to = b[key]!;
    out[key] = [from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k, from[2] + (to[2] - from[2]) * k];
  }
  return out;
}
