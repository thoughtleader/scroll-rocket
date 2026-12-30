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
 * Parked: after the rocket has sat in orbit for DWELL seconds it picks one deployable from a rotating set (antenna dish, probe, jointed arm; a tuned
 * `--rocket-deploy` forces one), opens the hatch (iris wide), deploys, works, retracts and closes. The hatch is one rounded cap hinged on the cut rim, it swings back to one side (away from the planet) like a fairing door. Things appear only out of the hatch, from behind the
 * hull's near wall, and retract the way they came. A probe detaches into the planet's scene and roams on its own (gentle spring and drag toward a wandering
 * point, kept inside the strip's planet side and above the pad), then is recalled and docks; if the rocket leaves first it is left behind and fades. The arm
 * reaches toward the planet or a moon, or back at the rocket and taps a fin. Leaving orbit (speed, turn, burn flame) retracts everything fast.
 * Reduced motion: no deploys, no blinks, a static open porthole.
 */
import {
  BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, LatheGeometry, Mesh, Quaternion, ShaderMaterial,
  SphereGeometry, Vector2, Vector3, Vector4, CircleGeometry,
} from 'three';
import type { IUniform } from 'three';
import type { Palette, PlanetFrame, RocketFrame } from './planet3d';
import { SCARS_EACH, SCORCH_MAX, scarSeed, shipScars } from './core/wear';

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
    float race = (1.0 - smoothstep(0.05, 0.05 + fwidth(rd.x), abs(rd.x))) * step(rd.y, 0.0) * rings;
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
      col = mix(col, as.z > 0.5 ? mix(paper, muted, 0.22) : mix(muted, paper, 0.12), (1.0 - smoothstep(-aa, aa, d)) * as.w * on * k);
    }
    return col;
  }
`;
const fsFor = (common: string, pivotY: number) => /* glsl */ `
  precision highp float;
  varying vec3 vP; varying vec3 vN; varying vec3 vW;
  uniform vec3 uBase, uInk, uPaper, uMuted, uBandC, uAcc;
  uniform float uShade, uDecal, uFade, uAlpha, uGlow, uAp, uGlintA, uInner, uSkin, uRoll, uFace, uWear, uLift, uDim;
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
    float g1 = 1.0 - smoothstep(0.15, 0.2, length((q - gc) * vec2(1.0, 1.9)));
    float g2 = 1.0 - smoothstep(0.06, 0.09, length(q + gc * 0.6 + vec2(0.0, 0.1)));
    glass = mix(glass, vec3(1.0), clamp(g1 + 0.7 * g2, 0.0, 1.0));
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
    // behind the planet it is in the planet's shadow: all but its lit window goes dark
    col = mix(col, mix(uInk, col, 0.3), uDim * (1.0 - 0.9 * winM));
    col = mix(col, uPaper, uFade);
    gl_FragColor = vec4(col, uAlpha);
  }
`;
const LAMP_FS = /* glsl */ `
  precision highp float;
  uniform vec3 uCol; uniform float uOpacity;
  void main() { gl_FragColor = vec4(uCol, uOpacity); }
`;
const LAMP_VS = /* glsl */ `void main() { gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;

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
    const x = A[0] + s * (B[0] - A[0]) + t * (C[0] - A[0]), y = A[1] + s * (B[1] - A[1]) + t * (C[1] - A[1]);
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
    const a = prof[i], b = prof[i + 1];
    if (a.y >= CUT && b.y < CUT) { const t = (a.y - CUT) / (a.y - b.y); rc = lerp(a.x, b.x, t); }
  }
  upper.push(new Vector2(rc, CUT));
  for (let i = prof.length - 1; i >= 0; i--) if (prof[i].y > CUT) upper.push(prof[i]);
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
  const shared = { uAcc: { value: v3(pal.accent) }, uAp: { value: 1 }, uGlintA: { value: 0 }, uWear: { value: 0 }, uDim: { value: 0 },
    uScarAt: { value: Array.from({ length: SCORCH_MAX * SCARS_EACH }, () => new Vector4()) }, uScarAs: { value: Array.from({ length: SCORCH_MAX * SCARS_EACH }, () => new Vector4()) } };
  /** The marks the uniforms hold; written again only for another ship's. */
  let painted = -1;
  const paint = (seed: number) => {
    painted = seed;
    shipScars(seed).forEach((m, i) => { shared.uScarAt.value[i].set(m.x - 12, m.top, m.bottom, m.half); shared.uScarAs.value[i].set(m.lean, m.waist, m.tone === 'ash' ? 1 : 0, m.alpha); });
  };
  const ownRU = { ...env.RU, uShade: { value: 1 }, uFade: { value: 0 } };
  const baseColors: { m: ShaderMaterial; f: (p: Palette) => Vector3 }[] = [];
  const mats: ShaderMaterial[] = [];
  const graphite = (p: Palette) => v3(p.ink).lerp(v3(p.muted), 0.38);
  const metal = (p: Palette) => v3(p.ink).lerp(v3(p.muted), 0.55);
  const mk = (kind: number, f: (p: Palette) => Vector3, opt: { own?: boolean; decal?: number; inner?: number; face?: number; lift?: number } = {}) => {
    const m = new ShaderMaterial({
      vertexShader: VS, fragmentShader: fs, side: DoubleSide, defines: { KIND: kind },
      uniforms: { ...env.U, ...(opt.own ? ownRU : env.RU), ...shared, uBase: { value: f(pal) }, uDecal: { value: opt.decal ?? 0 }, uAlpha: { value: 1 }, uGlow: { value: 0 }, uSkin: { value: 0 }, uRoll: { value: 0 }, uFace: { value: opt.face ?? 2 }, uInner: { value: opt.inner ?? 0 }, uLift: { value: opt.lift ?? 0 } },
    });
    baseColors.push({ m, f }); mats.push(m);
    return m;
  };
  const hullMat = mk(1, (p) => v3(p.ink), { decal: 1, inner: 1 });
  const capMat = mk(1, (p) => v3(p.ink), { inner: 1, lift: CUT });
  const finMats = [2, 1, 3, -1].map((face) => mk(2, graphite, { face }));
  const nozzleMat = mk(0, (p) => v3(p.muted));
  const metalMat = mk(4, metal);
  const freeMat = mk(4, metal, { own: true });
  const lampMat = () => {
    const m = new ShaderMaterial({ vertexShader: LAMP_VS, fragmentShader: LAMP_FS, transparent: true, uniforms: { uCol: { value: v3(pal.accent) }, uOpacity: { value: 1 } } });
    mats.push(m); return m;
  };
  const lamp = lampMat(), freeLamp = lampMat();
  const geos: BufferGeometry[] = [];
  const g = <T extends BufferGeometry>(x: T) => { geos.push(x); return x; };

  // ---- the hull: lathe below the cut, one hinged cap above it, a bay floor, the nozzle, four fins ----
  const prof = noseProfile();
  const { upper, rc } = splitProfile(prof);
  const bodyPts: Vector2[] = [new Vector2(0, pivotY - 26), new Vector2(6, pivotY - 26), new Vector2(6, -4.4)];
  for (let i = prof.length - 1; i >= 0; i--) if (prof[i].y < CUT && prof[i].y > -4.4) bodyPts.push(prof[i]);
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
  const rBay = (() => { let r = 5; for (let i = 0; i < prof.length - 1; i++) if (prof[i].y >= BAY_FLOOR && prof[i + 1].y < BAY_FLOOR) r = lerp(prof[i].x, prof[i + 1].x, (prof[i].y - BAY_FLOOR) / (prof[i].y - prof[i + 1].y)); return r - 0.1; })();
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
  let parkT = 0, lostT = 0, parkedNow = false, doneThisPark = false, idleT = 0, fast = false;
  /** The hatch is open, or closing, for cargo (never while the gear has it). */
  let bay = false;
  const mouth = new Vector3(), nose = new Vector3();
  let rot = Math.floor(Math.random() * 3);
  let apBase = IRIS_REST, blinkT = -1, nextBlink = rand(3, 6), last = -1;
  let armMode: 'reach' | 'tap' = 'reach', armAz = 0, armFin = 0, armPhase = 0;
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
  let reduced = false, mq: MediaQueryList | null = null;
  try { mq = window.matchMedia('(prefers-reduced-motion: reduce)'); reduced = mq.matches; } catch { /* no matchMedia */ }
  const onMq = () => { reduced = !!mq?.matches; };
  mq?.addEventListener?.('change', onMq);
  let lastCtx: PartsCtx | null = null;

  const readDeploy = () => {
    let n = 0;
    try { n = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--rocket-deploy')) || 0; } catch { /* ignore */ }
    return n;
  };
  const pick = (): 1 | 2 | 3 => {
    const f = debug.force || readDeploy();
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

  // ---- the free probe ----
  const slotWorld = (c: PartsCtx, out: Vector3) => {
    c.rocket.updateWorldMatrix(true, false);
    root.updateWorldMatrix(true, false);
    tmpA.set(0, FLOOR_Y + 8.5, 0);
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
    freeMat.uniforms.uAlpha.value = 1; freeLamp.uniforms.uOpacity.value = 1;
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
  const stepProbe = (c: PartsCtx, dt: number) => {
    if (dt <= 0) return;
    pT += dt;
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
      let most = 1;
      if (wingK < 1 && probe === 'free' && c.rf && pT < WING_WAIT) {
        // (the ship's drawing unit on screen, px, is its model's scale at its depth: not the frame's `u`, which is its size on the pad's plane)
        const rf = c.rf, f = c.camD / (c.camD - pP.z), w = c.toWorld(rf.x, rf.y, pP.z), a = (rf.a * Math.PI) / 180, px = Math.max(1e-6, c.scale * c.fz);
        const dx = ((pP.x - w.x) * f) / px, dy = (-(pP.y - w.y) * f) / px;
        most = wingRoom(dx * Math.sin(a) - dy * Math.cos(a), dx * Math.cos(a) + dy * Math.sin(a), (WING_REACH * PROBE_SCALE * freeBase * f) / px);
      }
      wingK = Math.min(Math.max(wingK, most), wingK + dt / 1.3);
      // left behind: it keeps orbiting for a beat, then fades out over a few seconds
      if (probe === 'left') { leftT += dt; const a = 1 - smooth((leftT - 1.5) / 3); freeMat.uniforms.uAlpha.value = a; freeLamp.uniforms.uOpacity.value = a; freeMat.transparent = true; if (leftT >= 4.5) { free.visible = false; probe = 'cradle'; cradle.grp.visible = true; freeMat.transparent = false; } }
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
    while (i < GLANCE.length - 1 && GLANCE[i][0] < t) i++;
    const [t0, a0] = GLANCE[i - 1], [t1, a1] = GLANCE[i];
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
    lamp.uniforms.uOpacity.value = 0.55 + 0.45 * Math.sin(workT * 4.2) * e3;
    // dish turns toward the planet (eased, tracking, with a slow scan)
    aimAt(c, -1, aimDir);
    aimDir.y = Math.max(aimDir.y, -0.1).valueOf(); aimDir.normalize();
    aimSm.lerp(aimDir, 1 - Math.exp(-0.016 / 0.5)).normalize();
    tmpQ.setFromUnitVectors(Y, aimSm);
    tmpQ2.identity().slerp(tmpQ, smooth(aimK));
    const scan = Math.sin(workT * 0.9) * 0.06 * aimK;
    tmpQ.setFromAxisAngle(tmpA.set(0, 0, 1), scan);
    gimbal.quaternion.copy(tmpQ2).multiply(tmpQ);
  };
  const applyProbe = () => {
    const L = Math.max(0.01, 8.5 * seg(pylonK, 0, 1));
    pylon.scale.y = L; pylon.position.y = FLOOR_Y + L / 2;
    cradle.grp.position.y = FLOOR_Y + L + 1.1;
    // docked on the pylon: wings fold flat against the body
    cradle.wings[0].rotation.z = Math.PI / 2; cradle.wings[1].rotation.z = -Math.PI / 2;
    cradle.wings[0].scale.x = cradle.wings[1].scale.x = 0.35;
    const open = smooth(wingK);
    if (probe !== 'cradle') free.scale.setScalar(freeBase * lerp(DEP_SCALE, PROBE_SCALE, open));
    fp.wings[0].rotation.z = lerp(Math.PI / 2, 0, open); fp.wings[1].rotation.z = -lerp(Math.PI / 2, 0, open);
    fp.wings[0].scale.x = fp.wings[1].scale.x = lerp(0.35, 1, open);
    const blink = 0.5 + 0.5 * Math.sin(workT * 5.5);
    lamp.uniforms.uOpacity.value = probe === 'cradle' ? 0.6 + 0.4 * blink : 0.8;
    free.position.copy(pP); free.quaternion.copy(pQ);
  };
  const applyArm = (c: PartsCtx) => {
    const eA = seg(depK, 0, 0.4), eB = seg(depK, 0.38, 1);
    // plane azimuth and target
    let tx = 0, ty = 0;
    let az = armAz;
    if (armMode === 'reach') {
      aimAt(c, moonPick, aimDir);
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
    // slew the azimuth (shortest way) and the target so a switch is a smooth sweep
    let d = az - armAz; d = Math.atan2(Math.sin(d), Math.cos(d));
    armAz += d * (1 - Math.exp(-0.016 / 0.35));
    armTgt.x += (tx - armTgt.x) * (1 - Math.exp(-0.016 / 0.45)); armTgt.y += (ty - armTgt.y) * (1 - Math.exp(-0.016 / 0.45));
    armPlane.rotation.y = armAz;
    // two-link IK from the shoulder, elbow out
    const dx = armTgt.x - SH_X, dy = armTgt.y - SH_Y;
    const D = clamp(Math.hypot(dx, dy), 1.2, L1 + L2 - 0.15);
    const a1 = Math.acos(clamp((L1 * L1 + D * D - L2 * L2) / (2 * L1 * D), -1, 1));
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
    const open = 0.55 * (0.5 + 0.5 * Math.sin(workT * 2.4)) * eB;
    prongs[0].rotation.z = -open; prongs[1].rotation.z = open;
    // a fin that is being tapped glows a moment
    const tapPulse = armMode === 'tap' ? Math.pow(Math.max(0, Math.sin(armPhase * 5.2)), 6) : 0;
    for (let k = 0; k < 4; k++) finMats[k].uniforms.uGlow.value = k === armFin ? tapPulse * 0.9 * seg(workT, 0.9, 1.4) : 0;
  };

  // ---- the per-frame brain ----
  const update = (c: PartsCtx) => {
    lastCtx = c;
    const now = performance.now() / 1000;
    let dt = last < 0 ? 0 : clamp(now - last, 0, 0.1);
    // The draw loop sleeps while nothing is shown: after a long gap nothing from the last visit survives (no half-stowed hatch, no probe left over from the last flight).
    if (!frozen && last >= 0 && now - last > 0.6) {
      stage = 0; hatchK = 0; depK = 0; aimK = 0; kind = 0; fast = false; bay = false; setKindVisible();
      glanceT = glanceDue = -1; kickT = -1; kickPx = 0; attached.position.set(0, 0, 0); spinParts.position.set(0, 0, 0);
      if (probe !== 'cradle') { probe = 'cradle'; free.visible = false; freeMat.transparent = false; freeMat.uniforms.uAlpha.value = 1; freeLamp.uniforms.uOpacity.value = 1; cradle.grp.visible = true; }
    }
    last = now;
    if (frozen) dt = 0;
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
        if (stage !== 0) { stage = 4; fast = true; }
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
      if (stage === 0 && !bay && !c.cargo && !reduced && !c.stowReq && parkT > DWELL && (!doneThisPark || idleT > REPEAT) && debug.force !== -1 && readDeploy() < 4 && (rf?.show ?? true) && glanceDue < 0 && glanceT < 0) {
        kind = pick(); stage = 1; setKindVisible(); fast = false; idleT = 0; workT = 0; aimK = 0; probe = 'cradle'; pylonK = 0; wingK = 0;
        cradle.grp.visible = true; aimSm.set(0, 1, 0);
        aimAt(c, -1, aimDir); setCapSide(aimDir.x > 0 ? -1 : 1);   // the door swings away from the planet
        if (kind === 3) { armMode = 'reach'; armPhase = 0; moonPick = c.pf && c.pf.moonsOn && c.pf.moons.length && Math.random() < 0.5 ? Math.floor(Math.random() * c.pf.moons.length) : -1; armTgt.set(SH_X, SH_Y + 1); armAz = 0; }
      }
      // The rocket is leaving, or about to: fold everything away at once and let a detached probe go (it is its own body and is not recalled by a rocket that has gone).
      if (stage >= 1 && stage <= 3 && (!parked || c.stowReq)) { stage = 4; fast = true; if (probe === 'free' || probe === 'recall') { probe = 'left'; leftT = 0; } }
      // Safety net: if it is already under way fast and the stow is not done, nothing attached is ever seen out in flight.
      if (stage !== 0 && rf && (Math.hypot(rf.vx, rf.vy) > V_HIDE || rf.fo > 0.6) && !parked) {
        stage = 0; hatchK = 0; depK = 0; aimK = 0; kind = 0; fast = false; doneThisPark = true; idleT = 0; setKindVisible();
        if (probe === 'free' || probe === 'recall') { probe = 'left'; leftT = 0; }
      }
      const k = fast ? FAST : 1;
      if (stage === 1) { hatchK = Math.min(1, hatchK + (dt * k) / T_HATCH_OPEN); if (hatchK >= 1) stage = 2; }
      else if (stage === 2) {
        depK = Math.min(1, depK + (dt * k) / T_DEPLOY);
        if (depK >= 1) { stage = 3; workT = 0; if (kind === 2) { detach(c); push(c); } }
      } else if (stage === 3) {
        workT += dt;
        if (kind === 1) { aimK = Math.min(1, aimK + dt / 1.6); if (workT > W_ANTENNA) stage = 4; }
        else if (kind === 2) {
          if (probe === 'free' && workT > W_PROBE) { probe = 'recall'; recallT = 0; pStart.copy(pP); }
          if (probe === 'cradle' && workT > 1) stage = 4;
        } else {
          armPhase += dt;
          if (armMode === 'reach' && workT > W_ARM_REACH) { armMode = 'tap'; workT = 0; armPhase = 0; armFin = nearestFin(c); }
          else if (armMode === 'tap' && workT > W_ARM_TAP) stage = 4;
        }
      } else if (stage === 4) {
        aimK = Math.max(0, aimK - (fast ? dt / STOW_AIM : dt / 1.2));
        const ready = fast || kind !== 1 || aimK < 0.03;   // a quick stow folds the dish while it turns back
        if (kind === 3 && armMode === 'tap') { armMode = 'reach'; moonPick = -1; }
        const rd = fast ? dt / STOW_RETRACT : dt / T_RETRACT;
        if (ready && !(kind === 2 && (probe === 'free' || probe === 'recall') && !fast)) depK = Math.max(0, depK - rd);
        if (depK <= 0) stage = 5;
      } else if (stage === 5) {
        hatchK = Math.max(0, hatchK - (fast ? dt / STOW_HATCH : dt / T_HATCH_CLOSE));
        if (hatchK <= 0) { stage = 0; doneThisPark = true; idleT = 0; kind = 0; setKindVisible(); fast = false; }
      }
      // pylon follows the probe's state
      if (kind === 2) {
        if (probe === 'cradle') pylonK = depK;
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
        if (glanceT >= GLANCE[GLANCE.length - 1][0] || wide || reduced) glanceT = -1;
      }
    }
    let blinkDepth = 0;
    if (blinkT >= 0) { const b = blinkT; blinkDepth = b < 0.31 ? smooth(b / 0.31) : b < 0.42 ? 1 : 1 - smooth((b - 0.42) / 0.58); }
    shared.uAp.value = apOverride >= 0 ? apOverride : glanceT >= 0 ? glanceAp(glanceT) : apBase * (1 - 0.93 * blinkDepth);
    shared.uGlintA.value = c.spinRoll;
    shared.uWear.value = c.rf?.wear ?? 0;
    if (painted !== scarSeed()) paint(scarSeed());
    applyKick(c, dt);
    shared.uDim.value = c.rf?.dim ?? 0;
    capMat.uniforms.uRoll.value = c.spinRoll; // the cap does not turn with the hull, so its tiles are painted round

    applyHatch();
    if (bay && hatchK >= 1) {
      c.rocket.updateWorldMatrix(true, false);
      root.updateWorldMatrix(true, false);
      root.localToWorld(mouth.set(0, 0.5, 0)); root.localToWorld(nose.set(0, 8, 0));
      mouth.x += c.X; mouth.y += c.Y; nose.x += c.X; nose.y += c.Y;
    }
    if (kind === 1) applyAntenna(c); else if (kind === 2) applyProbe(); else if (kind === 3) applyArm(c);
    if (probe !== 'cradle' || free.visible) { applyProbe(); }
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
    rearm() { doneThisPark = false; idleT = 0; parkT = Math.max(parkT, DWELL + 0.1); },
    state: () => ({ kind, stage, hatchK, depK, aimK, workT, probe, parkT, doneThisPark, reduced, ap: shared.uAp.value, pylonK, wingK, armMode, p: pP.toArray(), freeVisible: free.visible, kickPx, kicks: kick.n, glanceT }),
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
      for (const { m, f } of baseColors) (m.uniforms.uBase.value as Vector3).copy(f(pal));
      lamp.uniforms.uCol.value.set(...pal.accent); freeLamp.uniforms.uCol.value.set(...pal.accent);
    },
    dispose() {
      mq?.removeEventListener?.('change', onMq);
      for (const geo of geos) geo.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
