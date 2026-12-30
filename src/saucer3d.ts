/**
 * The flying saucer (flight/alien.ts), in the planet's scene, so the planet and its ring hide it for real. A solid like the ship: a turned metal
 * hull under the scene's light, a glass dome, lamps that go round its rim. It tips its top toward the eye, or its belly when it lights its beam:
 * a band of light from under it down to what it is after.
 */
import { CircleGeometry, DoubleSide, Group, type IUniform, LatheGeometry, Mesh, PlaneGeometry, ShaderMaterial, Shape, ShapeGeometry, SphereGeometry, Vector2, Vector3 } from 'three';
import type { Palette } from './planet3d';

export type SaucerFrame = {
  /** Window px, and world depth (the planet's axis: nearer the viewer is larger). */
  x: number; y: number; z: number;
  /** Tilt, degrees clockwise, and size (1: 20 px across). */
  a: number; s: number;
  lights: boolean;
  /** The streak it leaves: its length in px (0: none) and the heading it flies, degrees clockwise from up. */
  streak: number; heading: number;
  /** How far its top is tipped toward the eye, degrees (below 0: its belly); absent: its usual tip. */
  tip?: number;
  /** Its beam: where it lands (window px) and how strong, 0 to 1. */
  beam?: { x: number; y: number; k: number };
};

/** Its usual tip toward the eye, degrees, and how many lamps go round the rim. */
const TIP = 24, LAMPS = 6;

const LIT_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vW;
  void main() {
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
/** Metal or glass under the scene's light: shaded round, a sheen toward the light, darker where it turns away from the eye. */
const LIT_FS = /* glsl */ `
  precision highp float;
  varying vec3 vN; varying vec3 vW;
  uniform vec3 uCol, uDark, uHi, uL; uniform float uGloss;
  void main() {
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
    vec3 V = normalize(cameraPosition - vW);
    float d = dot(n, uL), e = dot(reflect(-V, n), uL), rim = 1.0 - clamp(dot(n, V), 0.0, 1.0);
    vec3 c = mix(uDark, uCol, smoothstep(-0.7, 0.6, d));
    c = mix(c, uHi, uGloss * smoothstep(0.4, 0.97, e));
    c = mix(c, uDark, 0.45 * smoothstep(0.6, 0.95, rim));
    gl_FragColor = vec4(c, 1.0);
  }
`;
const BEAM_VS = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
/** The beam: narrow at the saucer, wide where it lands, bands of light climbing it. */
const BEAM_FS = /* glsl */ `
  precision highp float;
  varying vec2 vUv; uniform vec3 uCol; uniform float uK, uT;
  void main() {
    float v = 1.0 - vUv.y, wide = mix(0.13, 0.5, v), x = abs(vUv.x - 0.5);
    float a = (1.0 - smoothstep(wide * 0.55, wide, x)) * (0.6 + 0.4 * sin(v * 24.0 + uT * 12.0)) * mix(0.9, 0.45, v) * uK;
    gl_FragColor = vec4(uCol, a);
  }
`;

type V3 = [number, number, number];
const mix = (a: V3, b: V3, k: number) => new Vector3(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);

export function createSaucer3D(flat: (c: V3, order: number) => ShaderMaterial, pal: Palette, uL: IUniform) {
  const lit = (gloss: number) => new ShaderMaterial({
    vertexShader: LIT_VS, fragmentShader: LIT_FS, side: DoubleSide,
    uniforms: { uL, uCol: { value: new Vector3() }, uDark: { value: new Vector3() }, uHi: { value: new Vector3() }, uGloss: { value: gloss } },
  });
  const hullMat = lit(0.7), glassMat = lit(1), red = flat(pal.accent, 0), trail = flat(pal.ink, 1);
  trail.uniforms.uOpacity.value = 0.55;
  const beamMat = new ShaderMaterial({
    vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { uCol: { value: new Vector3() }, uK: { value: 0 }, uT: { value: 0 } },
  });
  const paint = (p: Palette) => {
    (hullMat.uniforms.uCol.value as Vector3).copy(mix(p.muted, p.paper, 0.5)); (hullMat.uniforms.uDark.value as Vector3).copy(mix(p.ink, p.muted, 0.6)); (hullMat.uniforms.uHi.value as Vector3).copy(mix(p.paper, [1, 1, 1], 0.8));
    (glassMat.uniforms.uCol.value as Vector3).copy(mix(p.paper, p.accent, 0.3)); (glassMat.uniforms.uDark.value as Vector3).copy(mix(p.accent, p.ink, 0.45)); (glassMat.uniforms.uHi.value as Vector3).set(1, 1, 1);
    (beamMat.uniforms.uCol.value as Vector3).copy(mix(p.accent, p.paper, 0.3));
    for (const [m, c] of [[red, p.accent], [trail, p.ink]] as const) (m.uniforms.uCol.value as Vector3).set(c[0], c[1], c[2]);
  };
  paint(pal);

  const group = new Group(), body = new Group(), spin = new Group();
  group.visible = false;
  body.rotation.order = 'ZXY'; // round its own axis first (the lamps), then tipped toward the eye, then banked on the screen
  // The hull: a disc turned on a lathe, from the middle of its belly out to the rim and back in to the foot of the dome.
  const hullGeo = new LatheGeometry([[0, -2], [2.6, -1.9], [5.6, -1.2], [10, -0.1], [10, 0.35], [5.4, 1.5], [3.5, 1.75]].map(([r, y]) => new Vector2(r, y)), 36);
  const domeGeo = new SphereGeometry(3.7, 20, 10, 0, 2 * Math.PI, 0, Math.PI / 2), lampGeo = new SphereGeometry(0.85, 10, 8), eyeGeo = new CircleGeometry(1.7, 16).rotateX(Math.PI / 2);
  const dome = new Mesh(domeGeo, glassMat);
  dome.position.y = 1.6; dome.scale.y = 1.08;
  const eye = new Mesh(eyeGeo, red);
  eye.position.y = -2.05;
  const lamps = Array.from({ length: LAMPS }, (_, i) => {
    const m = new Mesh(lampGeo, red), a = (i / LAMPS) * 2 * Math.PI;
    m.position.set(7.7 * Math.cos(a), -0.75, 7.7 * Math.sin(a));
    spin.add(m);
    return m;
  });
  body.add(new Mesh(hullGeo, hullMat), dome, eye, spin);
  const tail = new Shape();
  tail.moveTo(-2.2, 0); tail.lineTo(2.2, 0); tail.lineTo(0, -1); tail.closePath();
  const tailGeo = new ShapeGeometry(tail);
  const streak = new Mesh(tailGeo, trail);
  streak.renderOrder = 5; // after the ring: it writes no depth, so a ring drawn later would cover it from behind
  // The beam hangs from the saucer: its top edge at the saucer's middle, turned and stretched to where it lands.
  const beamGeo = new PlaneGeometry(1, 1).translate(0, -0.5, 0);
  const beam = new Mesh(beamGeo, beamMat);
  beam.renderOrder = 5; beam.visible = false;
  group.add(streak, beam, body);

  return {
    group,
    /** `view`: the strip's left edge, where the camera's axis crosses it, the camera's distance, and the time, s. */
    apply(f: SaucerFrame | null, view: { left: number; cx: number; cy: number; camD: number; t: number }) {
      group.visible = !!f;
      if (!f) return;
      const k = view.camD / (view.camD - f.z);
      group.position.set((f.x - view.left - view.cx) / k, -(f.y - view.cy) / k, f.z);
      group.scale.setScalar(f.s / k);
      body.rotation.set(((f.tip ?? TIP) * Math.PI) / 180, 0, (-f.a * Math.PI) / 180);
      spin.rotation.y = view.t * 2.4;
      for (const l of lamps) l.visible = f.lights;
      streak.visible = f.streak > 1;
      streak.rotation.z = (-f.heading * Math.PI) / 180;
      streak.scale.set(1, f.streak / f.s, 1);
      const b = f.beam;
      beam.visible = !!b && b.k > 0.01;
      if (b && beam.visible) {
        const tx = (b.x - f.x) / f.s, ty = -(b.y - f.y) / f.s;
        beam.rotation.z = Math.atan2(tx, -ty);
        beam.scale.set(17, Math.hypot(tx, ty) + 4, 1);
        beamMat.uniforms.uK.value = b.k; beamMat.uniforms.uT.value = view.t;
      }
    },
    setPalette: paint,
    dispose() {
      for (const g of [hullGeo, domeGeo, lampGeo, eyeGeo, tailGeo, beamGeo]) g.dispose();
      for (const m of [hullMat, glassMat, red, trail, beamMat]) m.dispose();
    },
  };
}
export type Saucer3D = ReturnType<typeof createSaucer3D>;
