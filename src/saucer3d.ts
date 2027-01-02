/**
 * The visitor from elsewhere (flight/alien.ts), in the planet's scene, so the planet and its ring hide it for real: a white capsule, smooth
 * and very shiny, with nothing on it: drawn like polished steel on paper, a firm ink line round it, grey under its belly and a dark line of horizon
 * in its skin, or it could not be seen on a pale page at all. It darts and stops dead, and now and then is not there at all. Its beam is white light with grey in it: the page's
 * accent is the planet's and the ship's flame, and stays theirs.
 */
import { CapsuleGeometry, DoubleSide, Group, type IUniform, Mesh, PlaneGeometry, ShaderMaterial, Shape, ShapeGeometry, Vector3 } from 'three';
import type { Palette } from './planet3d';

export type SaucerFrame = {
  /** Window px, and world depth (the planet's axis: nearer the viewer is larger). */
  x: number; y: number; z: number;
  /** Tilt, degrees clockwise, and size (1: 29 px long). */
  a: number; s: number;
  /** There to be seen: it flickers out of sight for a moment when this is off. */
  lights: boolean;
  /** The streak it leaves: its length in px (0: none) and the heading it flies, degrees clockwise from up. */
  streak: number; heading: number;
  /** Its beam: where it lands (window px) and how strong, 0 to 1. */
  beam?: { x: number; y: number; k: number };
};

const LIT_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vW;
  void main() {
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
/** Polished white under the scene's light: shaded round, a hard glint toward the light, the sky above and the dark below it mirrored in its skin. */
const LIT_FS = /* glsl */ `
  precision highp float;
  varying vec3 vN; varying vec3 vW;
  uniform vec3 uCol, uDark, uHi, uInk, uL; uniform float uGloss;
  void main() {
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
    vec3 V = normalize(cameraPosition - vW);
    float d = dot(n, uL), e = dot(reflect(-V, n), uL), rim = 1.0 - clamp(dot(n, V), 0.0, 1.0);
    vec3 R = reflect(-V, n);
    vec3 c = mix(uDark, uCol, smoothstep(-0.9, 0.35, d));
    c = mix(c, uDark, 0.8 * smoothstep(0.05, -0.75, n.y));                     // grey under its belly
    c = mix(c, uInk, 0.6 * (1.0 - smoothstep(0.0, 0.16, abs(R.y + 0.2))));     // the horizon, mirrored: a dark line along it
    c = mix(c, uHi, 0.7 * smoothstep(0.1, 0.8, R.y));                          // the sky above it
    c = mix(c, uHi, uGloss * smoothstep(0.55, 0.97, e));
    // an ink line round it, a good pixel wide at its size (the rim of a round thing is thin: the line has to start well inside it)
    c = mix(c, uInk, 0.95 * smoothstep(0.4, 0.52, rim));
    gl_FragColor = vec4(c, 1.0);
  }
`;
const BEAM_VS = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
/** The beam: narrow at the visitor, wide where it lands. White light with grey bands climbing it and a grey edge, so it shows on a pale page. */
const BEAM_FS = /* glsl */ `
  precision highp float;
  varying vec2 vUv; uniform vec3 uCol, uInk; uniform float uK, uT;
  void main() {
    float v = 1.0 - vUv.y, wide = mix(0.13, 0.5, v), x = abs(vUv.x - 0.5);
    float in_ = 1.0 - smoothstep(wide * 0.8, wide, x), rim = smoothstep(wide * 0.62, wide * 0.86, x) * in_;
    float band = 0.5 + 0.5 * sin(v * 24.0 + uT * 12.0), grey = max(0.55 * rim, 0.3 * band * band);
    gl_FragColor = vec4(mix(uCol, uInk, grey), in_ * mix(0.85, 0.5, v) * mix(0.55, 1.0, max(rim, band)) * uK);
  }
`;

type V3 = [number, number, number];
const mix = (a: V3, b: V3, k: number) => new Vector3(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);

export function createSaucer3D(flat: (c: V3, order: number) => ShaderMaterial, pal: Palette, uL: IUniform) {
  const lit = (gloss: number) => new ShaderMaterial({
    vertexShader: LIT_VS, fragmentShader: LIT_FS, side: DoubleSide,
    uniforms: { uL, uCol: { value: new Vector3() }, uDark: { value: new Vector3() }, uHi: { value: new Vector3() }, uInk: { value: new Vector3() }, uGloss: { value: gloss } },
  });
  const skin = lit(1), trail = flat(pal.ink, 1);
  trail.uniforms.uOpacity!.value = 0.4;
  const beamMat = new ShaderMaterial({
    vertexShader: BEAM_VS, fragmentShader: BEAM_FS, transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { uCol: { value: new Vector3() }, uInk: { value: new Vector3() }, uK: { value: 0 }, uT: { value: 0 } },
  });
  const paint = (p: Palette) => {
    (skin.uniforms.uCol!.value as Vector3).copy(mix(p.paper, [1, 1, 1], 0.6)); (skin.uniforms.uDark!.value as Vector3).copy(mix(p.muted, p.ink, 0.55)); (skin.uniforms.uInk!.value as Vector3).set(p.ink[0], p.ink[1], p.ink[2]); (skin.uniforms.uHi!.value as Vector3).set(1, 1, 1);
    (beamMat.uniforms.uCol!.value as Vector3).set(1, 1, 1); (beamMat.uniforms.uInk!.value as Vector3).set(p.ink[0], p.ink[1], p.ink[2]);
    (trail.uniforms.uCol!.value as Vector3).set(p.ink[0], p.ink[1], p.ink[2]);
  };
  paint(pal);

  const group = new Group(), body = new Group();
  group.visible = false;
  // The capsule, lying along the way it flies: 29 long, 12 through.
  const hullGeo = new CapsuleGeometry(6, 17, 10, 28).rotateZ(Math.PI / 2);
  body.add(new Mesh(hullGeo, skin));
  const tail = new Shape();
  tail.moveTo(-2.6, 0); tail.lineTo(2.6, 0); tail.lineTo(0, -1); tail.closePath();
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
      body.rotation.z = (-f.a * Math.PI) / 180;
      body.visible = f.lights;
      streak.visible = f.streak > 1;
      streak.rotation.z = (-f.heading * Math.PI) / 180;
      streak.scale.set(1, f.streak / f.s, 1);
      const b = f.beam;
      beam.visible = !!b && b.k > 0.01;
      if (b && beam.visible) {
        const tx = (b.x - f.x) / f.s, ty = -(b.y - f.y) / f.s;
        beam.rotation.z = Math.atan2(tx, -ty);
        beam.scale.set(26, Math.hypot(tx, ty) + 4, 1);
        beam.visible = f.lights;
        beamMat.uniforms.uK!.value = b.k; beamMat.uniforms.uT!.value = view.t;
      }
    },
    setPalette: paint,
    dispose() {
      for (const g of [hullGeo, tailGeo, beamGeo]) g.dispose();
      for (const m of [skin, trail, beamMat]) m.dispose();
    },
  };
}
export type Saucer3D = ReturnType<typeof createSaucer3D>;
