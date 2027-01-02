/**
 * The 3D rocket's model and its personality . Everything about WHAT the rocket looks like and does while it is parked lives
 * here; planet3d only builds the scene, hands over the frames (RocketFrame / PlanetFrame) and adds the groups this module owns. Flight and
 * motion are not touched: this module reads the frame, it never steers.
 *
 * Model: a body of revolution with a rounded nose whose cap is cut off at CUT and hinged as one door (a lathe), four cambered fin plates, the nozzle,
 * a porthole in the shader (an iris shutter of six spiralling blades over curved glass with a glint that moves as the rocket rolls).
 * Two-tone: the hull is a satin ink, the fins a graphite with a crisp, glossier glint. At rest (RocketFrame.shade 0, the pad) every highlight is off and
 * the colours are the flat drawing's, so the hand-off from the SVG looks the same.
 *
 * Parked: after the rocket has sat in orbit for DWELL seconds (on a flight's first turn with its gear: for as long as the flight was dealt, core/orbit
 * `gearFirst`) it picks one deployable from a rotating set (antenna dish, probe, jointed arm; a tuned
 * `--rocket-deploy` forces one), opens the hatch (iris wide), deploys, works, retracts and closes. The hatch is one rounded cap hinged on the cut rim, it swings back to one side (away from the planet) like a fairing door. Things appear only out of the hatch, from behind the
 * hull's near wall, and retract the way they came. A probe detaches into the planet's scene and roams on its own (gentle spring and drag toward a wandering
 * point, kept inside the strip's planet side and above the pad), then is recalled and docks; if the rocket leaves first it is left behind and fades. The arm
 * reaches toward the planet or a moon, or back at the rocket and taps a fin. Leaving orbit (speed, turn, burn flame) retracts everything fast.
 * Each has a real thing to work on when there is one (assets/gear-jobs; with none it works as above): the dish takes up a satellite passing in view, follows it
 * and lets it go as it sets behind the planet; the probe goes to a moon, stops beside it, looks it over and comes back; the arm looks over a wear mark on the
 * hull, or reaches toward a satellite. Now and then the porthole's reflection turns to what is being looked at. Two rarer things the flight asks for (core/state
 * `gear`): a relay, short white lights from the dish's horn to two satellites and back to the porthole; and a salvage (assets/salvage), in which the ship turns a
 * little toward a drifting panel, reaches out, grips it and draws it in to the hatch, or misses. None of that under a motion trace or with motion reduced.
 * Reduced motion: no deploys, no blinks, a static open porthole.
 */
import {
  BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, LatheGeometry, Mesh, Quaternion, ShaderMaterial,
  SphereGeometry, Vector2, Vector3, Vector4, CircleGeometry,
} from 'three';
import type { IUniform } from 'three';
import type { Palette, PlanetFrame, RocketFrame } from './planet3d';
import { SCARS_EACH, SCORCH_MAX, type Scar, createSun, passAt, passUp, scarSeed, shipScars, sunStep } from './core/wear';
import { cloudShade, declarations, openPause, planetEcho, scarMask, smallSurface, surface } from './assets/hull-light';
import { type Point, type Swarm, ahead, lastTurn } from './core/swarm';
import { tumbleAngle } from './assets/wreckage';
import { gear } from './core/state';
import { gearFirst } from './core/orbit';
import { flinch, flinchAt } from './assets/dodge';
import { engineEnd } from './assets/flames';
import { orGrounded } from './grounded';
import { dish, gearAt, gearEase, inspection, inspectionAz, probe as trip, probeFraction, probeOffset, relay, relayDark, relayOptics, relayWhite } from './assets/gear-jobs';
import { abandon, canGrip, debrisAt, debrisEase, deliveryDepth, gripLink, salvage } from './assets/salvage';

// ---- tunables (named, so they can be retuned, or the park signals swapped for an explicit flag) ----
/** Parked = in orbit: slow, near the planet's depth, flat-lit, no turn and no real flame; held DWELL s before the first deploy, REPEAT s between deploys. */
const V_PARK = 45, ZF_PARK = 0.8, TILT_PARK = 1.2, FO_PARK = 0.3, LOST_DEBOUNCE = 0.08, DWELL = 2.4, REPEAT = 45;
/** Seconds: hatch open/close, deployable out/in, the faster retract when the rocket leaves, the iris, a blink. */
const T_HATCH_OPEN = 1.3, T_HATCH_CLOSE = 1.1, T_DEPLOY = 2.2, T_RETRACT = 2.0, FAST = 2.6, STOW_AIM = 0.25, STOW_RETRACT = 0.45, STOW_HATCH = 0.3, V_HIDE = 170, T_IRIS = 0.35, T_BLINK = 0.7;
/** How long each deployable works once it is out (s): the dish tracks; the probe roams; the arm reaches, then taps. */
const W_ANTENNA = 9, W_PROBE = 11, W_ARM_REACH = 4.2, W_ARM_TAP = 5;
/** The push the ship gets as the probe leaves: how far on screen (px), and seconds out and back. */
const KICK_PX = 1.3, KICK_OUT = 0.16, KICK_BACK = 0.85;
/** The look back after getting away from the visitor, the iris at each moment [s, opening]: it narrows, holds, opens past rest and settles. */
const GLANCE: readonly [number, number][] = [[0, 0.86], [0.28, 0.42], [0.72, 0.42], [1, 1], [1.45, 0.86]];
/** It looks back once the ship is in clear view again, and not at all if that takes longer than this, s (a lap and some). */
const GLANCE_WAIT = 20;
const IRIS_REST = 0.86, HATCH_MAX = (104 * Math.PI) / 180;
/** The hatch stands fully open this long before the first of the gear comes out, s: a look at the empty bay (assets/hull-light). */
const T_HATCH_HOLD = openPause.holdMs / 1000;
const CUT = 9;                           // the hatch's hinge line (model y); the hull below is a fixed lathe
const NOSE_TIP = 12.7;                   // the rounded nose's apex (the old point sat at 13.6)
const BAY_FLOOR = CUT - 4.5;
/** The parked rocket is tiny on screen, so what it unfolds is drawn larger than the hull's own scale, and the freed probe larger still. */
const DEP_SCALE = 1.5, PROBE_SCALE = 4;
/**
 * The freed probe's wings: how far they spread while it is still over the ship (0 to 1) and the share of its full span it has by then, the reach of a spread
 * wing from its middle (model units), and seconds after which the rest opens wherever it is.
 */
const WING_HELD = 0.55, WING_HELD_SPAN = 0.58, WING_REACH = 4, WING_WAIT = 4;
/** The ship's outline about its pivot, in its drawing's units: the nose, the fins' tips, the barrel's radius. */
const HULL_NOSE = 12.7, HULL_TAIL = 12.9, HULL_R = 6;
/** A look through the porthole: seconds for its reflection to turn to what the gear has in view, and how often a job has one (the salvage always has). */
const T_LOOK = 0.6, LOOK = 0.5;
/** The dish's joint above the ship's pivot, in its drawing's units. */
const DISH_TOP = 15;
/**
 * The dish and a satellite (assets/gear-jobs): it takes one up until this long after it is out, s; lets it go, keeps its last bearing a moment and comes home (s);
 * and it swings round to one over this long before it follows it closely. For its first DISH_CHOOSY s out it takes only one it can go on following: still in plain
 * view DISH_SOON and DISH_KEEP s on, and not within DISH_CLEAR px of where the ship, going as it goes, will be DISH_SOON s on (it loses one that passes too near).
 */
const DISH_LATE = 5, DISH_CHOOSY = 3, DISH_SOON = 1.5, DISH_KEEP = 3, DISH_CLEAR = 30, T_RELEASE = dish.releaseMs / 1000, T_COAST = dish.coastMs / 1000, T_HOME = dish.homeMs / 1000, T_SLEW = 1.2;
/**
 * The relay: it starts no sooner than this after the dish is out, s, and is given up if it has not by RELAY_LATE (the dish stays out that long for it: the ship
 * and two satellites must be in view together, and they go round in a quarter of a minute); the two satellites are at least this far apart on screen, px.
 */
const RELAY_AT = 1.6, RELAY_LATE = 11, RELAY_APART = 20;
/**
 * The probe's trip: the longest way to a moon it sets out on, px on screen (at the pack's timing that is its top speed); and it stays at the moon while the ship is
 * further off than TRIP_FAR px or out of clear view, though no longer than TRIP_WAIT s.
 */
const TRIP_LEG = 100, TRIP_FAR = 150, TRIP_WAIT = 12;
/**
 * The moons go round in a quarter of a minute, and half of that out of sight. So the probe sets out only for one that will still be in plain view at these times
 * from now, s (the last: a second after it has come to stand beside it), and waits in its raised cradle up to TRIP_HOLD s for one to be; no more than MOONS are followed.
 */
const TRIP_SEES = [1, 2, 3, 3.8, 4.8], TRIP_HOLD = 6, MOONS = 4;
/** The arm at a wear mark: how far off the hull the claw stays, in the drawing's units, and when it has done, ms. */
const CLAW_OFF = 0.5, LOOK_MS = inspection[inspection.length - 1]![0], LOOK_BACK = inspection[6][0];
/**
 * The salvage (assets/salvage). Where the panel is to pass, in the arm's own terms: out from the hatch, toward the nose, and round toward the eye (rad); how far out a
 * pass goes that is to miss; when the claw closes, s; how slow and how quick a pass may be there, px/s. An offered panel is taken up from this near that place to this
 * far, px, passing the ship no faster than PASS_FAST, px/s. A check's staged panel comes up along the hull at STAGED_V px/s from STAGED_OFF px further out. The claw
 * lets go this high over the hatch (the arm's units), and a panel dropped from a claw that gives up drifts off at DROP_V px/s.
 */
const PASS_X = 10.5, PASS_Y = 9.5, PASS_AZ = 0.25, PASS_OUT = 22, T_GRIP = salvage.gripMs / 1000, PASS_SLOW = 4, PASS_QUICK = 10, PASS_NEAR = 12, PASS_REACH = 90, PASS_FAST = 30;
const STAGED_V = 9, STAGED_OFF = 10, RELEASE_Y = 6, DROP_V = 10;
const RAD = Math.PI / 180;
/**
 * How far the freed probe's wings may be spread (0 to 1) where it is: `along` the hull from the ship's pivot (nose +) and `across` it, on screen, with `half`
 * its full span there, all in the ship's drawing units. The last part of the spread comes as its tips come clear of the ship's outline, or it would open across the hull.
 */
export function wingRoom(along: number, across: number, half: number) {
  const gap = Math.hypot(Math.max(0, Math.abs(across) - HULL_R), Math.max(0, along - HULL_NOSE, -HULL_TAIL - along));
  return WING_HELD + (1 - WING_HELD) * clamp((gap / Math.max(half, 1e-6) - WING_HELD_SPAN) / (1 - WING_HELD_SPAN), 0, 1);
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (k: number) => { const t = clamp(k, 0, 1); return t * t * (3 - 2 * t); };
const seg = (x: number, a: number, b: number) => smooth((x - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const bez = (p0: number, p1: number, p2: number, p3: number, t: number) => { const m = 1 - t; return m * m * m * p0 + 3 * m * m * t * p1 + 3 * m * t * t * p2 + t * t * t * p3; };
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** The hull's half outline in (radius, model y), apex to the start of the straight run (6, -4.4): the old ogive, blunted into a round nose (apex tangent flat). */
export function noseProfile(): Vector2[] {
  const out: Vector2[] = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40; out.push(new Vector2(bez(0, 1.5, 6, 6, t), bez(NOSE_TIP, NOSE_TIP, 8, -4.4, t))); }
  return out;
}

/** The hull's radius at a height `y` above the ship's pivot, in its drawing's units: the straight run, and the nose's curve above it. */
export function hullRadius(y: number) {
  if (y <= -4.4) return 6;
  if (y >= NOSE_TIP) return 0;
  let a = 0, b = 1;
  for (let i = 0; i < 24; i++) { const t = (a + b) / 2; if (bez(NOSE_TIP, NOSE_TIP, 8, -4.4, t) > y) a = t; else b = t; }
  return bez(0, 1.5, 6, 6, (a + b) / 2);
}
/** One coordinate of a slow pass: from `p0` going at `v0`, a smooth curve that is at `p1` going at `v1` when `t` is `T`, and straight on at `v1` after. */
export function driftPast(t: number, T: number, p0: number, v0: number, p1: number, v1: number) {
  if (t >= T) return p1 + v1 * (t - T);
  const s = Math.max(0, t) / T, s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * T * v0 + (3 * s2 - 2 * s3) * p1 + (s3 - s2) * T * v1;
}

// ---- shaders ----
const VS = /* glsl */ `
  varying vec3 vP; varying vec3 vN; varying vec3 vW;
  void main() {
    vP = position;
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
/**
 * KIND 0 plain, 1 hull (porthole, satin), 2 fin (graphite, gloss), 4 deployable metal. A Starship is two-tone: heat-shield tiles, black, over the
 * side with the porthole, and bare stainless steel behind (`uSkin` 1: steel all round, as its booster is). `uFace` says which of a fin's faces is
 * tiled: 1 or -1 the one its own z points out of, 2 both, 3 neither. The tiles are hexagons, each a shade of its own; `uWear` (0 to 3) is what its
 * flights home have left on them. The steel is welded rings, with a raceway down the back. `uLift` is a part's own y above the hull's.
 * The hull's light beyond that (assets/hull-light has the shader's pieces; core/wear steps what they read): `uHot` is the heat of a flight home, the
 * stretch of the drawing's y it covers (x to y) and how hot the belly (z) and the fins' edges (w) are; `uRimGain` the last hot edge round the marks
 * that flight leaves (the set that starts at `uScarIndex`). `uSun` is how far out of the planet's shadow each surface is: a fin's edge (x; the fin with `uCatch` 1), the steel
 * (y), the porthole (z), the tiles (w). `uSmall` is a reflection passing along the steel (model y, strength) and a cloud's shadow (model y, ink).
 */
/** Half the width of the tiled side, degrees round the hull from its middle (RocketArt draws the same). */
const TILES_DEG = 80;
/** How wide a heat-shield tile is and how tall a welded ring of the hull, in the art's units: far bigger than life, or neither would show on so small a ship. */
const TILE = 1.9, RING = 2.4;
/**
 * Bare steel: mid grey with a soft sheen down the side toward the light, darker as it turns away, and a thin pale line of sky at the far edge. A hull
 * (`rings` 1) is rings welded one on the next, at `y` along it and `rd` round it: a seam between them, each a shade of its own and none quite round,
 * so the sheen steps from ring to ring; down its back runs the raceway.
 */
const STEEL = /* glsl */ `
  const float TILES = ${TILES_DEG.toFixed(1)};
  float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  vec3 steel(vec3 n, vec3 V, vec3 L, vec3 ink, vec3 muted, vec3 paper, float y, vec2 rd, float rings) {
    vec3 dark = mix(ink, muted, 0.72), base = mix(muted, paper, 0.42), hi = mix(paper, vec3(1.0), 0.7);
    float d = dot(n, L), e = dot(reflect(-V, n), L), rim = 1.0 - clamp(dot(n, V), 0.0, 1.0);
    float ry = y / ${RING.toFixed(1)}, ri = floor(ry), rf = fract(ry), rw = fwidth(ry);
    float own = (h21(vec2(ri, 7.0)) - 0.5) * rings, dent = (vn(vec2(atan(rd.x, rd.y) * 2.6 + ri * 3.1, ri)) - 0.5) * rings;
    float seam = (1.0 - smoothstep(0.0, 0.03 + rw, min(rf, 1.0 - rf))) * (1.0 - smoothstep(0.3, 0.6, rw)) * rings;
    float race = (1.0 - smoothstep(0.05, 0.05 + max(fwidth(rd.x), 1e-6), abs(rd.x))) * step(rd.y, 0.0) * rings; // (never two equal edges: rd stands still on the fins)
    e += 0.12 * own + 0.1 * dent;
    vec3 c = mix(dark, base, smoothstep(-0.75, 0.55, d + 0.07 * own));
    c = mix(c, hi, 0.62 * smoothstep(0.3, 0.97, e));
    c *= 1.0 + 0.05 * own + 0.05 * dent;
    c = mix(c, dark, max(0.3 * seam, 0.55 * race));
    c = mix(c, dark, 0.55 * smoothstep(0.62, 0.95, rim));
    return mix(c, hi, 0.3 * smoothstep(0.45, 0.62, rim) * (1.0 - smoothstep(0.62, 0.8, rim)) * step(d, 0.0));
  }
  // Heat-shield tiles, hexagons with a point up and one down, over (across, along) in tiles: the tile's own number (xy) and how far in from its edge (z).
  vec3 tileAt(vec2 p) {
    const vec2 s = vec2(1.0, 1.7320508);
    vec4 c = floor(vec4(p, p - vec2(0.5, 0.8660254)) / s.xyxy) + 0.5;
    vec4 h = vec4(p - c.xy * s, p - (c.zw + 0.5) * s);
    bool a = dot(h.xy, h.xy) < dot(h.zw, h.zw);
    vec2 q = abs(a ? h.xy : h.zw);
    return vec3(a ? c.xy : c.zw + 0.5, 0.5 - max(dot(q, s * 0.5), q.x));
  }
  // What coming home through the air leaves on the fins' tiles (wear 0 to 3; the hull has its own marks, scars below): streaks down their length, most of them toward the nose, each ash white
  // or grey (no rust: it read as damage, not wear). along is 0 at the nose and 1 at the tail, across round it; returns the colour and how much of it (a).
  vec4 scorch(float along, float across, float wear, vec3 muted, vec3 paper) {
    float w = clamp(wear / 3.0, 0.0, 1.0);
    float n1 = vn(vec2(across * 0.85, along * 1.7 + 3.0)), n2 = vn(vec2(across * 1.9 + 9.0, along * 3.6)), n3 = vn(vec2(across * 0.7 + 31.0, along * 1.3));
    float cover = mix(0.27, 0.47, w) * mix(1.4, 0.6, smoothstep(0.0, 0.85, along)) * smoothstep(0.0, 0.25, wear);
    float s = smoothstep(1.0 - cover, 1.14 - cover, 0.6 * n1 + 0.4 * n2);
    float pick = n3 + 0.45 * (0.45 - along);
    return vec4(mix(mix(muted, paper, 0.12), mix(paper, muted, 0.22), smoothstep(0.42, 0.62, pick)), s * mix(0.5, 0.8, w));
  }
`;
/**
 * The hull's marks, the very ones the flat ship paints (core/wear shipScars), in the drawing's units: `p` is (across from the middle, y down) on the
 * tiled face. `uScarAt` is a mark's (x from the middle, top, bottom, half width), `uScarAs` its (lean, waist, 1 ash or 0 grey, strength).
 */
const SCARS = /* glsl */ `
  uniform vec4 uScarAt[${SCORCH_MAX * SCARS_EACH}], uScarAs[${SCORCH_MAX * SCARS_EACH}];
  vec3 scars(vec3 col, vec2 p, float aa, float wear, float k, vec3 muted, vec3 paper) {
    for (int i = 0; i < ${SCORCH_MAX * SCARS_EACH}; i++) {
      vec4 at = uScarAt[i], as = uScarAs[i];
      float on = clamp(wear - float(i / ${SCARS_EACH}), 0.0, 1.0), t = (p.y - at.y) / (at.z - at.y);
      if (on <= 0.0 || t < 0.0 || t > 1.0) continue;
      float s = 0.45 * as.y;
      float w = t < s ? mix(0.15, 0.7, t / s) : t < as.y ? mix(0.7, 1.0, (t - s) / (as.y - s)) : mix(1.0, 0.45, (t - as.y) / (1.0 - as.y));
      float d = abs(p.x - at.x - as.x * (t - 0.5)) - at.w * w;
      ${scarMask(SCARS_EACH)}
      col = mix(col, as.z > 0.5 ? mix(paper, muted, 0.22) : mix(muted, paper, 0.12), (1.0 - smoothstep(-aa, aa, d)) * as.w * on * k);
    }
    return col;
  }
`;
/**
 * The stern's end face, in the nozzle's own units (its radius is 3.5): three engine mouths of radius `mouth`, their centres `at` from the axis and a
 * third of a turn apart, and from `rim` outward a rim a step darker. The mouths leave a ring of the nozzle's own tone between them and the rim.
 */
export const STERN = { at: 1.62, mouth: 1.12, rim: 3.1, mouthTone: 0.15, rimTone: 0.32 } as const;
const fsFor = (common: string, pivotY: number) => /* glsl */ `
  precision highp float;
  varying vec3 vP; varying vec3 vN; varying vec3 vW;
  uniform vec3 uBase, uInk, uPaper, uMuted, uBandC, uAcc;
  uniform float uShade, uDecal, uFade, uAlpha, uGlow, uAp, uGlintA, uInner, uSkin, uRoll, uFace, uWear, uLift, uDim, uPulse, uStern;
  uniform vec3 uLook;
  ${declarations}
  ${common}
  ${STEEL}
  #if KIND == 1
  ${SCARS}
  #endif

  // the porthole in the window's own plane (units of the 24 x 40 drawing, radius 2.8): bezel, six iris blades with spiral seams, curved glass with a moving glint
  vec3 porthole(vec2 p, float aa) {
    const float R = 2.8; const float RIN = 2.46;
    float ap = mix(1.0, uAp, uShade);
    float r = length(p);
    float th = atan(p.y, p.x);
    float tw = (1.0 - ap) * 1.7;
    float hx = 0.866 / cos(mod(th + tw, PI / 3.0) - PI / 6.0);
    float ro = RIN * ap * mix(hx, 1.0, ap * ap);
    float open = 1.0 - smoothstep(ro - aa, ro + aa, r);
    // blades: two tones, seams spiralling with the radius
    float sp = (th + tw + 2.3 * r / RIN * (1.0 - 0.45 * ap)) * 6.0 / (2.0 * PI);
    float fr = fract(sp); float idx = floor(sp);
    float seam = 1.0 - smoothstep(0.0, 0.08 + aa * 0.6, min(fr, 1.0 - fr));
    vec3 blade = mix(mix(uMuted, uInk, 0.3), uMuted, 0.35 + 0.3 * mod(idx, 2.0));
    blade = mix(blade, uInk, seam * 0.85);
    // curved glass: a darker rim (the sphere turning away), the reflected planet low right, a glint that slides as the hull rolls
    vec2 q = p / RIN;
    float qr = length(q);
    vec3 glass = mix(mix(uPaper, uMuted, 0.16), mix(uPaper, uMuted, 0.5), pow(qr, 2.4));
    glass = mix(glass, mix(uPaper, uAcc, 0.2), smoothstep(0.3, 0.95, dot(q, vec2(0.55, -0.83))) * 0.55);
    vec2 gc = vec2(0.5 * sin(uGlintA + 2.4), 0.34 + 0.12 * cos(uGlintA));
    gc = mix(gc, uLook.xy, uLook.z); // a look: the glint goes to the side of what is looked at
    float g1 = 1.0 - smoothstep(0.15, 0.2, length((q - gc) * vec2(1.0, 1.9)));
    float g2 = 1.0 - smoothstep(0.06, 0.09, length(q + gc * 0.6 + vec2(0.0, 0.1)));
    glass = mix(glass, vec3(1.0), clamp(g1 + 0.7 * g2, 0.0, 1.0));
    // the last light of a relay: the glass goes darker for that moment, and a white light fills its middle
    glass = mix(glass, uInk, ${relayOptics.glassShade.toFixed(2)} * uPulse);
    glass = mix(glass, vec3(1.0), uPulse * (1.0 - smoothstep(${(relay[3][5] - relayOptics.edge).toFixed(2)}, ${(relay[3][5] + relayOptics.edge).toFixed(2)}, r)));
    vec3 c = mix(blade, glass, open);
    float bz = smoothstep(RIN - aa, RIN + aa, r);
    c = mix(c, mix(uMuted, uInk, 0.3), bz);
    return c;
  }

  void main() {
    vec3 col = uBase;
    vec3 n = normalize(vN); bool ff = gl_FrontFacing; if (!ff) n = -n;
    vec3 V = normalize(cameraPosition - vW);
    vec3 Lh = normalize(uL);
    float winM = 0.0; vec3 winC = uPaper; float metal = 0.0;
    float hy = vP.y + uLift, ys = ${pivotY.toFixed(1)} - hy;         // along the hull, and back to the drawing's y
    vec2 rd = vec2(0.0, 1.0), tp = vP.xy / ${TILE.toFixed(1)};
    #if KIND == 1
    if (uDecal > 0.5) {
      float aa = 0.5 * fwidth(ys) + 1e-3;
      winM = vP.z > 0.0 ? 1.0 - smoothstep(2.8 - aa, 2.8 + aa, length(vec2(vP.x, ys - 12.0))) : 0.0;
      winC = porthole(vec2(vP.x, ys - 12.0), aa);
    }
    // how far round from the middle of the tiles: the angle runs on smoothly past the back, so its edge is as sharp there as in front
    rd = vec2(vP.x * cos(uRoll) - vP.z * sin(uRoll), vP.x * sin(uRoll) + vP.z * cos(uRoll)) / max(length(vP.xz), 1e-3);
    tp = vec2(atan(rd.x, rd.y) * 6.0, hy) / ${TILE.toFixed(1)};
    float tc = rd.y - cos(TILES * D2R), te = fwidth(tc) * 0.7 + 1e-3;
    metal = max(uSkin, 1.0 - smoothstep(-te, te, tc));
    if (!ff && uInner > 0.5) { col = mix(uInk, uMuted, 0.62); metal = 0.0; } // the lining of the open hatch cap
    #endif
    #if KIND == 2
    metal = uFace > 2.5 ? 1.0 : uFace > 1.5 ? 0.0 : step(vP.z * uFace, 0.0);
    #endif
    // the tile under this point: its shade, the gap round it, whether it has come off; all of it fades out where a tile is too small to draw
    vec3 tile = tileAt(tp);
    float tpx = max(fwidth(tp.x), fwidth(tp.y)), tSee = 1.0 - smoothstep(0.26, 0.52, tpx), tTone = h21(tile.xy * 7.0 + 3.0);
    float tGap = (1.0 - smoothstep(0.035, 0.035 + tpx, tile.z)) * tSee, tGone = step(h21(tile.xy * 3.0 + 41.0), 0.006 * uWear) * tSee;
    float lit = quant(dot(n, uL) * 0.5 + 0.56, 3.0);
    // in flight: the ink side facing the light lifts toward grey, the shaded side stays ink
    vec3 shaded = mix(col, mix(col, uMuted, 0.5), lit);
    col = mix(col, shaded, uShade);
    #if KIND == 0
    // the stern from behind: the nozzle's end face (its own y under -1.05) is not a blank disc but three dark engine mouths in a lighter ring,
    // the ring's rim a step darker so it has an edge on a pale page (uStern; 0: the plain disc). Its outer wall and radius are as they were.
    // (uDecal marks the ship's own nozzle: the booster's bells are drawn with a copy of this material, without it)
    if (uDecal > 0.5 && uStern > 0.0 && vP.y < -1.05) {
      float sr = length(vP.xz), sa = 0.75 * fwidth(sr) + 1e-3;
      float sm = min(min(length(vP.xz - vec2(0.0, ${STERN.at.toFixed(2)})), length(vP.xz - vec2(${(STERN.at * 0.866).toFixed(3)}, ${(-STERN.at * 0.5).toFixed(3)}))), length(vP.xz - vec2(${(-STERN.at * 0.866).toFixed(3)}, ${(-STERN.at * 0.5).toFixed(3)})));
      col = mix(col, mix(uBase, uInk, ${STERN.rimTone.toFixed(2)}), uStern * smoothstep(${STERN.rim.toFixed(2)} - sa, ${STERN.rim.toFixed(2)} + sa, sr));
      col = mix(col, mix(uInk, uMuted, ${STERN.mouthTone.toFixed(2)}), uStern * (1.0 - smoothstep(${STERN.mouth.toFixed(2)} - sa, ${STERN.mouth.toFixed(2)} + sa, sm)));
    }
    #endif
    vec3 R = reflect(-V, n);
    float e = dot(R, Lh);
    #if KIND == 1
    // satin: a broad, soft sheen and a faint lift at the rim
    float sat = smoothstep(0.35, 0.92, e);
    float rim = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 3.0);
    col = mix(col, mix(uMuted, uPaper, 0.3), (sat * 0.3 * mix(1.0, 0.45 + 1.1 * tTone, tSee) + rim * 0.12) * uShade * (1.0 - winM));
    #endif
    #if KIND == 2 || KIND == 4
    // metal: graphite with a soft sheen and a crisp glint that slides across the plate as it turns
    col = mix(uInk, col, 0.3 + 0.7 * uShade);
    float sheen = smoothstep(-0.1, 0.9, e);
    float glint = smoothstep(0.62, 0.98, e);
    col = mix(col, uMuted, 0.2 * sheen * uShade);
    col = mix(col, uPaper, 0.7 * glint * glint * uShade);
    #endif
    #if KIND == 1 || KIND == 2
    // the tiles: each a shade of its own, the gaps between them catching the light (flat near the pad, as the drawn rocket is)
    float tk = mix(0.5, 1.0, uShade);
    col += (uMuted - col) * (tTone - 0.3) * 0.3 * tSee * tk;
    col = mix(col, mix(uMuted, uPaper, 0.2), 0.3 * tGap * tk);
    if (uWear > 0.001) {
      #if KIND == 1
      // the face the porthole is on, seen flat, as the drawing has it
      float lx = rd.x * length(vP.xz), la = 0.5 * fwidth(lx) + 1e-3;
      if (ff && rd.y > 0.0) col = scars(col, vec2(lx, ys), la, uWear, mix(1.0, 0.75 + 0.4 * tTone, tSee) * (1.0 - 0.45 * tGap), uMuted, uPaper);
      #else
      vec4 heat = scorch(clamp((ys - 2.0) / 24.0, 0.0, 1.0), vP.x * 1.3 + 40.0, uWear, uMuted, uPaper);
      col = mix(col, heat.rgb, heat.a * mix(1.0, 0.5 + 0.6 * tTone, tSee) * (1.0 - 0.6 * tGap));
      #endif
      col = mix(col, mix(uPaper, uMuted, 0.45), 0.85 * tGone);
    }
    #if KIND == 1
    col = mix(col, winC, winM);
    col = mix(col, mix(steel(n, V, uL, uInk, uMuted, uPaper, hy, rd, 1.0), winC, winM), metal);
    #else
    col = mix(col, steel(n, V, uL, uInk, uMuted, uPaper, hy, rd, 0.0), metal);
    #endif
    #endif
    #if KIND == 2 || KIND == 4
    col = mix(col, uAcc, clamp(uGlow, 0.0, 1.0) * 0.85);
    #endif
    // behind the planet it is in the planet's shadow: all but its lit window goes dark, and it comes out of it a surface at a time; the heat of a flight home
    ${surface}
    ${smallSurface}
    col = mix(col, uPaper, uFade);
    gl_FragColor = vec4(col, uAlpha);
  }
`;
// (a lamp's white light, uWhite, is a white middle in an ink case, as wide as the pack has it: bare white is lost on a pale page)
const LAMP_FS = /* glsl */ `
  precision highp float;
  uniform vec3 uCol, uInk; uniform float uOpacity, uWhite;
  varying vec3 vN;
  void main() {
    float r = length(normalize(vN).xy);
    vec3 lit = mix(uInk, vec3(1.0), 1.0 - smoothstep(${(relay[0][5] - relayOptics.edge / 2).toFixed(2)}, ${(relay[0][5] + relayOptics.edge / 2).toFixed(2)}, r));
    gl_FragColor = vec4(mix(uCol, lit, uWhite), uOpacity);
  }
`;
const LAMP_VS = /* glsl */ `varying vec3 vN; void main() { vN = normalMatrix * normal; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;

// ---- geometry helpers ----
/** A cambered fin plate (a thin lens): the drawing's swept triangle in (radius, model y), a plump profile that is zero on its edges so the two faces close. */
function finLens(pivotY: number): BufferGeometry {
  const A = [5.7, pivotY - 18], B = [11, pivotY - 27.5], C = [5.7, pivotY - 25.5];
  const N = 8;
  const pos: number[] = [], idx: number[] = [];
  const vid = (i: number, j: number) => { let k = 0; for (let a = 0; a < i; a++) k += N + 1 - a; return k + j; };
  const verts: [number, number, number][] = [];
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N - i; j++) {
    const s = i / N, t = j / N, b2 = 1 - s - t;
    const x = A[0]! + s * (B[0]! - A[0]!) + t * (C[0]! - A[0]!), y = A[1]! + s * (B[1]! - A[1]!) + t * (C[1]! - A[1]!);
    const h = 0.32 * Math.sqrt(Math.max(0, 27 * s * t * b2));
    verts.push([x, y, h]);
  }
  const n = verts.length;
  for (const [x, y, h] of verts) pos.push(x, y, h);
  for (const [x, y, h] of verts) pos.push(x, y, -h);
  for (let i = 0; i < N; i++) for (let j = 0; j < N - i; j++) {
    const a = vid(i, j), b = vid(i + 1, j), c = vid(i, j + 1);
    idx.push(a, b, c); idx.push(n + a, n + c, n + b);
    if (j < N - i - 1) { const d = vid(i + 1, j + 1); idx.push(b, d, c); idx.push(n + b, n + c, n + d); }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The nose profile split at CUT: the points from the cut upward (cut first, apex last), plus the radius at the cut. */
function splitProfile(prof: Vector2[]) {
  const upper: Vector2[] = [];
  let rc = 0;
  for (let i = 0; i < prof.length - 1; i++) {
    const a = prof[i]!, b = prof[i + 1]!;
    if (a.y >= CUT && b.y < CUT) { const t = (a.y - CUT) / (a.y - b.y); rc = lerp(a.x, b.x, t); }
  }
  upper.push(new Vector2(rc, CUT));
  for (let i = prof.length - 1; i >= 0; i--) if (prof[i]!.y > CUT) upper.push(prof[i]!);
  return { upper, rc };
}

const Y = new Vector3(0, 1, 0);

export interface PartsCtx {
  rf: RocketFrame | null;
  pf: PlanetFrame | null;
  /** The flier's group quaternion (billboard, heading, tilt, lean) and the hull's roll about its own axis (rad). */
  quat: Quaternion; spinRoll: number;
  /** The rocket's place: world X, Y and depth rz on its own camera, the perspective factor there, and the world scale of one model unit. */
  X: number; Y: number; rz: number; fz: number; scale: number;
  /** Window px <-> the planet camera's world, at a depth z (the free probe lives in that scene). */
  toWorld(sx: number, sy: number, z: number): Vector3;
  toScreen(w: Vector3): { x: number; y: number };
  /** The strip: its left edge in the window, its size. */
  left: number; cw: number; ch: number; camD: number;
  /** The sceneR group the deployables hang from, for world poses. */
  rocket: Group;
  /** The rocket wants to leave (it is about to land): stow everything now, quickly, and start nothing new. */
  stowReq?: boolean;
  /** The bay as cargo's (the satellites): 1 it is spoken for, so no gear starts; 2 open the hatch and hold it. */
  cargo?: number;
  /** The satellites and their pieces as the planet's scene has them, for the gear to work on (absent: none). */
  sats?: Swarm | null;
}

export interface RocketParts {
  /** Added to the hull's rolling group (hull, fins, nozzle). */
  spinParts: Group;
  /** Added to the rocket group beside it (the deployables: they do not roll with the hull). */
  attached: Group;
  /** Added to the planet's scene (the detached probe). */
  free: Group;
  update(c: PartsCtx): void;
  /** True while the hatch is open or anything attached is out (the rocket must not leave until this is false). A detached probe is its own body and does not count. */
  deployed(): boolean;
  /** The hatch is wide open for cargo: then `mouth` and `nose` (above it, the way out) are the world places of its opening. */
  bayOpen(): boolean;
  mouth: Vector3; nose: Vector3;
  /** The probe's pushes on the ship: how many so far, and the way the last one pushed it on screen (window px, unit). */
  kick: { n: number; x: number; y: number };
  /** How often the ship has got away from the visitor: when that goes up, it looks back. */
  glance(escapes: number): void;
  setPalette(p: Palette): void;
  dispose(): void;
  /** Debug and capture: force a deployable, hold the parked state, or pose the whole thing at given progress. */
  debug: {
    /** 0 rotate, 1-3 force that deployable, -1 never deploy. */
    force: number; forcePark: boolean;
    pose(p: null | { kind: 1 | 2 | 3; hatch?: number; dep?: number; aim?: number; work?: number; iris?: number; armMode?: 'reach' | 'tap'; probeT?: number; recall?: number }): void;
    state(): Record<string, unknown>;
    /** Start the next deploy at once (as if the park had just passed its dwell). */
    rearm(): void;
  };
}

export function createRocketParts(env: { common: string; U: Record<string, IUniform>; RU: Record<string, IUniform>; pal: Palette; pivotY: number }): RocketParts {
  const { pivotY } = env;
  const v3 = (c: [number, number, number]) => new Vector3(c[0], c[1], c[2]);
  const pal = { ...env.pal };
  const fs = fsFor(env.common, pivotY);
  const shared = { uAcc: { value: v3(pal.accent) }, uAp: { value: 1 }, uGlintA: { value: 0 }, uWear: { value: 0 }, uDim: { value: 0 }, uPulse: { value: 0 }, uLook: { value: new Vector3() },
    uHot: { value: new Vector4() }, uSun: { value: new Vector4() }, uSmall: { value: new Vector4() }, uScarIndex: { value: -1 }, uRimGain: { value: 0 }, uStern: { value: 0 },
    uScarAt: { value: Array.from({ length: SCORCH_MAX * SCARS_EACH }, () => new Vector4()) }, uScarAs: { value: Array.from({ length: SCORCH_MAX * SCARS_EACH }, () => new Vector4()) } };
  /** The marks the uniforms hold; written again only for another ship's. */
  let painted = -1, marks: Scar[] = [];
  const paint = (seed: number) => {
    painted = seed;
    (marks = shipScars(seed)).forEach((m, i) => { shared.uScarAt.value[i]!.set(m.x - 12, m.top, m.bottom, m.half); shared.uScarAs.value[i]!.set(m.lean, m.waist, m.tone === 'ash' ? 1 : 0, m.alpha); });
  };
  const ownRU = { ...env.RU, uShade: { value: 1 }, uFade: { value: 0 } };
  const baseColors: { m: ShaderMaterial; f: (p: Palette) => Vector3 }[] = [];
  const mats: ShaderMaterial[] = [];
  const graphite = (p: Palette) => v3(p.ink).lerp(v3(p.muted), 0.38);
  const metal = (p: Palette) => v3(p.ink).lerp(v3(p.muted), 0.55);
  const mk = (kind: number, f: (p: Palette) => Vector3, opt: { own?: boolean; decal?: number; inner?: number; face?: number; lift?: number } = {}) => {
    const m = new ShaderMaterial({
      vertexShader: VS, fragmentShader: fs, side: DoubleSide, defines: { KIND: kind },
      uniforms: { ...env.U, ...(opt.own ? ownRU : env.RU), ...shared, uBase: { value: f(pal) }, uDecal: { value: opt.decal ?? 0 }, uAlpha: { value: 1 }, uGlow: { value: 0 }, uSkin: { value: 0 }, uRoll: { value: 0 }, uFace: { value: opt.face ?? 2 }, uInner: { value: opt.inner ?? 0 }, uLift: { value: opt.lift ?? 0 }, uCatch: { value: 0 } },
    });
    baseColors.push({ m, f }); mats.push(m);
    return m;
  };
  const hullMat = mk(1, (p) => v3(p.ink), { decal: 1, inner: 1 });
  const capMat = mk(1, (p) => v3(p.ink), { inner: 1, lift: CUT });
  const finMats = [2, 1, 3, -1].map((face) => mk(2, graphite, { face }));
  const nozzleMat = mk(0, (p) => v3(p.muted), { decal: 1 });
  const metalMat = mk(4, metal);
  const freeMat = mk(4, metal, { own: true });
  const lampMat = () => {
    const m = new ShaderMaterial({ vertexShader: LAMP_VS, fragmentShader: LAMP_FS, transparent: true, uniforms: { uCol: { value: v3(pal.accent) }, uInk: { value: v3(pal.ink) }, uOpacity: { value: 1 }, uWhite: { value: 0 } } });
    mats.push(m); return m;
  };
  const lamp = lampMat(), freeLamp = lampMat();
  const geos: BufferGeometry[] = [];
  const g = <T extends BufferGeometry>(x: T) => { geos.push(x); return x; };

  // ---- the hull: lathe below the cut, one hinged cap above it, a bay floor, the nozzle, four fins ----
  const prof = noseProfile();
  const { upper, rc } = splitProfile(prof);
  const bodyPts: Vector2[] = [new Vector2(0, pivotY - 26), new Vector2(6, pivotY - 26), new Vector2(6, -4.4)];
  for (let i = prof.length - 1; i >= 0; i--) if (prof[i]!.y < CUT && prof[i]!.y > -4.4) bodyPts.push(prof[i]!);
  bodyPts.push(new Vector2(rc, CUT));
  const spinParts = new Group();
  const attached = new Group();
  spinParts.add(new Mesh(g(new LatheGeometry(bodyPts, 64)), hullMat));
  // one rounded cap on a hinge at the cut's rim: it swings back to one side like a fairing door (the side is picked at each deploy, away from the planet)
  const cap = new Group();
  const capMesh = new Mesh(g(new LatheGeometry(upper, 48).translate(0, -CUT, 0)), capMat);
  cap.add(capMesh);
  attached.add(cap);   // not in the rolling group: the door always swings sideways on screen, whatever the hull's roll
  let capSide = -1;
  const setCapSide = (sd: number) => { capSide = sd; cap.position.set(sd * rc, CUT, 0); capMesh.position.x = -sd * rc; knuckle.position.set(sd * rc, CUT, 0); };
  const knuckle = new Mesh(g(new CylinderGeometry(0.42, 0.42, 1.6, 12).rotateX(Math.PI / 2)), nozzleMat);
  attached.add(knuckle);
  setCapSide(-1);
  const rBay = (() => { let r = 5; for (let i = 0; i < prof.length - 1; i++) if (prof[i]!.y >= BAY_FLOOR && prof[i + 1]!.y < BAY_FLOOR) r = lerp(prof[i]!.x, prof[i + 1]!.x, (prof[i]!.y - BAY_FLOOR) / (prof[i]!.y - prof[i + 1]!.y)); return r - 0.1; })();
  const floor = new Mesh(g(new CircleGeometry(rBay, 24)), capMat);
  floor.rotation.x = -Math.PI / 2; floor.position.y = BAY_FLOOR;
  spinParts.add(floor);
  const nozzle = new Mesh(g(new CylinderGeometry(3.5, 3.5, 2.2, 40)), nozzleMat);
  nozzle.position.y = pivotY - 27.1;
  spinParts.add(nozzle);
  const finGeo = g(finLens(pivotY));
  const fins: Mesh[] = finMats.map((m, k) => { const f = new Mesh(finGeo, m); f.rotation.y = (k * Math.PI) / 2 - Math.PI / 2; spinParts.add(f); return f; });

  // ---- the deployables, rooted in the bay (they do not roll with the hull): nothing is visible until it clears the hatch's near lip ----
  const root = new Group();
  root.position.y = CUT;
  root.scale.setScalar(DEP_SCALE);
  attached.add(root);
  const cyl = (r: number, mat: ShaderMaterial, h = 1) => { const m = new Mesh(g(new CylinderGeometry(r, r, h, 14)), mat); return m; };
  const ball = (r: number, mat: ShaderMaterial) => new Mesh(g(new SphereGeometry(r, 14, 10)), mat);
  const FLOOR_Y = -3;
  // antenna: stalk -> gimbal -> six petals that bloom into a dish, a feed horn with a lamp
  const antenna = new Group();
  const stalk = cyl(0.28, metalMat); antenna.add(stalk);
  const gimbal = new Group(); antenna.add(gimbal);
  const hub = cyl(0.55, metalMat, 0.5); gimbal.add(hub);
  const petalShape = (() => {
    const geo = new BufferGeometry();
    const w0 = 0.35, w1 = 1.5, L = 3.6;
    geo.setAttribute('position', new Float32BufferAttribute([0, 0, -w0, L, 0, -w1, L, 0, w1, 0, 0, -w0, L, 0, w1, 0, 0, w0], 3));
    geo.setAttribute('normal', new Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    return g(geo);
  })();
  const folds: Group[] = [];
  for (let k = 0; k < 6; k++) {
    const az = new Group(); az.rotation.y = (k * Math.PI) / 3;
    const fold = new Group(); fold.position.x = 0.5;
    fold.add(new Mesh(petalShape, metalMat));
    az.add(fold); gimbal.add(az); folds.push(fold);
  }
  const horn = cyl(0.12, metalMat); gimbal.add(horn);
  const hornLamp = new Mesh(g(new SphereGeometry(0.42, 10, 8)), lamp); gimbal.add(hornLamp);
  const STALK = 7;
  root.add(antenna);

  // probe: a small body with two wings and a lamp, on a pylon; the same model is the free probe in the planet's scene
  const probeModel = (mat: ShaderMaterial, lampM: ShaderMaterial) => {
    const grp = new Group();
    grp.add(new Mesh(g(new CylinderGeometry(1.15, 1.35, 2.2, 16)), mat));
    const dome = new Mesh(g(new SphereGeometry(1.15, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), mat); dome.position.y = 1.1; grp.add(dome);
    const lampM2 = new Mesh(g(new SphereGeometry(0.34, 10, 8)), lampM); lampM2.position.set(0, 0.3, 1.2); grp.add(lampM2);
    const mast = cyl(0.1, mat, 1.6); mast.position.y = 2.6; grp.add(mast);
    const mastTip = new Mesh(g(new SphereGeometry(0.22, 8, 6)), lampM); mastTip.position.y = 3.45; grp.add(mastTip);
    const wings: Group[] = [];
    for (const s of [1, -1]) {
      const w = new Group(); w.position.set(s * 1.3, 0, 0);
      const panel = new Mesh(g(new BoxGeometry(2.7, 1.5, 0.09)), mat); panel.position.x = s * 1.35; w.add(panel);
      grp.add(w); wings.push(w);
    }
    return { grp, wings, lampM2, mastTip };
  };
  const pylonG = new Group(); root.add(pylonG);
  const pylon = cyl(0.3, metalMat); pylonG.add(pylon);
  const cradle = probeModel(metalMat, lamp); pylonG.add(cradle.grp);
  const free = new Group();
  const fp = probeModel(freeMat, freeLamp); free.add(fp.grp);
  free.visible = false;

  // arm: shoulder on the hatch rim, upper arm, forearm with a claw, three joints
  const armPlane = new Group(); root.add(armPlane);
  const armBase = new Group(); armPlane.add(armBase);
  const upperM = cyl(0.42, metalMat), foreM = cyl(0.36, metalMat);
  const j0 = ball(0.7, metalMat), j1 = ball(0.62, metalMat), j2 = ball(0.5, metalMat);
  const claw = new Group();
  const prongs = [1, -1].map((s) => { const p = new Mesh(g(new BoxGeometry(0.16, 1.5, 0.3)), metalMat); p.position.set(s * 0.32, 0.75, 0); claw.add(p); return p; });
  armBase.add(upperM, foreM, j0, j1, j2, claw);
  const SH_X = 1.8, SH_Y = 1, L1 = 9.5, L2 = 9.5;
  antenna.visible = false; pylonG.visible = false; armPlane.visible = false;

  // ---- state ----
  let kind: 0 | 1 | 2 | 3 = 0;
  let stage = 0;                       // 0 idle, 1 opening, 2 deploying, 3 working, 4 retracting, 5 closing
  let hatchK = 0, depK = 0, aimK = 0, workT = 0, pylonK = 0, wingK = 0, freeBase = 1;
  /** How long the hatch has stood fully open with the gear still in, s. */
  let holdT = 0;
  // Out of the planet's shadow (core/wear): its clock is the flight's, so a slowed flight shows it slowed. The fin whose edge catches the light first is
  // picked as it starts (-1: none yet). The two passing things: each one's last strength and whether it was growing, which says where along the hull it is.
  const sun = createSun();
  let sunAt = -1, catchFin = -1, glintWas = 0, glintUp = true, cloudWas = 0, cloudUp = true;
  let parkT = 0, lostT = 0, parkedNow = false, doneThisPark = false, idleT = 0, fast = false;
  /** The hatch is open, or closing, for cargo (never while the gear has it). */
  let bay = false;
  const mouth = new Vector3(), nose = new Vector3();
  let rot = Math.floor(Math.random() * 3);
  let apBase = IRIS_REST, blinkT = -1, nextBlink = rand(3, 6), last = -1;
  let armMode: 'reach' | 'tap' | 'look' | 'salvage' = 'reach', armAz = 0, armFin = 0, armPhase = 0;
  const armTgt = new Vector2(8, 0), aimDir = new Vector3(0.8, 0.5, -0.3).normalize(), aimSm = new Vector3(0, 1, 0);
  let moonPick = -1;
  // probe: 'cradle' (on the pylon) / 'free' / 'recall' / 'left' (the rocket went on without it)
  let probe: 'cradle' | 'free' | 'recall' | 'left' = 'cradle';
  const pP = new Vector3(), pV = new Vector3(), pQ = new Quaternion(), pStart = new Vector3();
  let pT = 0, recallT = 0, leftT = 0, pPh = rand(0, 6.28), pQa = 0;
  let frozen = false, apOverride = -1;
  // The push from the probe and the look back: how long each has run (s; -1: not on).
  const kick = { n: 0, x: 0, y: 1 };
  let kickT = -1, kickPx = 0, glanceT = -1, glanceDue = -1, escapesSeen = -1;
  /** The porthole's start at an alarm: ms since the alarm began (-1: none running), and the alarm as it was a frame ago. */
  let startT = -1, alarmWas = 0;
  let reduced = false, mq: MediaQueryList | null = null;
  try { mq = orGrounded(window.matchMedia('(prefers-reduced-motion: reduce)')); reduced = mq.matches; } catch { /* no matchMedia */ }
  const onMq = () => { reduced = !!mq?.matches; };
  mq?.addEventListener?.('change', onMq);
  let lastCtx: PartsCtx | null = null;
  // The jobs. What the flight asked for and the gear has taken up (core/state gear: 0 none, 1 the relay, 2 the salvage), and whether this time out has a look through the porthole.
  let job: 0 | 1 | 2 = 0, look = false, lookK = 0;
  // The dish: the satellite it follows (-1: none, it watches the planet), s since it took that up, s since it let it go (-1: it has it), how far home it has come (0 to 1),
  // how much of its slow scan is left, and s to its next search. The relay: whether one is still to come this time out, whether the horn's lamp is held steady for it,
  // when its lights began (the dish's work clock, s; -1: not yet), its two satellites, the horn's white.
  let dishSat = -1, slewT = 0, goneT = -1, homeK = 0, scanK = 1, seekT = 0, relayJob = false, steady = false, relayT0 = -1, relayA = -1, relayB = -1, lampWhite = 0;
  // The probe's trip: on, to which moon, how long it has been away (ms, a clock that stands while it waits at the moon) and how long it has waited there, s;
  // and whether it is still in its cradle, raised, waiting for a moon to come where it can be gone to. The moons a frame ago and how they go (px/s), and when that was, s.
  // The arm: the satellite it reaches toward and the wear mark it looks over (-1: none), and where on that mark the claw is to be, in the arm's terms.
  let tripOn = false, tripSeek = false, tripMoon = -1, tripMs = 0, tripWait = 0, moonT = -1, armSat = -1, scar = -1, scarAz = 0, scarX = 0, scarY = 0;
  // The salvage: which side of the nose the panel passes (1: its right on screen) and whether it is to pass out of reach; s since the hatch began to open and since it
  // was given up (-1: it has not been); the panel: 0 on its way, 1 gripped, 2 missed, 3 let go into the hatch. Its pass, in the ship's own frame on screen (to the
  // right of the nose, the way the nose points, toward the eye): from `p0` at `v0` to `p1` at `v1`, and where it is now (`u`), in the ship's drawing's units; and where it is and how fast, px and px/s. Where the claw
  // gripped it and where it let it go, in the arm's terms; the ship's turn toward it now, deg, what that was when it gave up, the ship's heading at the grip, and how far the claw was open when it gave up.
  const moonWas = new Float32Array(3 * MOONS), moonV = new Float32Array(3 * MOONS);
  const sv = { side: 1, miss: false, t: 0, quit: -1, held: 0 as 0 | 1 | 2 | 3, p0: new Vector3(), v0: new Vector3(), p1: new Vector3(), v1: new Vector3(), u: new Vector3(), at: new Vector3(), vel: new Vector3(), gx: 0, gy: 0, gaz: 0, rx: 0, ry: 0, head: 0, head0: 0, rollAt: 0, open: 0 };
  // Scratch for the jobs: a place as the window has it (x, y px; z its depth in the planet's scene), a moon there, a place the swarm has, a window place; what the
  // gear has in view this frame, for the porthole's look; the offered panel from the ship in the ship's own frame and how fast it passes, for how long it has been
  // followed and when last (s); and this frame's step, s.
  const here = new Vector3(), moonW = { x: 0, y: 0, z: 0, r: 0 }, spot: Point = { x: 0, y: 0, z: 0 }, win = { x: 0, y: 0 }, eye = { on: false, x: 0, y: 0 };
  const rel = new Vector3(), relV = new Vector3();
  let relFor = 0, relAt = -1, frameDt = 0;

  const readDeploy = () => {
    let n = 0;
    try { n = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rocket-deploy')) || 0; } catch { /* ignore */ }
    return n;
  };
  const pick = (): 1 | 2 | 3 => {
    const f = gear.force || debug.force || readDeploy();
    gear.force = 0;
    if (f >= 1 && f <= 3) return f as 1 | 2 | 3;
    rot = (rot + 1) % 3;
    return (rot + 1) as 1 | 2 | 3;
  };

  const tmpA = new Vector3(), tmpB = new Vector3(), tmpC = new Vector3(), qInv = new Quaternion(), tmpQ = new Quaternion(), tmpQ2 = new Quaternion();
  const placeSeg = (m: Mesh, ax: number, ay: number, bx: number, by: number) => {
    const dx = bx - ax, dy = by - ay, len = Math.max(1e-3, Math.hypot(dx, dy));
    m.position.set((ax + bx) / 2, (ay + by) / 2, 0);
    m.scale.set(1, len, 1);
    m.rotation.set(0, 0, -Math.atan2(dx, dy));
  };

  /** Where the planet, or a moon, is from the rocket in the rocket's own frame: mostly the screen-plane direction (the planet sits behind it, so a true direction would point into the screen). */
  const aimAt = (c: PartsCtx, moon: number, out: Vector3) => {
    const rf = c.rf, pf = c.pf;
    if (!rf || !pf) { out.set(0.8, 0.55, -0.25).normalize(); return out; }
    let tx = pf.cx, ty = pf.cy;
    const s = moon >= 0 ? pf.moons[moon] : null;
    if (s && pf.moonsOn) { const f = pf.camD / (pf.camD - (pf.zp + s.z)); tx = pf.cx + s.x * f; ty = pf.cy + s.y * f; }
    let ex = tx - rf.x, ey = -(ty - rf.y);
    const l = Math.hypot(ex, ey);
    if (l < 4) { ex = 0.8; ey = 0.55; } else { ex /= l; ey /= l; }
    out.set(ex * 0.94, ey * 0.94, -0.34).normalize();
    qInv.copy(c.quat).invert();
    return out.applyQuaternion(qInv);
  };

  const setKindVisible = () => { antenna.visible = kind === 1; pylonG.visible = kind === 2; armPlane.visible = kind === 3; };

  // ---- the jobs: what there is to work on, and where it is ----
  /** Nothing here looks for work or draws a chance under a frame-exact trace, with motion reduced, or switched off: the gear then moves as it always did. */
  const traced = typeof window !== 'undefined' && '__trace' in window;
  const jobsOn = () => gear.jobs > 0 && !reduced && !traced;
  /** The job the flight asked for has ended: 1 it came off, 2 it did not. */
  const endJob = (how: 1 | 2) => { if (job) { gear.did = how; job = 0; } };
  /** No light of a relay is left on. */
  const quiet = () => { lampWhite = 0; relayT0 = -1; shared.uPulse.value = 0; gear.lit = -1; gear.white = 0; };
  const watch = (x: number, y: number) => { eye.on = true; eye.x = x; eye.y = y; };
  /**
   * A place the swarm has (px from the planet's middle) as the window has it: `here` gets its x and y, window px, and its depth in the planet's scene. True when it
   * is in plain view: not behind the planet's disc, inside the strip, and nothing being gathered in.
   */
  const seen = (c: PartsCtx, b: Point) => {
    const pf = c.pf, sw = c.sats;
    if (!pf || !sw || !(sw.r > 0) || (pf.gather ?? 0) > 0) return false;
    const m = (pf.Rw * c.camD) / (c.camD - pf.zp) / sw.r;
    here.set(pf.cx + b.x * m, pf.cy + b.y * m, pf.zp + (b.z * pf.Rw) / sw.r);
    return (b.z >= 0 || Math.hypot(b.x, b.y) >= sw.r) && here.x > c.left + 24 && here.x < c.left + c.cw - 20 && here.y > 40 && here.y < c.ch - 40;
  };
  /** A place in the planet's scene as the window has it, px, into `win` (nothing is made). */
  const toWindow = (c: PartsCtx, w: Vector3) => {
    const wx = w.x, wy = w.y, f = c.camD / (c.camD - w.z), o = c.toWorld(0, 0, w.z);
    win.x = (wx - o.x) * f; win.y = -(wy - o.y) * f;
  };
  /**
   * The way from the ship to a place on screen (window px, and its depth in the planet's scene), in the rocket's own frame: `out`, a unit vector, from the point
   * `up` of its drawing's units along its nose. Returns how far off that is on screen, px. The depth counts for little: the dish and the arm work across the page.
   */
  const bearing = (c: PartsCtx, sx: number, sy: number, z: number, up: number, out: Vector3) => {
    const rf = c.rf!, a = rf.a * RAD, px = c.scale * c.fz;
    const ex = sx - (rf.x + Math.sin(a) * up * px), ey = rf.y - Math.cos(a) * up * px - sy, d = Math.hypot(ex, ey);
    out.set(ex, ey, clamp(z - c.rz, -0.6 * d, 0.35 * d)).normalize().applyQuaternion(qInv.copy(c.quat).invert());
    return d;
  };
  /** Whether the dish could go on following satellite `i` a few seconds: it stays in plain view, and the ship does not come too near it. */
  const keeps = (c: PartsCtx, i: number) => {
    const rf = c.rf!, sw = c.sats!;
    if (!seen(c, ahead(sw, i, DISH_SOON, spot)) || Math.hypot(here.x - rf.x - rf.vx * DISH_SOON, here.y - rf.y - rf.vy * DISH_SOON) < DISH_CLEAR) return false;
    return seen(c, ahead(sw, i, DISH_KEEP, spot));
  };
  /**
   * The satellite nearest the ship that is well out of the hatch and in plain view (-1: none). `forDish`: only one the dish can turn to, not too near and not
   * below its rim. `besides`: not that one, nor one within RELAY_APART px of it on screen.
   */
  const pickSat = (c: PartsCtx, forDish: boolean, besides = -1) => {
    const sw = c.sats, rf = c.rf;
    if (!sw || !rf) return -1;
    let ox = 0, oy = 0, best = -1, near = Infinity;
    if (besides >= 0) { if (!sw.sats[besides]!.live || !seen(c, sw.sats[besides]!)) return -1; ox = here.x; oy = here.y; }
    for (let i = 0; i < sw.sats.length; i++) {
      const b = sw.sats[i]!;
      if (!b.live || i === besides || b.age * 1000 < dish.matureMs || !seen(c, b)) continue;
      const d = Math.hypot(here.x - rf.x, here.y - rf.y);
      if (d >= near || (besides >= 0 && Math.hypot(here.x - ox, here.y - oy) < RELAY_APART)) continue;
      if (forDish && (bearing(c, here.x, here.y, here.z, DISH_TOP, tmpC) < dish.minRangePx || tmpC.y < dish.minLocalY)) continue;
      if (forDish && workT < DISH_CHOOSY && !keeps(c, i)) continue;
      near = d; best = i;
    }
    return best;
  };
  /** Turn `aimDir` to satellite `i`. False, and its last bearing is kept, when it is gone, behind the planet or out of the dish's reach. */
  const lock = (c: PartsCtx, i: number) => {
    const sw = c.sats;
    if (i < 0 || !sw || !c.rf || !sw.sats[i]!.live || !seen(c, sw.sats[i]!)) return false;
    if (bearing(c, here.x, here.y, here.z, DISH_TOP, tmpC) < dish.minRangePx || tmpC.y < dish.minLocalY) return false;
    aimDir.copy(tmpC);
    return true;
  };
  /** Whether satellite `i` is still in plain view `secs` on. */
  const stays = (c: PartsCtx, i: number, secs: number) => !!c.sats && seen(c, ahead(c.sats, i, secs, spot));
  /**
   * Moon `i` as the window has it: `moonW` gets its middle and radius, px, and the depth a probe stands at beside it (never behind the planet). False when it is not
   * there to go to: none, one broken or being gathered in, hidden behind the planet, or out of the strip.
   */
  const moonAt = (c: PartsCtx, i: number) => {
    const pf = c.pf, s = pf && pf.moonsOn && !pf.fx && !(pf.gather ?? 0) ? pf.moons[i] : null;
    return !!s && s.r > 0 && moonSeen(c, s.x, s.y, s.z, s.r);
  };
  /** The same of a moon of radius `r` at a place about the planet's middle (the planet's own px): `moonW` is set whether it is in plain view there or not. */
  const moonSeen = (c: PartsCtx, x: number, y: number, z: number, r: number) => {
    const pf = c.pf!, f = pf.camD / (pf.camD - (pf.zp + z));
    moonW.x = pf.cx + x * f; moonW.y = pf.cy + y * f; moonW.r = r * f; moonW.z = pf.zp + Math.max(z, 20);
    return !(z < 0 && Math.hypot(x, y) < pf.Rw + r) && moonW.x > c.left + 20 && moonW.x < c.left + c.cw - 12 && moonW.y > 30 && moonW.y < c.ch - 30;
  };
  /** How the moons go, from where they were a frame ago (a long frame tells nothing: what was known is kept). */
  const trackMoons = (c: PartsCtx, now: number) => {
    const pf = c.pf;
    if (!pf) { moonT = -1; return; }
    const h = now - moonT, known = moonT >= 0 && h > 0 && h < 0.1;
    for (let i = 0; i < pf.moons.length && i < MOONS; i++) {
      const m = pf.moons[i]!, j = 3 * i;
      if (known) { moonV[j] = (m.x - moonWas[j]!) / h; moonV[j + 1] = (m.y - moonWas[j + 1]!) / h; moonV[j + 2] = (m.z - moonWas[j + 2]!) / h; }
      else if (moonT < 0) moonV[j] = moonV[j + 1] = moonV[j + 2] = 0;
      moonWas[j] = m.x; moonWas[j + 1] = m.y; moonWas[j + 2] = m.z;
    }
    moonT = now;
  };
  /** Whether moon `i` will be in plain view at each of the times a trip needs it (it goes round the planet's middle in a circle, as fast as it goes now). */
  const moonStays = (c: PartsCtx, i: number) => {
    const m = c.pf!.moons[i]!, j = 3 * i, vx = i < MOONS ? moonV[j] : 0, vy = i < MOONS ? moonV[j + 1] : 0, vz = i < MOONS ? moonV[j + 2] : 0;
    const d = Math.hypot(m.x, m.y, m.z), w = d > 0 ? Math.hypot(vx!, vy!, vz!) / d : 0;
    if (!(w > 1e-4)) return true;
    for (const t of TRIP_SEES) { const co = Math.cos(w * t), si = Math.sin(w * t) / w; if (!moonSeen(c, m.x * co + vx! * si, m.y * co + vy! * si, m.z * co + vz! * si, m.r)) return false; }
    return true;
  };
  /** The moon to go to: the nearest whose way there, from the raised cradle to a stand beside it, is neither too short nor too long, and that stays in view (-1: none). */
  const pickMoon = (c: PartsCtx) => {
    if (!c.pf || !c.rf) return -1;
    toWindow(c, slotWorld(c, tmpB, trip.cradleY));
    const sx = win.x, sy = win.y;
    let best = -1, near = Infinity;
    for (let i = 0; i < c.pf.moons.length; i++) {
      if (!moonAt(c, i)) continue;
      const leg = Math.hypot(moonW.x - sx, moonW.y - sy) - moonW.r - trip.clearPx;
      if (leg >= trip.minLegPx && leg <= TRIP_LEG && leg < near && moonStays(c, i)) { near = leg; best = i; }
    }
    return best;
  };
  /** Where wear mark `i` is, `k` of the way along it, in the arm's terms: the turn of the arm's plane to it, and the claw's place just off the hull there. */
  const scarAt = (c: PartsCtx, i: number, k: number) => {
    const m = marks[i]!, y = pivotY - (m.top + k * (m.bottom - m.top)), R = hullRadius(y);
    scarAz = inspectionAz(clamp(m.x - 12 + m.lean * (k - 0.5), -0.96 * R, 0.96 * R), R, c.spinRoll);
    scarX = (R + CLAW_OFF) / DEP_SCALE; scarY = (y - CUT) / DEP_SCALE;
  };
  /** That place faces the eye, below the hatch and within the arm's reach. */
  const scarFaces = (c: PartsCtx) => tmpC.set(Math.cos(scarAz), 0, -Math.sin(scarAz)).applyQuaternion(c.quat).z > 0.3 && scarY < -1 && Math.hypot(scarX - SH_X, scarY - SH_Y) < L1 + L2 - 1;
  /** The first wear mark the hull shows that the arm can look over from end to end (-1: none). */
  const pickScar = (c: PartsCtx) => {
    const wear = c.rf?.wear ?? 0;
    for (let i = 0; i < marks.length && wear > Math.floor(i / SCARS_EACH); i++) {
      scarAt(c, i, inspection[0][4]);
      if (!scarFaces(c)) continue;
      scarAt(c, i, inspection[inspection.length - 1]![4]);
      if (scarFaces(c)) return i;
    }
    return -1;
  };

  // ---- the salvage ----
  /**
   * Where the panel is to pass for the claw to close on it, in the ship's own frame on screen (`out`: px to the right of its nose, px the way its nose points, px
   * toward the eye), on side `side` of a ship turned toward it as it will be by then. `miss`: just out of the arm's reach instead.
   */
  const passPoint = (c: PartsCtx, side: number, miss: boolean, out: Vector3) => {
    const h = side * salvage.keys[1][1] * RAD, X = (miss ? PASS_OUT : PASS_X) * DEP_SCALE, x = side * X * Math.cos(PASS_AZ), y = CUT + PASS_Y * DEP_SCALE, px = c.scale * c.fz;
    return out.set((x * Math.cos(h) + y * Math.sin(h)) * px, (y * Math.cos(h) - x * Math.sin(h)) * px, X * Math.sin(PASS_AZ) * c.scale);
  };
  /** Put the panel where the salvage has it, for the planet's scene to draw (core/state gear.panel). */
  const panelOut = (c: PartsCtx) => {
    const rf = c.rf!, a = rf.a * RAD, cs = Math.cos(a), sn = Math.sin(a), gp = gear.panel;
    const w = c.toWorld(rf.x + sv.at.x * cs + sv.at.y * sn, rf.y + sv.at.x * sn - sv.at.y * cs, c.rz + sv.at.z);
    gp.wx = w.x; gp.wy = w.y; gp.wz = w.z;
    toWindow(c, w);
    watch(win.x, win.y);
  };
  /** The other way: where the claw has carried the panel, as the ship's own frame has it, and how fast that goes. */
  const panelIn = (c: PartsCtx) => {
    const rf = c.rf!, a = rf.a * RAD, cs = Math.cos(a), sn = Math.sin(a), gp = gear.panel;
    toWindow(c, tmpB.set(gp.wx, gp.wy, gp.wz));
    const du = win.x - rf.x, dv = win.y - rf.y, u = du * cs + dv * sn, v = du * sn - dv * cs, w = gp.wz - c.rz;
    if (frameDt > 0) sv.vel.set((u - sv.at.x) / frameDt, (v - sv.at.y) / frameDt, (w - sv.at.z) / frameDt);
    sv.at.set(u, v, w);
    watch(win.x, win.y);
  };
  /** Give the panel back to the swarm where it is, going from the ship as it was (flight/sats makes it a piece again). With nowhere to give it back to, it is gone. */
  const handBack = (c: PartsCtx) => {
    const gp = gear.panel, pf = c.pf, sw = c.sats, rf = c.rf;
    if (gp.on !== 2) return;
    if (!pf || !sw || !rf || !(sw.r > 0)) { gp.on = 0; return; }
    const m = (pf.Rw * c.camD) / (c.camD - pf.zp) / sw.r, a = rf.a * RAD, cs = Math.cos(a), sn = Math.sin(a);
    toWindow(c, tmpB.set(gp.wx, gp.wy, gp.wz));
    gp.x = (win.x - pf.cx) / m; gp.y = (win.y - pf.cy) / m; gp.z = ((gp.wz - pf.zp) * sw.r) / pf.Rw;
    gp.vx = (sv.vel.x * cs + sv.vel.y * sn) / m; gp.vy = (sv.vel.x * sn - sv.vel.y * cs) / m; gp.vz = (sv.vel.z * sw.r) / pf.Rw;
    gp.on = 3;
  };
  /**
   * Whether the panel the flight offers can be gone after now: it is in plain view, has been followed a moment, and passes slowly within reach of the place the
   * claw would close on it. A check's staged panel always can.
   */
  const salvageReady = (c: PartsCtx, now: number) => {
    const gp = gear.panel, rf = c.rf;
    if (gp.on !== 1 || !rf || !c.pf || !c.sats) return false;
    if (gear.staged) return true;
    if (!seen(c, gp)) { relFor = 0; return false; }
    const a = rf.a * RAD, cs = Math.cos(a), sn = Math.sin(a), du = here.x - rf.x, dv = here.y - rf.y, u = du * cs + dv * sn, v = du * sn - dv * cs, w = here.z - c.rz, h = now - relAt;
    relAt = now;
    if (relFor > 0 && h > 0 && h < 0.1) { const k = 1 - Math.exp(-h / 0.25); relV.x += ((u - rel.x) / h - relV.x) * k; relV.y += ((v - rel.y) / h - relV.y) * k; relV.z += ((w - rel.z) / h - relV.z) * k; relFor += h; }
    else { relV.set(0, 0, 0); relFor = 1e-3; }
    rel.set(u, v, w);
    const d = rel.distanceTo(passPoint(c, u >= 0 ? 1 : -1, false, tmpC));
    return relFor > 0.4 && d >= PASS_NEAR && d <= PASS_REACH && relV.length() <= PASS_FAST;
  };
  /** What the flight asks for that can start now: 0 nothing, 1 the relay (two satellites well out of the hatch), 2 the salvage. */
  const wanted = (c: PartsCtx, now: number): 0 | 1 | 2 => {
    if (!gear.ask || !jobsOn()) return 0;
    if (gear.ask === 2) return salvageReady(c, now) ? 2 : 0;
    let n = 0;
    if (c.sats) for (const b of c.sats.sats) if (b.live && b.age * 1000 >= dish.matureMs) n++;
    return n >= 2 ? 1 : 0;
  };
  /**
   * The salvage begins: from here the ship has the panel, not the swarm. Its pass is set once, in the ship's own frame: from where it is and as it goes (a check's
   * staged panel: from behind, along the hull), on a slow curve to the place the claw will close, which it passes going along the hull. Whether the claw is to
   * close on it is drawn here too (or set by the check).
   */
  const beginSalvage = (c: PartsCtx) => {
    const rf = c.rf!, pf = c.pf, gp = gear.panel, a = rf.a * RAD;
    armMode = 'salvage';
    sv.miss = gear.fate ? gear.fate === 2 : Math.random() * 100 < gear.miss;
    sv.t = 0; sv.quit = -1; sv.held = 0; sv.head = 0;
    // (a staged panel comes by on the side away from the planet)
    sv.side = gear.staged ? (pf && (pf.cx - rf.x) * Math.cos(a) + (pf.cy - rf.y) * Math.sin(a) > 0 ? -1 : 1) : rel.x >= 0 ? 1 : -1;
    passPoint(c, sv.side, sv.miss, sv.p1);
    if (gear.staged) { sv.v1.set(0, STAGED_V, 0); sv.v0.copy(sv.v1); sv.p0.set(sv.p1.x + sv.side * STAGED_OFF, sv.p1.y - STAGED_V * T_GRIP, sv.p1.z); }
    else {
      sv.p0.copy(rel); sv.v0.copy(relV);
      const sp = clamp(sv.p0.distanceTo(sv.p1) / T_GRIP, PASS_SLOW, PASS_QUICK);
      sv.v1.set(sv.side * 0.2 * sp, (sv.p1.y >= sv.p0.y ? 1 : -1) * sp, 0);
    }
    sv.at.copy(sv.p0); sv.vel.copy(sv.v0);
    // (kept in the ship's own units from here: the ship comes nearer the eye or goes further off as it goes round, and the pass keeps its place beside it)
    const px = c.scale * c.fz;
    sv.p0.set(sv.p0.x / px, sv.p0.y / px, sv.p0.z / c.scale); sv.v0.set(sv.v0.x / px, sv.v0.y / px, sv.v0.z / c.scale);
    sv.p1.set(sv.p1.x / px, sv.p1.y / px, sv.p1.z / c.scale); sv.v1.set(sv.v1.x / px, sv.v1.y / px, sv.v1.z / c.scale);
    sv.u.copy(sv.p0);
    gp.on = 2; gp.roll = 0; gear.staged = false; gear.fate = 0;
    setCapSide(-sv.side);   // (the door swings to the other side, out of the arm's way)
    armAz = sv.side > 0 ? -PASS_AZ : Math.PI + PASS_AZ; armTgt.set(salvage.standbyX, salvage.standbyY);
    panelOut(c);
  };
  /**
   * Whatever job is on is dropped at once (the ship is leaving, or all of it is being put away): no light is left on, the probe's trip is over, and a panel on its
   * way or in the claw is let go where it is, the claw opening as the arm folds. A panel already let go into the hatch counts as in.
   */
  const leave = (c: PartsCtx) => {
    quiet(); tripOn = tripSeek = false; dishSat = -1; relayJob = false;
    if (kind === 3 && armMode === 'salvage' && sv.quit < 0) {
      sv.quit = 0; sv.head0 = sv.head;
      if (gear.panel.on === 2) {
        if (sv.held === 3) { gear.panel.on = 0; endJob(1); }
        else { if (sv.held === 1) sv.vel.set(sv.side * DROP_V, 0, 0); handBack(c); }
      }
    }
    endJob(2);
  };
  /** A frame of the salvage: its clock, the ship's turn toward the panel, the panel's own pass while the claw has not got it, and its end. */
  const stepSalvage = (c: PartsCtx, dt: number) => {
    const gp = gear.panel;
    if (sv.quit >= 0) { sv.quit += dt; sv.head = sv.head0 * debrisAt(abandon, sv.quit * 1000, 1); return; }
    // (the flight has taken the panel away: there is nothing to reach for)
    if (gp.on !== 2 && sv.held < 2 && stage <= 3) { leave(c); stage = 4; fast = true; return; }
    sv.t += dt;
    const ms = sv.t * 1000;
    sv.head = sv.side * (sv.held === 2 ? debrisAt(salvage.miss, ms, 5) : debrisAt(salvage.keys, ms, 1));
    if (gp.on === 2 && (sv.held === 0 || sv.held === 2) && c.rf) {
      const px = c.scale * c.fz, x = driftPast(sv.t, T_GRIP, sv.p0.x, sv.v0.x, sv.p1.x, sv.v1.x), y = driftPast(sv.t, T_GRIP, sv.p0.y, sv.v0.y, sv.p1.y, sv.v1.y), z = driftPast(sv.t, T_GRIP, sv.p0.z, sv.v0.z, sv.p1.z, sv.v1.z);
      // (how fast it passes the ship, at the size the ship is drawn now: the ship's coming nearer the eye is no speed of the panel's)
      if (dt > 0) sv.vel.set(((x - sv.u.x) / dt) * px, ((y - sv.u.y) / dt) * px, ((z - sv.u.z) / dt) * c.scale);
      sv.u.set(x, y, z); sv.at.set(x * px, y * px, z * c.scale);
      gp.turn += gp.rate * dt;
      panelOut(c);
    }
    if (stage !== 3) return;
    // (missed: the panel goes on its way, a piece of the swarm again, as the arm comes back; in: it is gone into the bay)
    if (sv.held === 2 && ms >= salvage.miss[1][0]) { handBack(c); endJob(2); stage = 4; }
    else if (sv.held === 3 && ms >= salvage.insideMs) { gp.on = 0; endJob(1); stage = 4; }
  };

  // ---- the dish and a satellite, and the relay ----
  /**
   * The dish's work on a satellite: it takes up one that is passing in view, follows it, and lets it go when it sets behind the planet or after T_RELEASE, to come
   * home. On a time out for a relay it keeps to one (or finds another) until there is a moment for it: the ship in clear view, that satellite and a second
   * in view long enough to answer. Then the lights (assets/gear-jobs): the horn, the first satellite, the second, the porthole.
   */
  const stepDish = (c: PartsCtx, dt: number) => {
    seekT -= dt;
    if (dishSat < 0) {
      if (seekT <= 0 && workT < (relayJob ? RELAY_LATE : DISH_LATE)) { seekT = 0.25; dishSat = pickSat(c, true); if (dishSat >= 0) { slewT = 0; goneT = -1; homeK = 0; } }
    } else if (goneT < 0) {
      slewT += dt;
      if (lock(c, dishSat) && (relayJob || slewT <= T_RELEASE)) watch(here.x, here.y);
      else if (relayJob && relayT0 < 0) dishSat = -1;
      else goneT = 0;
    } else { goneT += dt; homeK = smooth((goneT - T_COAST) / T_HOME); }
    if (!relayJob) return;
    if (relayT0 < 0) {
      if (workT > RELAY_LATE) { relayJob = false; endJob(2); }
      else if (workT >= RELAY_AT && dishSat >= 0 && goneT < 0 && slewT >= T_SLEW && seekT <= 0) {
        seekT = 0.25;
        // (each satellite must stay in view until its own light is out, however long the lights are held)
        const b = (c.rf?.show ?? true) && stays(c, dishSat, relayDark(1, gear.hold) / 1000 + 0.01) ? pickSat(c, false, dishSat) : -1;
        if (b >= 0 && stays(c, b, relayDark(2, gear.hold) / 1000 + 0.05)) { relayT0 = workT; relayA = dishSat; relayB = b; }
      }
      return;
    }
    const ms = (workT - relayT0) * 1000, sw = c.sats, hold = gear.hold, first = ms < (relayDark(1, hold) + relay[2][0]) / 2;
    // (a satellite that is gone or hidden before its own light is out: the relay has not come off)
    const lost = !sw || (ms < relayDark(1, hold) && !(sw.sats[relayA]!.live && seen(c, sw.sats[relayA]!))) || (ms < relayDark(2, hold) && !(sw.sats[relayB]!.live && seen(c, sw.sats[relayB]!)));
    if (lost || ms >= relayDark(3, hold)) { quiet(); relayJob = false; endJob(lost ? 2 : 1); return; }
    lampWhite = relayWhite(ms, 0, hold);
    gear.lit = first ? relayA : relayB; gear.white = relayWhite(ms, first ? 1 : 2, hold);
    shared.uPulse.value = relayWhite(ms, 3, hold);
  };

  // ---- the free probe ----
  const slotWorld = (c: PartsCtx, out: Vector3, y = FLOOR_Y + 8.5) => {
    c.rocket.updateWorldMatrix(true, false);
    root.updateWorldMatrix(true, false);
    tmpA.set(0, y, 0);
    root.localToWorld(tmpA);
    return out.set(c.X + tmpA.x, c.Y + tmpA.y, tmpA.z);
  };
  const detach = (c: PartsCtx) => {
    c.rocket.updateWorldMatrix(true, false);
    cradle.grp.updateWorldMatrix(true, false);
    cradle.grp.getWorldPosition(tmpA);
    pP.set(c.X + tmpA.x, c.Y + tmpA.y, tmpA.z);
    cradle.grp.getWorldQuaternion(pQ);
    freeBase = c.scale; free.scale.setScalar(freeBase * DEP_SCALE); // (it leaves at the size it had on the ship, and grows as its wings open)
    const f = c.fz;
    pV.set(c.rf ? c.rf.vx / f : 0, c.rf ? -c.rf.vy / f : 0, 0);
    tmpB.copy(Y).applyQuaternion(c.quat);
    pV.addScaledVector(tmpB, 10 * c.scale);
    pT = 0; pQa = 0; pPh = rand(0, 6.28);
    probe = 'free'; wingK = 0;
    free.visible = true; cradle.grp.visible = false;
    freeMat.uniforms.uAlpha!.value = 1; freeLamp.uniforms.uOpacity!.value = 1;
  };
  const roamTarget = (c: PartsCtx, t: number, out: Vector3) => {
    const pf = c.pf;
    const cx = pf ? pf.cx : c.left + c.cw - 40, cy = pf ? pf.cy : 160;
    const xMin = c.left + 0.4 * c.cw, xMax = c.left + c.cw - 12, yMin = 40, yMax = Math.max(yMin + 60, c.ch - 230);
    const sx = clamp(cx - 70 - 90 * (0.5 + 0.5 * Math.cos(0.31 * t + pPh)), xMin, xMax);
    const sy = clamp(cy + 120 * Math.sin(0.23 * t + pPh * 1.7) + 30, yMin, yMax);
    const zp = pf ? pf.zp : 0;
    return out.copy(c.toWorld(sx, sy, zp + 60 + 70 * Math.sin(0.17 * t + pPh * 0.6)));
  };
  /** How far the free probe's wings may be spread for the ship beside it (wingRoom): all the way once it is clear of it, or has waited WING_WAIT, or has no ship. */
  const wingMost = (c: PartsCtx) => {
    if (!(wingK < 1 && probe === 'free' && c.rf && pT < WING_WAIT)) return 1;
    // (the ship's drawing unit on screen, px, is its model's scale at its depth: not the frame's `u`, which is its size on the pad's plane)
    const rf = c.rf, f = c.camD / (c.camD - pP.z), w = c.toWorld(rf.x, rf.y, pP.z), a = (rf.a * Math.PI) / 180, px = Math.max(1e-6, c.scale * c.fz);
    const dx = ((pP.x - w.x) * f) / px, dy = (-(pP.y - w.y) * f) / px;
    return wingRoom(dx * Math.sin(a) - dy * Math.cos(a), dx * Math.cos(a) + dy * Math.sin(a), (WING_REACH * PROBE_SCALE * freeBase * f) / px);
  };
  /**
   * The probe's trip (assets/gear-jobs): out from the raised cradle along one arc to a stand beside the moon, a stop there while it looks the moon over, and back
   * along another to dock. The ship goes on round meanwhile, so the way is measured each frame from where the cradle is now, and the probe stays at the moon
   * until the ship is near and in clear view again.
   */
  const stepTrip = (c: PartsCtx, dt: number) => {
    toWindow(c, slotWorld(c, tmpB, trip.cradleY));
    const sx = win.x, sy = win.y, sz = tmpB.z;
    // (its moon is no longer there to go to: on its way out, the old way back; standing beside it, it turns for home now)
    const there = moonAt(c, tripMoon);
    if (!there && tripMs < trip.atMoonMs) { tripOn = false; probe = 'recall'; recallT = 0; pStart.copy(pP); return; }
    if (!there && tripMs < trip.leaveMoonMs) tripMs = trip.leaveMoonMs;
    const dx = moonW.x - sx, dy = moonW.y - sy;
    let ms = tripMs + dt * 1000;
    if (there && tripMs <= trip.leaveMoonMs && ms > trip.leaveMoonMs && tripWait < TRIP_WAIT && (Math.hypot(dx, dy) - moonW.r > TRIP_FAR || !(c.rf?.show ?? true))) { tripWait += dt; ms = trip.leaveMoonMs; }
    tripMs = ms;
    const k = probeFraction(ms), home = gearEase(ms, trip.leaveMoonMs, trip.dockMs);
    tmpC.copy(pP);
    pP.copy(c.toWorld(sx + probeOffset(ms, dx, dy, moonW.r), sy + probeOffset(ms, dy, -dx, moonW.r), lerp(sz, moonW.z, k)));
    pV.subVectors(pP, tmpC).divideScalar(dt);
    if (home <= 0) {
      // its top to the moon; and while it stands there, a slow look from side to side
      const nod = ms >= trip.atMoonMs ? 0.2 * Math.sin(2 * Math.PI * ((ms - trip.atMoonMs) / (trip.leaveMoonMs - trip.atMoonMs) + tripWait / 3)) : 0;
      tmpQ.setFromAxisAngle(tmpA.set(0, 0, 1), Math.atan2(-dx, -dy) + nod).multiply(tmpQ2.setFromAxisAngle(Y, 0.35));
      pQ.slerp(tmpQ, 1 - Math.exp(-dt / 0.6));
      if (k > 0.6) watch(moonW.x, moonW.y);
    } else {
      cradle.grp.updateWorldMatrix(true, false);
      cradle.grp.getWorldQuaternion(tmpQ);
      pQ.slerp(tmpQ, clamp(home * home * 0.25 + 0.02, 0, 1));
    }
    const w = gearAt(trip.keys, ms, 1);
    wingK = home > 0 ? w : Math.min(w, Math.max(wingK, wingMost(c)), wingK + dt / 1.3);
    if (ms >= trip.dockMs) { probe = 'cradle'; free.visible = false; cradle.grp.visible = true; wingK = 0; tripOn = false; }
  };
  const stepProbe = (c: PartsCtx, dt: number) => {
    if (dt <= 0) return;
    pT += dt;
    if (tripOn && probe === 'free') { stepTrip(c, dt); return; }
    if (probe === 'recall') {
      recallT += dt;
      const s = smooth(recallT / 3.2);
      slotWorld(c, tmpB);
      tmpC.subVectors(tmpB, pStart);
      const side = new Vector3(-tmpC.y, tmpC.x, 0).normalize().multiplyScalar(Math.sin(Math.PI * s) * 16);
      pP.copy(pStart).addScaledVector(tmpC, s).add(side);
      cradle.grp.updateWorldMatrix(true, false);
      cradle.grp.getWorldQuaternion(tmpQ);
      pQ.slerp(tmpQ, clamp(s * s * 0.25 + 0.02, 0, 1));
      wingK = Math.max(0, 1 - seg(s, 0.65, 1));
      if (recallT >= 3.2) { probe = 'cradle'; free.visible = false; cradle.grp.visible = true; wingK = 0; }
    } else {
      const T = roamTarget(c, pT, tmpB);
      const k = 1.5, cd = 2.0;
      const ax = k * (T.x - pP.x) - cd * pV.x + 2.2 * Math.sin(0.9 * pT + pPh), ay = k * (T.y - pP.y) - cd * pV.y + 2.0 * Math.cos(0.7 * pT + pPh * 2), az = k * (T.z - pP.z) - cd * pV.z;
      pV.x += ax * dt; pV.y += ay * dt; pV.z += az * dt;
      const sp = pV.length(), vmax = 44 / Math.max(0.5, c.fz);
      if (sp > vmax) pV.multiplyScalar(vmax / sp);
      pP.addScaledVector(pV, dt);
      pQa += dt;
      tmpQ.setFromAxisAngle(Y, 0.55 * Math.cos(0.41 * pQa + pPh));
      tmpQ2.setFromAxisAngle(tmpA.set(0, 0, 1), 0.5 * pQa * 0.4 + 0.3 * Math.sin(0.3 * pQa));
      pQ.slerp(tmpQ2.multiply(tmpQ), 1 - Math.exp(-dt / 1.5));
      // the last of the spread waits for the probe to be clear of the ship on screen (wingRoom), though not for ever, and not once the ship has gone
      wingK = Math.min(Math.max(wingK, wingMost(c)), wingK + dt / 1.3);
      // left behind: it keeps orbiting for a beat, then fades out over a few seconds
      if (probe === 'left') { leftT += dt; const a = 1 - smooth((leftT - 1.5) / 3); freeMat.uniforms.uAlpha!.value = a; freeLamp.uniforms.uOpacity!.value = a; freeMat.transparent = true; if (leftT >= 4.5) { free.visible = false; probe = 'cradle'; cradle.grp.visible = true; freeMat.transparent = false; } }
    }
  };

  /** The probe has just left: the ship is pushed back, away from the way its nose points on screen. */
  const push = (c: PartsCtx) => {
    tmpB.copy(Y).applyQuaternion(c.quat);
    const l = Math.hypot(tmpB.x, tmpB.y);
    kick.x = l > 0.1 ? -tmpB.x / l : 0; kick.y = l > 0.1 ? tmpB.y / l : 1; // (window y runs down)
    kick.n++; kickT = 0;
  };
  /** Set the hull and what is on it that little way off their place (the probe, out in the planet's scene, is not moved). */
  const applyKick = (c: PartsCtx, dt: number) => {
    if (kickT < 0) return;
    kickT += dt;
    if (kickT >= KICK_OUT + KICK_BACK || !c.rf) kickT = -1;
    kickPx = kickT < 0 ? 0 : KICK_PX * (kickT < KICK_OUT ? 1 - (1 - kickT / KICK_OUT) ** 2 : 1 - smooth((kickT - KICK_OUT) / KICK_BACK));
    const d = kickPx / Math.max(1e-6, c.scale * c.fz);
    attached.position.set(kick.x * d, -kick.y * d, 0).applyQuaternion(qInv.copy(c.quat).invert());
    spinParts.position.copy(attached.position).applyAxisAngle(Y, -c.spinRoll); // (its parent is rolled)
  };
  /** The iris `t` seconds into a look back. */
  const glanceAp = (t: number) => {
    let i = 1;
    while (i < GLANCE.length - 1 && GLANCE[i]![0] < t) i++;
    const [t0, a0] = GLANCE[i - 1]!, [t1, a1] = GLANCE[i]!;
    return lerp(a0, a1, seg(t, t0, t1));
  };

  // ---- applying the poses ----
  const applyHatch = () => {
    // smootherstep: eases in and out at both ends, open and closed alike
    const k = clamp(hatchK, 0, 1), e = k * k * k * (k * (k * 6 - 15) + 10);
    cap.rotation.z = -capSide * e * HATCH_MAX;
    knuckle.visible = k > 0.001;
  };
  const applyAntenna = (c: PartsCtx) => {
    const e1 = seg(depK, 0, 0.42), e2 = seg(depK, 0.38, 0.82), e3 = seg(depK, 0.75, 1);
    const L = Math.max(0.01, STALK * e1);
    stalk.scale.y = L; stalk.position.y = FLOOR_Y + L / 2;
    gimbal.position.y = FLOOR_Y + L;
    for (const f of folds) f.rotation.z = lerp(-Math.PI / 2, 0.56, e2);
    const hl = 2.6 * e3;
    horn.scale.y = Math.max(0.01, hl); horn.position.y = hl / 2 + 0.25;
    hornLamp.position.y = 0.25 + hl; hornLamp.visible = e3 > 0.02;
    // (on a time out for a relay its lamp is held steady, so that the one white light is not one blink among others; that light is bigger than the lamp)
    lamp.uniforms.uOpacity!.value = steady ? 0.55 + 0.45 * lampWhite : 0.55 + 0.45 * Math.sin(workT * 4.2) * e3;
    lamp.uniforms.uWhite!.value = lampWhite; hornLamp.scale.setScalar(1 + (relayOptics.hornScale - 1) * lampWhite);
    if (dishSat >= 0) {
      // a satellite (stepDish has its bearing, and keeps the last once it is lost): swung round to, then followed closely, with no scan
      aimSm.lerp(aimDir, 1 - Math.exp(-frameDt / lerp(0.5, dish.filterMs / 1000, smooth(slewT / T_SLEW)))).normalize();
    } else {
      // dish turns toward the planet (eased, tracking, with a slow scan)
      aimAt(c, -1, aimDir);
      aimDir.y = Math.max(aimDir.y, -0.1).valueOf(); aimDir.normalize();
      aimSm.lerp(aimDir, 1 - Math.exp(-0.016 / 0.5)).normalize();
    }
    scanK += ((dishSat >= 0 ? 0 : 1) - scanK) * (1 - Math.exp(-frameDt / 0.4));
    tmpQ.setFromUnitVectors(Y, aimSm);
    tmpQ2.identity().slerp(tmpQ, smooth(aimK) * (1 - homeK));
    const scan = Math.sin(workT * 0.9) * 0.06 * aimK * scanK;
    tmpQ.setFromAxisAngle(tmpA.set(0, 0, 1), scan);
    gimbal.quaternion.copy(tmpQ2).multiply(tmpQ);
  };
  const applyProbe = () => {
    const L = Math.max(0.01, 8.5 * seg(pylonK, 0, 1));
    pylon.scale.y = L; pylon.position.y = FLOOR_Y + L / 2;
    cradle.grp.position.y = FLOOR_Y + L + 1.1;
    // docked on the pylon: wings fold flat against the body
    cradle.wings[0]!.rotation.z = Math.PI / 2; cradle.wings[1]!.rotation.z = -Math.PI / 2;
    cradle.wings[0]!.scale.x = cradle.wings[1]!.scale.x = 0.35;
    const open = smooth(wingK);
    if (probe !== 'cradle') free.scale.setScalar(freeBase * lerp(DEP_SCALE, PROBE_SCALE, open));
    fp.wings[0]!.rotation.z = lerp(Math.PI / 2, 0, open); fp.wings[1]!.rotation.z = -lerp(Math.PI / 2, 0, open);
    fp.wings[0]!.scale.x = fp.wings[1]!.scale.x = lerp(0.35, 1, open);
    const blink = 0.5 + 0.5 * Math.sin(workT * 5.5);
    lamp.uniforms.uOpacity!.value = probe === 'cradle' ? 0.6 + 0.4 * blink : 0.8;
    free.position.copy(pP); free.quaternion.copy(pQ);
  };
  const applyArm = (c: PartsCtx) => {
    const eA = seg(depK, 0, 0.4), eB = seg(depK, 0.38, 1);
    // plane azimuth and target
    let tx = 0, ty = 0;
    let az = armAz, open = 0.55 * (0.5 + 0.5 * Math.sin(workT * 2.4)) * eB, grip = L2, ease = 0.45;
    const direct = armMode === 'salvage', ms = sv.t * 1000;
    if (direct) {
      // The salvage (assets/salvage): out to a standby beside the nose; onto the panel as it comes by; the claw closes; then, with the panel, in over the hatch, where
      // it lets go; or, on nothing, back to the standby. Given up, it stays as it is and folds. The claw's own middle is what is put on the panel, not its wrist.
      const sideAz = sv.side > 0 ? -PASS_AZ : Math.PI + PASS_AZ, gp = gear.panel;
      open = sv.quit >= 0 ? Math.max(debrisAt(abandon, sv.quit * 1000, 4), sv.open * (1 - debrisEase(sv.quit * 1000, abandon[1][0], abandon[2][0]))) : sv.held === 2 ? debrisAt(salvage.miss, ms, 2) : debrisAt(salvage.keys, ms, 5);
      if (sv.quit < 0) sv.open = open;
      grip = gripLink(open);
      const w = sv.held === 2 ? debrisAt(salvage.miss, ms, 1) : debrisAt(salvage.keys, ms, 4);
      if (sv.held === 0 && sv.quit < 0 && gp.on === 2) {
        // where the panel is, in the arm's terms
        root.updateWorldMatrix(true, false);
        root.worldToLocal(tmpA.set(gp.wx - c.X, gp.wy - c.Y, gp.wz));
        sv.gx = Math.hypot(tmpA.x, tmpA.z); sv.gy = tmpA.y; sv.gaz = Math.atan2(-tmpA.z, tmpA.x);
      }
      if (sv.quit >= 0) { tx = armTgt.x; ty = armTgt.y; }
      else if (sv.held === 1 || sv.held === 3) { az = sv.gaz; tx = lerp(salvage.releaseX, sv.gx, w); ty = lerp(RELEASE_Y, sv.gy, w); }
      else { const d = sv.gaz - sideAz; az = sideAz + Math.atan2(Math.sin(d), Math.cos(d)) * w; tx = lerp(salvage.standbyX, sv.gx, w); ty = lerp(salvage.standbyY, sv.gy, w); }
    } else if (armMode === 'look') {
      // a wear mark (assets/gear-jobs): out beside the hull, in to the mark, slowly along it with the claw nearly shut, and away
      const at = stage === 3 ? workT * 1000 : stage < 3 ? 0 : LOOK_MS, w = gearAt(inspection, at, 3);
      scarAt(c, scar, gearAt(inspection, at, 4));
      az = scarAz; tx = lerp(gearAt(inspection, at, 1), scarX, w); ty = lerp(gearAt(inspection, at, 2), scarY, w);
      open = gearAt(inspection, at, 5) * eB; ease = 0.18;
    } else if (armMode === 'reach') {
      // toward a satellite passing in view, when it has one; else the planet or a moon
      const b = armSat >= 0 && c.sats && c.rf ? c.sats.sats[armSat] : null;
      if (b && b.live && seen(c, b)) { bearing(c, here.x, here.y, here.z, CUT, aimDir); watch(here.x, here.y); } else aimAt(c, moonPick, aimDir);
      const dxz = Math.hypot(aimDir.x, aimDir.z) || 1;
      az = Math.atan2(-aimDir.z, aimDir.x);
      const reach = 14;
      tx = SH_X + (dxz * reach) * Math.sign(1); ty = SH_Y + Math.max(aimDir.y, -0.25) * reach;
      tx = Math.max(tx, SH_X + 4);
    } else {
      // the fin that is nearest the screen's x axis, locked on while it taps; the plane follows it round as the hull rolls
      az = -(((armFin * Math.PI) / 2 - Math.PI / 2) + c.spinRoll);
      const f = 0.2, ax = (5.7 + f * 5.3) / DEP_SCALE, ay = (pivotY - 18 - f * 9.5 - CUT) / DEP_SCALE;
      const nx = 0.873, ny = 0.487, tap = (0.2 + 1.5 * (0.5 + 0.5 * Math.sin(armPhase * 5.2)) * seg(workT, 0.9, 1.4)) / DEP_SCALE;
      tx = ax + nx * tap; ty = ay + ny * tap;
    }
    // slew the azimuth (shortest way) and the target so a switch is a smooth sweep (the salvage's are a moving thing's own place: taken as they are)
    let d = az - armAz; d = Math.atan2(Math.sin(d), Math.cos(d));
    armAz += direct ? d : d * (1 - Math.exp(-0.016 / 0.35));
    if (direct) armTgt.set(tx, ty);
    else { armTgt.x += (tx - armTgt.x) * (1 - Math.exp(-0.016 / ease)); armTgt.y += (ty - armTgt.y) * (1 - Math.exp(-0.016 / ease)); }
    armPlane.rotation.y = armAz;
    // two-link IK from the shoulder, elbow out (`grip`: how far along the second link the point that is put on the target is)
    const dx = armTgt.x - SH_X, dy = armTgt.y - SH_Y;
    const D = clamp(Math.hypot(dx, dy), 1.2, L1 + grip - 0.15);
    const a1 = Math.acos(clamp((L1 * L1 + D * D - grip * grip) / (2 * L1 * D), -1, 1));
    const phiD = Math.atan2(dx, dy);
    const th1Ik = phiD - a1;
    const ex = SH_X + L1 * Math.sin(th1Ik), ey = SH_Y + L1 * Math.cos(th1Ik);
    const th2Ik = Math.atan2(armTgt.x - ex, armTgt.y - ey);
    const th1 = lerp(0, th1Ik, eB), th2 = lerp(Math.PI, th2Ik, eB);
    const sy = lerp(FLOOR_Y - L1 + 1.5, SH_Y, eA);
    const px = SH_X, ex2 = px + L1 * Math.sin(th1), ey2 = sy + L1 * Math.cos(th1);
    const wx = ex2 + L2 * Math.sin(th2), wy = ey2 + L2 * Math.cos(th2);
    placeSeg(upperM, px, sy, ex2, ey2); placeSeg(foreM, ex2, ey2, wx - 2 * Math.sin(th2), wy - 2 * Math.cos(th2));
    j0.position.set(px, sy, 0); j1.position.set(ex2, ey2, 0); j2.position.set(wx - 2 * Math.sin(th2), wy - 2 * Math.cos(th2), 0);
    claw.position.set(wx - 2 * Math.sin(th2), wy - 2 * Math.cos(th2), 0);
    claw.rotation.z = -th2;
    prongs[0]!.rotation.z = -open; prongs[1]!.rotation.z = open;
    if (direct && sv.quit < 0 && gear.panel.on === 2 && c.rf) {
      // The panel and the claw, now that the claw is placed. At the grip: it has the panel if its middle is on it and the panel passes slowly enough, or it has
      // closed on nothing. Gripped, the panel goes where the claw's middle goes and turns with the ship; let go over the hatch, it goes on down into the bay.
      const gp = gear.panel;
      claw.updateWorldMatrix(true, false);
      claw.localToWorld(tmpA.set(0, 0.75 + 0.75 * Math.cos(open), 0));
      tmpA.x += c.X; tmpA.y += c.Y;
      if (sv.held === 0 && stage === 3 && ms >= salvage.gripMs) {
        sv.held = canGrip((tmpA.x - gp.wx) * c.fz, (tmpA.y - gp.wy) * c.fz, tmpA.z - gp.wz, sv.vel.length()) ? 1 : 2;
        sv.rollAt = c.rf.a + sv.head;
      }
      if (sv.held === 1 && ms >= salvage.letGoMs) { sv.held = 3; sv.rx = armTgt.x; sv.ry = armTgt.y; }
      if (sv.held === 3) {
        const k = debrisEase(ms, salvage.letGoMs, salvage.insideMs);
        armPlane.localToWorld(tmpA.set(lerp(sv.rx, 0, k), lerp(sv.ry, salvage.insideY, k), (Math.cos(armAz) >= 0 ? 1 : -1) * deliveryDepth(ms)));
        tmpA.x += c.X; tmpA.y += c.Y;
      }
      if (sv.held === 1 || sv.held === 3) { gp.wx = tmpA.x; gp.wy = tmpA.y; gp.wz = tmpA.z; gp.roll = -(c.rf.a + sv.head - sv.rollAt) * RAD; panelIn(c); }
    }
    // a fin that is being tapped glows a moment
    const tapPulse = armMode === 'tap' ? Math.pow(Math.max(0, Math.sin(armPhase * 5.2)), 6) : 0;
    for (let k = 0; k < 4; k++) finMats[k]!.uniforms.uGlow!.value = k === armFin ? tapPulse * 0.9 * seg(workT, 0.9, 1.4) : 0;
  };

  // ---- the per-frame brain ----
  const update = (c: PartsCtx) => {
    lastCtx = c;
    const now = performance.now() / 1000;
    let dt = last < 0 ? 0 : clamp(now - last, 0, 0.1);
    // The draw loop sleeps while nothing is shown: after a long gap nothing from the last visit survives (no half-stowed hatch, no probe left over from the last flight).
    if (!frozen && last >= 0 && now - last > 0.6) {
      leave(c); sv.head = 0; lookK = 0;
      stage = 0; hatchK = 0; depK = 0; aimK = 0; kind = 0; fast = false; bay = false; setKindVisible();
      sunAt = -1; glanceT = glanceDue = -1; kickT = -1; kickPx = 0; attached.position.set(0, 0, 0); spinParts.position.set(0, 0, 0);
      if (probe !== 'cradle') { probe = 'cradle'; free.visible = false; freeMat.transparent = false; freeMat.uniforms.uAlpha!.value = 1; freeLamp.uniforms.uOpacity!.value = 1; cradle.grp.visible = true; }
    }
    last = now;
    if (frozen) dt = 0;
    frameDt = dt; eye.on = false;
    const rf = c.rf;
    // park detection from the frame (named constants above; an explicit flag could replace this)
    let raw = false;
    if (rf) raw = rf.park ?? (rf.zf > ZF_PARK && rf.shade > 0.9 && Math.hypot(rf.vx, rf.vy) < V_PARK && Math.abs(rf.tilt ?? 0) < TILT_PARK && rf.fo < FO_PARK);
    if (debug.forcePark) raw = true;
    if (raw) { parkT += dt; lostT = 0; } else { lostT += dt; if (lostT > LOST_DEBOUNCE) { parkT = 0; } }
    const wasParked = parkedNow;
    parkedNow = parkT > 0 || (raw && !wasParked);
    const parked = raw || lostT <= LOST_DEBOUNCE;
    if (!parked) { doneThisPark = false; idleT = 0; }
    if (parked && stage === 0) idleT += dt;

    if (!frozen) {
      if (reduced) {
        if (stage !== 0) { stage = 4; fast = true; leave(c); }
      }
      // cargo: the hatch alone, only while the gear is stowed, and gone at once with a ship that is not there
      if (stage === 0) {
        const want = c.cargo === 2 && !reduced && !c.stowReq && !!rf;
        if (want && !bay) { bay = true; aimAt(c, -1, aimDir); setCapSide(aimDir.x > 0 ? -1 : 1); }
        if (bay) {
          hatchK = want ? Math.min(1, hatchK + dt / T_HATCH_OPEN) : rf ? Math.max(0, hatchK - dt / (c.stowReq ? STOW_HATCH : T_HATCH_CLOSE)) : 0;
          if (!want && hatchK <= 0) { bay = false; parkT = 0; }
        }
      }
      // (it opens on the same clear view the look back waits for, and its hatch would open the iris wide and cut the look short: the look goes first)
      // What the flight asks for (a relay, the salvage: `wanted`) starts on the same terms as the ship's own turn with its gear, and need not wait for that turn.
      if (stage === 0 && !bay && !c.cargo && !reduced && !c.stowReq && parkT > DWELL && debug.force !== -1 && (rf?.show ?? true) && glanceDue < 0 && glanceT < 0) {
        const asked = wanted(c, now);
        // (the ship's own first turn with its gear waits as long as this flight was dealt, core/orbit `gearFirst`: no shorter than DWELL, and DWELL where none was)
        if ((asked || gear.force > 0 || (!doneThisPark && parkT > gearFirst.s) || idleT > REPEAT) && readDeploy() < 4) {
          gearFirst.s = 0;
          kind = asked === 1 ? 1 : asked === 2 ? 3 : pick(); stage = 1; setKindVisible(); fast = false; idleT = 0; workT = 0; aimK = 0; holdT = 0; probe = 'cradle'; pylonK = 0; wingK = 0;
          cradle.grp.visible = true; aimSm.set(0, 1, 0);
          aimAt(c, -1, aimDir); setCapSide(aimDir.x > 0 ? -1 : 1);   // the door swings away from the planet
          if (kind === 3) { armMode = 'reach'; armPhase = 0; moonPick = c.pf && c.pf.moonsOn && c.pf.moons.length && Math.random() < 0.5 ? Math.floor(Math.random() * c.pf.moons.length) : -1; armTgt.set(SH_X, SH_Y + 1); armAz = 0; }
          // the job: what was asked is taken up (the flight sees `ask` cleared), and now and then the porthole will look at what the gear works on
          job = asked; if (asked) { gear.ask = 0; gear.did = 0; }
          look = jobsOn() && (asked === 2 || Math.random() < LOOK);
          dishSat = -1; goneT = -1; homeK = 0; scanK = 1; seekT = 0; relayJob = steady = asked === 1; relayT0 = -1; tripOn = tripSeek = false; armSat = -1; scar = -1; sv.quit = -1; sv.head = 0;
          if (asked === 2) beginSalvage(c);
          else if (kind === 3 && jobsOn()) { scar = pickScar(c); if (scar >= 0) armMode = 'look'; else armSat = pickSat(c, false); }
        }
      }
      // The rocket is leaving, or about to: fold everything away at once and let a detached probe go (it is its own body and is not recalled by a rocket that has gone).
      if (stage >= 1 && stage <= 3 && (!parked || c.stowReq)) { stage = 4; fast = true; leave(c); if (probe === 'free' || probe === 'recall') { probe = 'left'; leftT = 0; } }
      // Safety net: if it is already under way fast and the stow is not done, nothing attached is ever seen out in flight.
      if (stage !== 0 && rf && (Math.hypot(rf.vx, rf.vy) > V_HIDE || rf.fo > 0.6) && !parked) {
        leave(c); sv.head = 0;
        stage = 0; hatchK = 0; depK = 0; aimK = 0; kind = 0; fast = false; doneThisPark = true; idleT = 0; setKindVisible();
        if (probe === 'free' || probe === 'recall') { probe = 'left'; leftT = 0; }
      }
      if (kind === 3 && armMode === 'salvage' && stage !== 0) stepSalvage(c, dt);
      const k = fast ? FAST : 1;
      // (fully open, it waits a moment over the empty bay before anything comes out)
      if (stage === 1) { hatchK = Math.min(1, hatchK + (dt * k) / T_HATCH_OPEN); if (hatchK >= 1 && (holdT += dt * k) >= T_HATCH_HOLD) stage = 2; }
      else if (stage === 2) {
        if (kind === 2 && jobsOn()) trackMoons(c, now);
        depK = Math.min(1, depK + (dt * k) / T_DEPLOY);
        if (depK >= 1) {
          stage = 3; workT = 0;
          // (the probe is off: to a moon, when one is within its reach, or it waits a little for one to be; the arm takes up a satellite if it has none yet; the salvage's clock is the work's from here)
          if (kind === 2) { tripMoon = jobsOn() ? pickMoon(c) : -1; tripSeek = jobsOn() && tripMoon < 0; tripMs = 0; tripWait = 0; seekT = 0.25; if (!tripSeek) { detach(c); push(c); tripOn = tripMoon >= 0; } }
          else if (kind === 3 && armMode === 'reach' && armSat < 0 && jobsOn()) armSat = pickSat(c, false);
          else if (kind === 3 && armMode === 'salvage') sv.t = T_HATCH_OPEN + T_HATCH_HOLD + T_DEPLOY;
        }
      } else if (stage === 3) {
        workT += dt;
        if (kind === 1) {
          aimK = Math.min(1, aimK + dt / 1.6);
          if (jobsOn()) stepDish(c, dt);
          // (with a satellite it is done when it has let that go and come home; a relay still to come keeps it out)
          if (!relayJob && (dishSat < 0 ? workT > W_ANTENNA : goneT >= T_COAST + T_HOME)) { stage = 4; if (dishSat >= 0) aimK = 0; }
        } else if (kind === 2 && tripSeek) {
          // (raised and ready, it waits for a moon to come where it can be gone to; then it is off, to that or on its own round, and its time out begins)
          trackMoons(c, now);
          if ((seekT -= dt) <= 0 || workT > TRIP_HOLD) {
            seekT = 0.25; tripMoon = pickMoon(c);
            if (tripMoon >= 0 || workT > TRIP_HOLD) { tripSeek = false; detach(c); push(c); tripOn = tripMoon >= 0; workT = 0; }
          }
        } else if (kind === 2) {
          if (probe === 'free' && !tripOn && workT > W_PROBE) { probe = 'recall'; recallT = 0; pStart.copy(pP); }
          if (probe === 'cradle' && workT > 1) stage = 4;
        } else {
          armPhase += dt;
          if (armMode === 'reach' && workT > W_ARM_REACH) { armMode = 'tap'; workT = 0; armPhase = 0; armFin = nearestFin(c); }
          else if (armMode === 'tap' && workT > W_ARM_TAP) stage = 4;
          else if (armMode === 'look') {
            // (a mark that has turned from the eye is left at once; the arm comes away as it would have)
            const at = workT * 1000;
            if (at < LOOK_BACK) { scarAt(c, scar, gearAt(inspection, at, 4)); if (!scarFaces(c)) workT = LOOK_BACK / 1000; }
            if (workT * 1000 > LOOK_MS) stage = 4;
          }
        }
      } else if (stage === 4) {
        aimK = Math.max(0, aimK - (fast ? dt / STOW_AIM : dt / 1.2));
        const ready = fast || kind !== 1 || aimK < 0.03;   // a quick stow folds the dish while it turns back
        if (kind === 3 && armMode === 'tap') { armMode = 'reach'; moonPick = -1; armSat = -1; }
        const rd = fast ? dt / STOW_RETRACT : dt / T_RETRACT;
        if (ready && !(kind === 2 && (probe === 'free' || probe === 'recall') && !fast)) depK = Math.max(0, depK - rd);
        if (depK <= 0) stage = 5;
      } else if (stage === 5) {
        hatchK = Math.max(0, hatchK - (fast ? dt / STOW_HATCH : dt / T_HATCH_CLOSE));
        if (hatchK <= 0) { stage = 0; doneThisPark = true; idleT = 0; kind = 0; setKindVisible(); fast = false; endJob(2); sv.head = 0; }
      }
      // pylon follows the probe's state
      if (kind === 2) {
        if (tripOn && probe === 'free') pylonK = gearAt(trip.keys, tripMs, 2);   // (it draws in while the probe is away, and is out again to meet it)
        else if (probe === 'cradle') pylonK = depK;
        else if (probe === 'recall') pylonK += (1 - pylonK) * (1 - Math.exp(-dt / 0.8));
        else pylonK += (0 - pylonK) * (1 - Math.exp(-dt / 0.5));
      }
      if (probe === 'free' || probe === 'recall' || probe === 'left') stepProbe(c, dt);
      // probe left behind after the rest folded away
      if (probe === 'left' && stage === 0) { kind = 0; }
      // porthole: wide while the hatch works; otherwise it rests and blinks now and then
      const wide = stage !== 0 || bay;
      const apT = reduced ? IRIS_REST : wide ? 1 : IRIS_REST;
      apBase += (apT - apBase) * (1 - Math.exp(-dt / T_IRIS));
      nextBlink -= dt;
      if (blinkT < 0 && nextBlink <= 0 && !reduced && stage === 0 && parked && parkT > 0.5) { blinkT = 0; }
      if (blinkT >= 0) {
        blinkT += dt / T_BLINK;
        if (blinkT >= 1 || wide) { blinkT = -1; nextBlink = rand(3.5, 7.5); }
      }
      // the look back waits until the ship is in clear view again (the frame's `show`: core/orbit orbitSeen) with nothing of its own open, so that all of it is
      // seen; once for each escape. Then its own clock, parked or not (the visitor is still about), and it rests after (no blink on top of it)
      if (glanceDue >= 0) {
        glanceDue += dt;
        if (reduced || !rf || glanceDue > GLANCE_WAIT) glanceDue = -1;
        else if (!wide && (rf.show ?? true)) { glanceT = 0; glanceDue = -1; }
      }
      if (glanceT >= 0) {
        glanceT += dt; blinkT = -1; nextBlink = Math.max(nextBlink, 3);
        if (glanceT >= GLANCE[GLANCE.length - 1]![0] || wide || reduced) glanceT = -1;
      }
    }
    let blinkDepth = 0;
    if (blinkT >= 0) { const b = blinkT; blinkDepth = b < 0.31 ? smooth(b / 0.31) : b < 0.42 ? 1 : 1 - smooth((b - 0.42) / 0.58); }
    shared.uAp.value = apOverride >= 0 ? apOverride : glanceT >= 0 ? glanceAp(glanceT) : apBase * (1 - 0.93 * blinkDepth);
    // a piece of wreckage coming for it: the iris opens wide with the alarm and goes back as the ship settles (never under a pose held by hand).
    // The alarm's first moment is a start: the iris pinches and springs wide (assets/dodge flinch), since wide alone is too small a change to see.
    const alarm = rf?.alarm ?? 0;
    if (alarm <= 0 || reduced) startT = -1;
    else if (alarmWas <= 0) startT = 0;
    else if (startT >= 0) { startT += dt * 1000; if (startT >= flinch.keys[flinch.keys.length - 1]![0]) startT = -1; }
    alarmWas = alarm;
    if (alarm && apOverride < 0) shared.uAp.value = (shared.uAp.value + (1 - shared.uAp.value) * clamp(alarm, 0, 1)) * (1 - flinch.depth * flinchAt(startT) * clamp(rf?.flinch ?? 1, 0, 1));
    shared.uGlintA.value = c.spinRoll;
    shared.uWear.value = c.rf?.wear ?? 0;
    shared.uStern.value = clamp(engineEnd.stern, 0, 1);
    if (painted !== scarSeed()) paint(scarSeed());
    // A ship that has been struck turns as it goes, until it comes apart (flight/sats says since when, assets/wreckage how far): its heading, its
    // tilt toward the eye and its roll, on top of the frame's. The deployables and the flame go with the hull.
    if (rf && lastTurn.ms >= 0) {
      const D = Math.PI / 180, by = lastTurn.side * tumbleAngle(lastTurn.ms, 1) * D, a = rf.a * D + by;
      c.rocket.quaternion.premultiply(tmpQ.setFromAxisAngle(tmpB.set(0, 0, 1), -by)).premultiply(tmpQ.setFromAxisAngle(tmpA.set(Math.cos(a), -Math.sin(a), 0), tumbleAngle(lastTurn.ms, 2) * D))
        .multiply(tmpQ.setFromAxisAngle(Y, lastTurn.side * tumbleAngle(lastTurn.ms, 3) * D));
    }
    // The salvage: the ship is turned a little toward the panel. As drawn only: the flight goes on as it was.
    if (rf && kind === 3 && armMode === 'salvage' && sv.head !== 0) c.rocket.quaternion.premultiply(tmpQ.setFromAxisAngle(tmpB.set(0, 0, 1), -sv.head * RAD));
    applyKick(c, dt);
    // the heat of a flight home and the two passing things, as the flight has them this frame; a ship that is not flying has none
    const hl = rf?.hull, gain = hl ? Math.min(1, hl.gain) : 0;
    shared.uHot.value.set(hl?.fore ?? 0, hl?.aft ?? 0, hl ? Math.min(1, hl.belly * hl.gain) : 0, hl ? Math.min(1, hl.fins * hl.gain) : 0);
    shared.uRimGain.value = (hl?.rim ?? 0) * gain; shared.uScarIndex.value = hl?.scar ?? -1;
    const gv = clamp(hl?.glint ?? 0, 0, 1) * gain, cv = clamp(hl?.cloud ?? 0, 0, 1) * gain;
    glintUp = passUp(gv, glintWas, glintUp); glintWas = gv; cloudUp = passUp(cv, cloudWas, cloudUp); cloudWas = cv;
    // (the planet says where its own reflection is and how strong, on the hull's table: planet3d stepEcho; the sky says where its cloud's shade is. Either wins over a
    // strength held by hand or published alone, which the hull places itself)
    const echo = env.RU.uSmall?.value as Vector4 | undefined, ev = echo ? clamp(echo.y, 0, 1) * gain : 0, ca = hl ? hl.cloudAt : NaN;
    shared.uSmall.value.set(ev > gv ? clamp(echo!.x, planetEcho.from, planetEcho.to) : lerp(planetEcho.from, planetEcho.to, passAt(gv, glintUp)), Math.max(gv, ev),
      ca === ca ? clamp(ca, cloudShade.from, cloudShade.to) : lerp(cloudShade.from, cloudShade.to, passAt(cv, cloudUp)), cv * cloudShade.ink);
    // the planet's shadow: plain going in; coming out, the fin spread most toward the light catches it first (the light comes across the page)
    const was = sun.ms;
    sunStep(sun, rf?.dim ?? 0, rf && sunAt >= 0 ? clamp((rf.t - sunAt) * 1000, 0, 100) : 0, !!rf && !reduced && gain > 0);
    sunAt = rf ? rf.t : -1;
    if (sun.ms >= 0 && was < 0) {
      const L = env.U.uL!.value as Vector3;
      let best = -Infinity; catchFin = 0;
      for (let k = 0; k < 4; k++) { const e = fins[k]!.matrixWorld.elements, v = e[0] * L.x + e[1] * L.y; if (v > best) { best = v; catchFin = k; } }
      for (let k = 0; k < 4; k++) finMats[k]!.uniforms.uCatch!.value = k === catchFin ? 1 : 0;
    }
    shared.uDim.value = sun.dim;
    shared.uSun.value.set(sun.fin, sun.steel, sun.glass, sun.tiles);
    capMat.uniforms.uRoll!.value = c.spinRoll; // the cap does not turn with the hull, so its tiles are painted round

    applyHatch();
    if (bay && hatchK >= 1) {
      c.rocket.updateWorldMatrix(true, false);
      root.updateWorldMatrix(true, false);
      root.localToWorld(mouth.set(0, 0.5, 0)); root.localToWorld(nose.set(0, 8, 0));
      mouth.x += c.X; mouth.y += c.Y; nose.x += c.X; nose.y += c.Y;
    }
    if (kind === 1) applyAntenna(c); else if (kind === 2) applyProbe(); else if (kind === 3) applyArm(c);
    if (probe !== 'cradle' || free.visible) { applyProbe(); }
    // A look: the porthole's reflection goes over to the side of what the gear has in view this frame, and back when that is done. A startled ship is not
    // looking at its gear: the look lets go while the iris is wide with the alarm, and comes back after.
    lookK = clamp(lookK + (look && eye.on && !rf?.alarm ? dt : -dt) / T_LOOK, 0, 1);
    if (eye.on && rf) {
      tmpC.set(eye.x - rf.x, rf.y - eye.y, 0).applyQuaternion(qInv.copy(c.quat).invert());
      const xs = tmpC.x * Math.cos(c.spinRoll) - tmpC.z * Math.sin(c.spinRoll), l = Math.hypot(xs, tmpC.y) || 1;
      shared.uLook.value.x = (0.5 * xs) / l; shared.uLook.value.y = (-0.5 * tmpC.y) / l;
    }
    shared.uLook.value.z = smooth(lookK);
    // the hatch's cap shows its lining only when open; the deployables are hidden while the hatch is shut (nothing is below the near wall then anyway)
  };

  function nearestFin(c: PartsCtx): number {
    let best = 0, bv = -1;
    for (let k = 0; k < 4; k++) { const a = (k * Math.PI) / 2 - Math.PI / 2 + c.spinRoll; const v = Math.abs(Math.cos(a)); if (v > bv) { bv = v; best = k; } }
    return best;
  }

  const debug: RocketParts['debug'] = {
    force: 0, forcePark: false,
    pose(p) {
      if (!p) { frozen = false; apOverride = -1; return; }
      frozen = true;
      kind = p.kind; setKindVisible(); stage = 3;
      hatchK = p.hatch ?? 1; depK = p.dep ?? 1; aimK = p.aim ?? 1; workT = p.work ?? 3;
      armMode = p.armMode ?? 'reach'; armPhase = workT;
      dishSat = -1; homeK = 0; scanK = 1; steady = false; tripOn = tripSeek = false; armSat = -1; scar = -1; sv.head = 0; quiet();
      apOverride = p.iris ?? -1;
      probe = 'cradle'; free.visible = false; cradle.grp.visible = true; pylonK = depK; wingK = 0;
      armTgt.set(SH_X + 8, SH_Y - 4);
      if (kind === 3 && lastCtx) { armFin = nearestFin(lastCtx); armAz = armMode === 'tap' ? -(((armFin * Math.PI) / 2 - Math.PI / 2) + lastCtx.spinRoll) : 0; moonPick = -1;
        for (let i = 0; i < 90; i++) { applyArm(lastCtx); } }
      if (kind === 1 && lastCtx) { for (let i = 0; i < 90; i++) applyAntenna(lastCtx); }
      if (kind === 2 && lastCtx && (p.probeT ?? 0) > 0) {
        detach(lastCtx); pylonK = 0;
        const steps = Math.round((p.probeT ?? 0) * 60);
        for (let i = 0; i < steps; i++) stepProbe(lastCtx, 1 / 60);
        if (p.recall !== undefined) { probe = 'recall'; recallT = p.recall * 3.2; pStart.copy(pP); stepProbe(lastCtx, 1 / 60); }
      }
    },
    rearm() { doneThisPark = false; idleT = 0; parkT = Math.max(parkT, DWELL + 0.1); gearFirst.s = 0; },
    state: () => ({ kind, stage, hatchK, depK, aimK, workT, probe, parkT, doneThisPark, reduced, ap: shared.uAp.value, pylonK, wingK, armMode, p: pP.toArray(), freeVisible: free.visible, kickPx, kicks: kick.n, glanceT, holdT, sun: sun.ms, sunDim: sun.dim, catchFin,
      job, look, lookK, dishSat, slewT, goneT, homeK, relayJob, relayT0, relayA, relayB, lampWhite, pulse: shared.uPulse.value, tripOn, tripSeek, tripMoon, tripMs, tripWait, armSat, scar,
      salvage: { side: sv.side, miss: sv.miss, t: sv.t, quit: sv.quit, held: sv.held, head: sv.head, at: sv.at.toArray(), speed: sv.vel.length() }, did: gear.did, panel: gear.panel.on }),
  };

  return {
    spinParts, attached, free, update, debug, deployed: () => stage !== 0 || hatchK > 0.001 || depK > 0.001,
    bayOpen: () => bay && hatchK >= 1, mouth, nose, kick,
    glance(escapes) {
      if (escapesSeen >= 0 && escapes > escapesSeen && !reduced) glanceDue = 0;
      escapesSeen = escapes;
    },
    setPalette(p) {
      Object.assign(pal, p);
      shared.uAcc.value.set(...pal.accent);
      for (const { m, f } of baseColors) (m.uniforms.uBase!.value as Vector3).copy(f(pal));
      lamp.uniforms.uCol!.value.set(...pal.accent); freeLamp.uniforms.uCol!.value.set(...pal.accent); lamp.uniforms.uInk!.value.set(...pal.ink); freeLamp.uniforms.uInk!.value.set(...pal.ink);
    },
    dispose() {
      mq?.removeEventListener?.('change', onMq);
      for (const geo of geos) geo.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
