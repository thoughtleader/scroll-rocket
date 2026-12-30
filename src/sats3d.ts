/**
 * The satellites, the rocks that come for them and the pieces of both (core/swarm), in the planet's scene, so the planet and its ring hide them for
 * real. Small solids under the scene's light like the saucer's hull: a silver body with two black panels, dark grey lumpy rocks, and shards in
 * silver, black and rock. No accent: that is the planet's and the ship's flame. Whatever comes apart flashes white, with a ring that opens out.
 */
import { BoxGeometry, CircleGeometry, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, type IUniform, Mesh, Object3D, RingGeometry, ShaderMaterial, TetrahedronGeometry, Vector3 } from 'three';
import { clamp, smooth } from './core/math';
import { scrollTarget } from './ScrollTarget';
import { PIECES, ROCKS, SATS, type Point, type Swarm } from './core/swarm';
import type { Palette, PlanetFrame } from './planet3d';

/** The hull's shaders, as the saucer's (saucer3d): shaded round, a sheen toward the light, darker where it turns away from the eye. */
const LIT_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vW;
  void main() {
    vN = normalize(mat3(modelMatrix) * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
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
/** The same, placing each shard by its own matrix. */
const SHARD_VS = /* glsl */ `
  varying vec3 vN; varying vec3 vW;
  void main() {
    mat4 m = modelMatrix * instanceMatrix;
    vN = normalize(mat3(m) * normal);
    vec4 w = m * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
/** How long a flash lasts, s, and over how long a piece burns away at its end. */
const FLASH = 0.5, BURN = 8;
/** A rock's radius, px: a little bigger than a satellite. */
const ROCK = 6.5;

type V3 = [number, number, number];
const mix = (a: V3, b: V3, k: number) => new Vector3(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
export type SatsView = { left: number; cx: number; cy: number; camD: number };

export function createSats3D(flat: (c: V3, order: number) => ShaderMaterial, pal: Palette, uL: IUniform) {
  const lit = (gloss: number, vs = LIT_VS) => new ShaderMaterial({
    vertexShader: vs, fragmentShader: LIT_FS, side: DoubleSide,
    uniforms: { uL, uCol: { value: new Vector3() }, uDark: { value: new Vector3() }, uHi: { value: new Vector3() }, uGloss: { value: gloss } },
  });
  // One slot each for where a satellite is drawn: allocated here, filled every frame, read by the press test (flight/sats).
  scrollTarget.satsSeen = Array.from({ length: SATS }, () => ({ x: 0, y: 0, on: false }));
  const silver = lit(0.75), black = lit(1), silverBits = lit(0.75, SHARD_VS), blackBits = lit(1, SHARD_VS), stone = lit(0.12), stoneBits = lit(0.12, SHARD_VS);
  const group = new Group();
  group.visible = false;

  const bodyGeo = new BoxGeometry(4.4, 4, 4), panelGeo = new BoxGeometry(5.6, 0.4, 3.6), armGeo = new BoxGeometry(14.4, 0.6, 0.6);
  const sats = Array.from({ length: SATS }, () => {
    const g = new Group(), left = new Mesh(panelGeo, black), right = new Mesh(panelGeo, black);
    left.position.x = -5.6; right.position.x = 5.6;
    g.add(new Mesh(bodyGeo, silver), new Mesh(armGeo, silver), left, right);
    g.visible = false;
    group.add(g);
    return g;
  });

  const shardGeo = new TetrahedronGeometry(2);
  const bits = [new InstancedMesh(shardGeo, silverBits, PIECES / 2), new InstancedMesh(shardGeo, blackBits, PIECES / 2), new InstancedMesh(shardGeo, stoneBits, PIECES)];
  for (const b of bits) { b.frustumCulled = false; b.count = 0; group.add(b); }

  // a lump: each corner of a twenty-sided solid pushed out or in by its own place, so the faces still meet, and lit flat
  const rockGeo = new IcosahedronGeometry(1, 1), at = rockGeo.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const x = at.getX(i), y = at.getY(i), z = at.getZ(i), k = 1 + 0.3 * Math.sin(5.1 * x + 9.7 * y + 7.3 * z);
    at.setXYZ(i, x * k, y * k * 0.85, z * k);
  }
  rockGeo.computeVertexNormals();
  const rocks = Array.from({ length: ROCKS }, () => { const m = new Mesh(rockGeo, stone); m.visible = false; group.add(m); return m; });

  const coreGeo = new CircleGeometry(1, 20), ringGeo = new RingGeometry(0.86, 1, 28);
  const flashes = Array.from({ length: 8 }, () => {
    const core = flat([1, 1, 1], 1), ring = flat(pal.muted, 1);
    const a = new Mesh(coreGeo, core), b = new Mesh(ringGeo, ring), g = new Group();
    a.renderOrder = 6; b.renderOrder = 5;
    g.add(a, b); g.visible = false;
    group.add(g);
    return { g, a, b, core, ring };
  });

  const paint = (p: Palette) => {
    const set = (m: ShaderMaterial, col: Vector3, dark: Vector3, hi: Vector3) => {
      (m.uniforms.uCol.value as Vector3).copy(col); (m.uniforms.uDark.value as Vector3).copy(dark); (m.uniforms.uHi.value as Vector3).copy(hi);
    };
    for (const m of [silver, silverBits]) set(m, mix(p.muted, p.paper, 0.55), mix(p.ink, p.muted, 0.55), mix(p.paper, [1, 1, 1], 0.85));
    for (const m of [black, blackBits]) set(m, mix(p.ink, p.muted, 0.25), mix(p.ink, [0, 0, 0], 0.3), new Vector3(1, 1, 1));
    for (const m of [stone, stoneBits]) set(m, mix(p.ink, p.muted, 0.55), mix(p.ink, [0, 0, 0], 0.4), mix(p.muted, p.paper, 0.35));
    for (const f of flashes) (f.ring.uniforms.uCol.value as Vector3).copy(mix(p.muted, p.ink, 0.25));
  };
  paint(pal);

  const dummy = new Object3D();
  return {
    group,
    /** Places are from the planet's middle: they go where the planet is drawn, and grow and shrink with it. */
    apply(sw: Swarm | null, pf: PlanetFrame | null, view: SatsView) {
      group.visible = !!sw && !!pf;
      if (!sw || !pf) return;
      const m = (pf.Rw * view.camD) / (view.camD - pf.zp) / sw.r, gather = pf.gather ?? 0;
      // As the planet leaves it gathers them in: one after another (`at`, 0 the first to 1 the last) each swings in round behind it, smaller as it goes, and is gone.
      // Where the last one placed is drawn, window px, and whether the planet's disc leaves it in view.
      let sx = 0, sy = 0, front = false;
      const place = (o: Object3D, p: Point, s: number, at = 0) => {
        const f = gather > 0 ? smooth(clamp(gather * 1.7 - 0.7 * at, 0, 1)) : 0, c = Math.cos(1.3 * f), sn = Math.sin(1.3 * f), in_ = 1 - 0.75 * f;
        const x = (p.x * c - p.y * sn) * in_, y = (p.x * sn + p.y * c) * in_, pz = p.z + (-1.4 * sw.r - p.z) * f;
        const z = pf.zp + (pz * pf.Rw) / sw.r, k = view.camD / (view.camD - z);
        sx = pf.cx + x * m; sy = pf.cy + y * m; front = pz >= 0 || Math.hypot(x, y) >= sw.r;
        o.position.set((sx - view.left - view.cx) / k, -(sy - view.cy) / k, z);
        o.scale.setScalar((s * (1 - f) ** 0.7 * m) / k);
      };
      for (let i = 0; i < sats.length; i++) {
        const b = sw.sats[i], g = sats[i], seen = scrollTarget.satsSeen[i];
        g.visible = b.live;
        seen.on = false;
        if (!b.live) continue;
        place(g, b, Math.min(1, 0.3 + b.age * 1.4), Math.min(1, i / 4));
        seen.x = sx; seen.y = sy; seen.on = front && gather === 0;
        g.rotation.set(0.55 + 0.35 * Math.sin(b.turn * 0.6), 0.6 * Math.sin(b.turn), 0.35);
      }
      for (let i = 0; i < rocks.length; i++) {
        const k = sw.rocks[i], g = rocks[i];
        g.visible = k.live;
        if (!k.live) continue;
        place(g, k, ROCK * Math.min(1, 0.2 + k.age * 1.6));
        g.rotation.set(k.turn, k.turn * 0.6, i * 2);
      }
      bits[0].count = bits[1].count = bits[2].count = 0;
      for (let i = 0; i < sw.pieces.length; i++) {
        const b = sw.pieces[i];
        if (!b.live) continue;
        const mesh = bits[b.kind ? 2 : i & 1];
        // no two the same size, and each burns away at its end
        place(dummy, b, b.size * (0.65 + 0.2 * (i % 4)) * Math.min(1, (b.life - b.age) / BURN), (i % 12) / 12);
        dummy.rotation.set(b.turn, b.turn * 0.7, i);
        dummy.updateMatrix();
        mesh.setMatrixAt(mesh.count++, dummy.matrix);
      }
      for (const b of bits) b.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < flashes.length; i++) {
        const f = sw.bursts[i], o = flashes[i], k = f.age / (FLASH * Math.sqrt(f.size));
        o.g.visible = k < 1;
        if (k >= 1) continue;
        place(o.g, f, f.size);
        const out = 1 - (1 - k) ** 3;
        o.a.scale.setScalar(3 + 7 * out); o.core.uniforms.uOpacity.value = 1 - k;
        o.b.scale.setScalar(5 + 13 * out); o.ring.uniforms.uOpacity.value = 0.8 * (1 - k);
      }
    },
    setPalette: paint,
    dispose() {
      for (const g of [bodyGeo, panelGeo, armGeo, shardGeo, rockGeo, coreGeo, ringGeo]) g.dispose();
      for (const b of bits) b.dispose();
      for (const m of [silver, black, silverBits, blackBits, stone, stoneBits, ...flashes.flatMap((f) => [f.core, f.ring])]) m.dispose();
    },
  };
}
export type Sats3D = ReturnType<typeof createSats3D>;
