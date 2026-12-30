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
 * Draw calls: halo, hull, bells, fins (merged, rebuilt only when they move), the two flame shells, the exhaust puffs, and the staging flash.
 * The hull, fin and bell materials are the ship's own shaders with the ship's uniforms (light, palette), with the look's weight their own.
 */
import {
  BoxGeometry, BufferGeometry, CircleGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh,
  PerspectiveCamera, Quaternion, Scene, Shape, ShapeGeometry, ShaderMaterial, Vector3, type WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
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
    for (const [ox, oy] of offs) for (let i = 0; i < p.length; i += 3) out.push(p[i] + ox, p[i + 1] + oy, 0);
    g.dispose();
    body ||= out.length / 3;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(out, 3));
  return { geo, body };
}

/** The staging flash: two short tongues out of the ring's sides, accent with a pale heart. They start inside the hull, which hides their roots. */
function flashGeometry() {
  const pos: number[] = [], heart: number[] = [];
  const tongue = (pts: [number, number][], sg: number, c: number, z: number) => {
    for (let i = 1; i < pts.length - 1; i++) for (const [x, y] of [pts[0], pts[i], pts[i + 1]]) { pos.push(sg * x, y, z); heart.push(c); }
  };
  for (const sg of [1, -1]) {
    tongue([[3, 0.9], [9, 1.5], [14, 0], [9, -1.5], [3, -0.9]], sg, 0, 0);
    tongue([[3, 0.45], [8, 0.7], [10.8, 0], [8, -0.7], [3, -0.45]], sg, 1, 0.1);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aHeart', new Float32BufferAttribute(heart, 1));
  return g;
}
const FLASH_VS = /* glsl */ `
  attribute float aHeart; uniform float uK; varying float vH; varying float vS;
  void main() {
    vH = aHeart;
    vec3 p = position;
    float out_ = max(abs(p.x) - 5.0, 0.0);
    vS = out_ / 9.0;
    p.x = sign(p.x) * (min(abs(p.x), 5.0) + out_ * uK);
    p.y *= 0.5 + 0.5 * uK;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const FLASH_FS = /* glsl */ `
  precision highp float;
  uniform vec3 uA, uB; uniform float uOpacity; varying float vH; varying float vS;
  void main() { gl_FragColor = vec4(mix(uA, uB, vH), uOpacity * (1.0 - 0.6 * vS)); }
`;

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
  /** One frame of the flight's: fins, engines, then `stack` or `fly`; hidden for null, or stacked with no ship drawn. */
  apply(f: BoosterFrame | null, ship: { group: Group; x: number; y: number; roll: number } | null, camD: number, reduced?: boolean): void;
  hide(): void;
  /** Draw the free booster into the planet's canvas in its own scissored pass (nothing while stacked or hidden). Call between the planet's pass and the ship's. */
  paint(renderer: WebGLRenderer, view: BoosterView): void;
  /** After the ship's parts have taken the palette. */
  setPalette(p: Palette): void;
  /** Compile its programs. */
  warm(renderer: WebGLRenderer): void;
  dispose(): void;
}

export function createBooster3D(env: { parts: RocketParts; haloMat: ShaderMaterial; pal: Palette }): Booster3D {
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
      uniforms: { ...src.uniforms, uShade, uFade, uBase: { value: (src.uniforms.uBase.value as Vector3).clone() }, uDecal: { value: 0 }, uSkin: { value: 1 }, uFace: { value: 3 }, uInner: { value: inner }, uWear: { value: 0 }, uDim: { value: 0 } },
    });
    return { m, src };
  };
  const hullMat = like(1, 1), finMat = like(2), bellMat = like(0);
  const v3 = (c: [number, number, number]) => new Vector3(c[0], c[1], c[2]);
  const flashMat = new ShaderMaterial({
    vertexShader: FLASH_VS, fragmentShader: FLASH_FS, transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { uA: { value: v3(env.pal.accent) }, uB: { value: v3(env.pal.core) }, uOpacity: { value: 0 }, uK: { value: 0 } },
  });

  // ---- meshes ----
  const root = new Group(), rolling = new Group();
  const haloG = haloGeometry();
  const halo = new Mesh(haloG.geo, env.haloMat);
  halo.position.z = -11.6;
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
  const flame = createFlame3D(env.pal);
  root.add(halo, rolling, flame.group, flash);
  root.visible = false;
  const scene = new Scene(), camera = new PerspectiveCamera(20, 1, 100, 6000);

  // ---- fins ----
  let finFold = NaN, finTilt = NaN;
  const m4 = new Matrix4(), m = new Matrix4(), v = new Vector3();
  function setFins(fold: number, tilt: number) {
    if (Math.abs(fold - finFold) < 1e-3 && Math.abs(tilt - finTilt) < 0.05) return;
    finFold = fold; finTilt = tilt;
    const n = base.p.length / 3;
    // right, left, front, back: each turned to its azimuth, hinged at the hull
    [0, 180, -90, 90].forEach((az, k) => {
      m4.makeRotationY(az * D2R)
        .multiply(m.makeTranslation(R_HULL + 0.35 * fold, FIN_Y, 0))
        .multiply(m.makeRotationY((fold * Math.PI) / 2))
        .multiply(m.makeTranslation((-FIN / 2) * fold, 0, 0))
        // the two side fins tilt the same way on screen
        .multiply(m.makeRotationX((az === 180 ? -1 : 1) * tilt * (1 - fold) * D2R));
      for (let i = 0; i < n; i++) {
        const j = (k * n + i) * 3;
        v.fromArray(base.p, i * 3).applyMatrix4(m4).toArray(finP.array as Float32Array, j);
        v.fromArray(base.n, i * 3).transformDirection(m4).toArray(finN.array as Float32Array, j);
      }
    });
    finP.needsUpdate = finN.needsUpdate = true;
    haloG.geo.setDrawRange(0, fold > 0.5 ? haloG.body : Infinity);
  }
  setFins(0, 0);

  // ---- engines ----
  let throttle = 0, spread = 0, flashK = 0, len = 0;
  const f3: Flame3 = { len: 0, wid: 1, th: 0, dying: 0, e: 0.8, brake: false, flick: 1, core: 0.62, parts: 1 };
  /** Place the flame and step its puffs: `rx, ry` is the window point on the camera's axis, `by` the booster's middle, `u` its px per unit. */
  function burn(at: At, rx: number, ry: number, by: number, u: number, a: number, fz: number) {
    len = throttle <= 0.005 ? 0 : (lerp(0.5, 2.0, throttle) + 0.4 * spread * throttle) * Math.min(1, throttle / 0.12);
    const down = Math.cos(a * D2R);
    if (at.ground !== undefined && down > 0.3) len = Math.min(len, Math.max(0.1, (at.ground - by - HALF_LEN * u * down) / (down * u * FLAME_LEN)));
    f3.len = len; f3.wid = lerp(0.5, 1.75, spread); f3.th = throttle * 1.15; f3.brake = throttle > 0.8 && spread > 0.5;
    const opacity = Math.min(1, throttle / 0.1) * (1 - 0.5 * (at.fade ?? 0));
    flame.update(f3, { t: at.t, opacity, reduced: !!at.reduced, base: -HALF_LEN });
    root.updateWorldMatrix(true, true);
    flame.tick({ t: at.t, f: f3, opacity, reduced: !!at.reduced, fz, rx, ry, ppu: u, rocket: root, base: -HALF_LEN, puffsIn: at.puffs, hide: false });
    flash.visible = flashK > 0.01;
    flashMat.uniforms.uK.value = 0.35 + 0.65 * flashK; flashMat.uniforms.uOpacity.value = flashK;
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
  }

  const api: Booster3D = {
    get free() { return free; },
    fins: setFins,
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
      rolling.rotation.y = (at.roll + (carry?.roll ?? 0) * w) * D2R;
      seen.x = x; seen.y = y; seen.u = u;
      burn(at, x, y, y, u, at.a, fz);
    },
    apply(f, under, camD, reduced) {
      if (!f || (f.stacked && !under)) { hide(); return; }
      api.fins(f.finFold, f.finTilt);
      api.engines(f.throttle, f.spread, f.flash);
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
        const k = i * 16, px = cx + at[k + 12] * fz, py = cy - at[k + 13] * fz, r = at[k] * fz * 1.6 + 2;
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
      for (const { m: own, src } of [hullMat, finMat, bellMat]) (own.uniforms.uBase.value as Vector3).copy(src.uniforms.uBase.value as Vector3);
      flashMat.uniforms.uA.value.set(...p.accent); flashMat.uniforms.uB.value.set(...p.core);
      flame.setPalette(p);
      soot.setInk(p.ink);
    },
    warm(renderer) {
      if (root.parent && root.parent !== scene) return;   // stacked: the ship's own compile covers it
      scene.add(root, flame.puffs);
      const was = root.visible;
      root.visible = flash.visible = true; flame.warm();
      try { renderer.compile(scene, camera); } catch { /* a lost context */ }
      root.visible = was; flash.visible = false;
    },
    dispose() {
      root.removeFromParent(); flame.puffs.removeFromParent(); soot.dispose();
      haloG.geo.dispose(); hull.geometry.dispose(); bells.geometry.dispose(); lattice.dispose(); finGeo.dispose(); flash.geometry.dispose();
      hullMat.m.dispose(); finMat.m.dispose(); bellMat.m.dispose(); flashMat.dispose(); flame.dispose();
    },
  };
  return api;
}
