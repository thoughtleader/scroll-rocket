/**
 * The satellites, the rocks that come for them and the pieces of both (core/swarm), in the planet's scene, so the planet and its ring hide them for
 * real. Small solids under the scene's light like the saucer's hull: a silver body with two black panels, dark grey rocks, and shards in
 * silver, black and rock. No accent: that is the planet's and the ship's flame. Whatever comes apart flashes white, with a ring that opens out.
 * A satellite leaves the hatch folded and opens its panels once clear (assets/satellite-fold). The two rocks are a long stone and a two-lobed one,
 * hard-faceted and turning end over end, so that neither is taken for a moon (assets/rocks). Among the shards the biggest pieces show what broke:
 * a panel, a bent panel and the body of a satellite; a fin, two lengths of hull and the porthole's ring of the ship (assets/wreckage).
 * A relay's answer is a short white light on one satellite's body (assets/gear-jobs); the panel the ship goes after is drawn where the ship has it (core/state gear).
 * None of them is drawn on the corner button: one that comes by it passes behind, smaller as it nears and gone before it is there (core/keepout).
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, DoubleSide, Group, InstancedMesh, type IUniform, Mesh, Object3D, RingGeometry, ShaderMaterial, TetrahedronGeometry, Vector2, Vector3, Vector4 } from 'three';
import { rocks as STONES } from './assets/rocks';
import { armKeys, clearPose, driftKeys, foldKeys, glint, hinges, orientKeys, releasePose, sample } from './assets/satellite-fold';
import { fragmentGloss, fragments } from './assets/wreckage';
import { relay, relayOptics } from './assets/gear-jobs';
import { FLASH_REACH, SAT_REACH, SHARD_REACH, reachOf, shy } from './core/keepout';
import { clamp, smooth } from './core/math';
import { gear } from './core/state';
import { scrollTarget } from './ScrollTarget';
import { PARTS, PIECES, ROCKS, SATS, type Point, type Swarm } from './core/swarm';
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
/** The white light of a relay on a satellite's body: its radius in the satellite's own units, and how soft its edge is against that (assets/gear-jobs). */
const SPOT = relay[1][5], SPOT_EDGE = relayOptics.edge / SPOT;
const LIT_FS = /* glsl */ `
  precision highp float;
  varying vec3 vN; varying vec3 vW;
  uniform vec3 uCol, uDark, uHi, uL; uniform float uGloss, uGlint; uniform vec2 uRamp; uniform vec4 uSpot;
  void main() {
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
    vec3 V = normalize(cameraPosition - vW);
    float d = dot(n, uL), e = dot(reflect(-V, n), uL), rim = 1.0 - clamp(dot(n, V), 0.0, 1.0);
    // (uRamp: over how much of the turn from the light a face goes dark; narrow, and a faceted stone is light or dark face by face)
    vec3 c = mix(uDark, uCol, smoothstep(uRamp.x, uRamp.y, d));
    c = mix(c, uHi, uGloss * smoothstep(0.4, 0.97, e));
    c = mix(c, uDark, 0.45 * smoothstep(0.6, 0.95, rim));
    // (uGlint: a panel that catches the light, for a moment)
    c = mix(c, uHi, uGlint);
    // (uSpot: a relay's answer, a small white light at (x, y) of this radius and strength, on a body gone darker round it for that moment)
    c = mix(c, uDark, ${relayOptics.caseShade.toFixed(2)} * uSpot.w);
    c = mix(c, vec3(1.0), uSpot.w * (1.0 - smoothstep(uSpot.z * ${(1 - SPOT_EDGE).toFixed(3)}, uSpot.z * ${(1 + SPOT_EDGE).toFixed(3)}, length(vW.xy - uSpot.xy))));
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
/** A satellite has done opening and coming round by this age, ms (the last key of assets/satellite-fold). */
const OPENED = orientKeys[orientKeys.length - 1][0];
/** The first strike's flash at full strength: this much bigger again, and its ring a little heavier (the inner radius of a ring of 1; the others' is 0.86). */
const HARD_BIG = 0.45, HARD_RING = 0.82;
/** How much wider than it starts a flash's ring has opened by its end, in the px it is modelled in. */
const FLASH_OPENS = 13;

/** A solid from loose triangles (assets): every face lit flat. */
export function solid(positions: Float32Array) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

type V3 = [number, number, number];
const mix = (a: V3, b: V3, k: number) => new Vector3(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
export type SatsView = { left: number; cx: number; cy: number; camD: number };

export function createSats3D(flat: (c: V3, order: number) => ShaderMaterial, pal: Palette, uL: IUniform) {
  const lit = (gloss: number, vs = LIT_VS, lo = -0.7, hi = 0.6) => new ShaderMaterial({
    vertexShader: vs, fragmentShader: LIT_FS, side: DoubleSide,
    uniforms: { uL, uCol: { value: new Vector3() }, uDark: { value: new Vector3() }, uHi: { value: new Vector3() }, uGloss: { value: gloss }, uGlint: { value: 0 }, uRamp: { value: new Vector2(lo, hi) }, uSpot: { value: new Vector4() } },
  });
  // One slot each for where a satellite is drawn: allocated here, filled every frame, read by the press test (flight/sats).
  scrollTarget.satsSeen = Array.from({ length: SATS }, () => ({ x: 0, y: 0, on: false }));
  const silver = lit(0.75), black = lit(1), silverBits = lit(0.75, SHARD_VS), blackBits = lit(1, SHARD_VS), stoneBits = lit(0.12, SHARD_VS);
  // The rocks' own stone: a narrow ramp, so each face is light or dark and the facets show as it turns.
  const stone = lit(0.12, LIT_VS, -0.2, 0.3);
  // The one panel that catches the light: black like the rest, and only ever on one satellite at a time (they leave 1.9 s apart, it lasts an eighth of one).
  const glinting = lit(1);
  // The one body that shows a relay's white light: silver like the rest, and only ever one satellite at a time.
  const pulsing = lit(0.75);
  // The pieces that show what broke are duller than the shards, or a fin and a broken panel would flash white as they turn over.
  const partMats = { black: lit(fragmentGloss.black, SHARD_VS), silver: lit(fragmentGloss.silver, SHARD_VS), stone: stoneBits };
  const group = new Group();
  group.visible = false;

  // Four boxes: the body, the bar across it, and a panel hinged at each end of the body (assets/satellite-fold).
  const bodyGeo = new BoxGeometry(4.4, 4, 4), panelGeo = new BoxGeometry(5.6, 0.4, 3.6), armGeo = new BoxGeometry(14.4, 0.6, 0.6);
  const sats = Array.from({ length: SATS }, () => {
    const g = new Group(), body = new Mesh(bodyGeo, silver), arm = new Mesh(armGeo, silver), left = new Mesh(panelGeo, black), right = new Mesh(panelGeo, black);
    left.position.x = -5.6; right.position.x = 5.6;
    g.add(body, arm, left, right);
    g.visible = false;
    group.add(g);
    return { g, body, arm, panels: [left, right] };
  });
  // Never shown: in the scene so that the warm-up (planet3d) draws the glinting panel's material once before a panel wears it.
  const warmGlint = new Mesh(panelGeo, glinting);
  warmGlint.visible = false;
  group.add(warmGlint);
  // The same for the body that shows the relay's light.
  const warmPulse = new Mesh(bodyGeo, pulsing);
  warmPulse.visible = false;
  group.add(warmPulse);

  const shardGeo = new TetrahedronGeometry(2);
  const bits = [new InstancedMesh(shardGeo, silverBits, PIECES / 2), new InstancedMesh(shardGeo, blackBits, PIECES / 2), new InstancedMesh(shardGeo, stoneBits, PIECES)];
  // One batch for each piece that shows what broke: as many as there are satellites, or the one ship.
  const parts = PARTS.map((name) => new InstancedMesh(solid(fragments[name].positions), partMats[fragments[name].material], SATS));
  // How far each solid reaches from its middle (worked out once, here): what passes the corner button is drawn no bigger than the room it has there.
  const partReach = PARTS.map((name) => reachOf(fragments[name].positions)), rockReach = STONES.map((k) => reachOf(k.positions));
  for (const b of [...bits, ...parts]) { b.frustumCulled = false; b.count = 0; group.add(b); }

  // The two stones, one mesh each; a rock wears the one it was thrown as (core/swarm), and turns about that stone's own axis.
  const rockGeos = STONES.map((k) => solid(k.positions)), rockAxes = STONES.map((k) => new Vector3(...k.axis).normalize());
  const rocks = Array.from({ length: ROCKS }, (_, i) => { const m = new Mesh(rockGeos[i % rockGeos.length], stone); m.visible = false; group.add(m); return m; });

  // (the flash's ring is FLASH_REACH wide at its start and opens to FLASH_REACH + FLASH_OPENS: core/keepout has the first, for what passes the button)
  const coreGeo = new CircleGeometry(1, 20), ringGeo = new RingGeometry(0.86, 1, 28), hardRingGeo = new RingGeometry(HARD_RING, 1, 28);
  const flashes = Array.from({ length: 8 }, () => {
    const core = flat([1, 1, 1], 1), ring = flat(pal.muted, 1);
    const a = new Mesh(coreGeo, core), b = new Mesh(ringGeo, ring), g = new Group();
    a.renderOrder = 6; b.renderOrder = 5;
    g.add(a, b); g.visible = false;
    group.add(g);
    return { g, a, b, core, ring };
  });
  // Never shown either: the thick ring of the first strike, for the warm-up.
  const warmRing = new Mesh(hardRingGeo, flashes[0].ring);
  warmRing.visible = false;
  group.add(warmRing);
  // A flash's ring: grey, and for the first strike nearer ink.
  const ringSoft = new Vector3(), ringHard = new Vector3();

  const paint = (p: Palette) => {
    const set = (m: ShaderMaterial, col: Vector3, dark: Vector3, hi: Vector3) => {
      (m.uniforms.uCol.value as Vector3).copy(col); (m.uniforms.uDark.value as Vector3).copy(dark); (m.uniforms.uHi.value as Vector3).copy(hi);
    };
    for (const m of [silver, pulsing, silverBits, partMats.silver]) set(m, mix(p.muted, p.paper, 0.55), mix(p.ink, p.muted, 0.55), mix(p.paper, [1, 1, 1], 0.85));
    for (const m of [black, blackBits, partMats.black]) set(m, mix(p.ink, p.muted, 0.25), mix(p.ink, [0, 0, 0], 0.3), new Vector3(1, 1, 1));
    // (a panel that catches the light goes toward the silver's own highlight)
    set(glinting, mix(p.ink, p.muted, 0.25), mix(p.ink, [0, 0, 0], 0.3), mix(p.paper, [1, 1, 1], 0.85));
    set(stoneBits, mix(p.ink, p.muted, 0.55), mix(p.ink, [0, 0, 0], 0.4), mix(p.muted, p.paper, 0.35));
    // (the rocks: the faces toward the light a clear step lighter than the rest, and both still grey)
    set(stone, mix(p.muted, p.paper, 0.1), mix(p.ink, [0, 0, 0], 0.4), mix(p.muted, p.paper, 0.35));
    ringSoft.copy(mix(p.muted, p.ink, 0.25)); ringHard.copy(mix(p.muted, p.ink, 0.8));
  };
  paint(pal);

  const dummy = new Object3D(), TOWARD = new Vector3(0, 0, 1);
  return {
    group,
    /** Places are from the planet's middle: they go where the planet is drawn, and grow and shrink with it. */
    apply(sw: Swarm | null, pf: PlanetFrame | null, view: SatsView) {
      group.visible = !!sw && !!pf;
      if (!sw || !pf) return;
      const m = (pf.Rw * view.camD) / (view.camD - pf.zp) / sw.r, gather = pf.gather ?? 0;
      // As the planet leaves it gathers them in: one after another (`at`, 0 the first to 1 the last) each swings in round behind it, smaller as it goes, and is gone.
      // Where the last one placed is drawn, window px, and whether the planet's disc leaves it in view. `reach`: how far it reaches from its middle at scale 1
      // (0: not given). By the corner button it is drawn smaller, never bigger than the room it has, and not at all on the button (core/keepout shy).
      let sx = 0, sy = 0, front = false;
      const btn = scrollTarget.button;
      const place = (o: Object3D, p: Point, s: number, at = 0, reach = 0) => {
        const f = gather > 0 ? smooth(clamp(gather * 1.7 - 0.7 * at, 0, 1)) : 0, c = Math.cos(1.3 * f), sn = Math.sin(1.3 * f), in_ = 1 - 0.75 * f;
        const x = (p.x * c - p.y * sn) * in_, y = (p.x * sn + p.y * c) * in_, pz = p.z + (-1.4 * sw.r - p.z) * f;
        const z = pf.zp + (pz * pf.Rw) / sw.r, k = view.camD / (view.camD - z);
        sx = pf.cx + x * m; sy = pf.cy + y * m; front = pz >= 0 || Math.hypot(x, y) >= sw.r;
        o.position.set((sx - view.left - view.cx) / k, -(sy - view.cy) / k, z);
        const drawn = s * (1 - f) ** 0.7 * m;
        o.scale.setScalar(((btn.on && reach > 0 ? shy(sx, sy, drawn * reach, btn, btn.clear, btn.fade) : 1) * drawn) / k);
      };
      for (let i = 0; i < sats.length; i++) {
        const b = sw.sats[i], s = sats[i], g = s.g, seen = scrollTarget.satsSeen[i];
        g.visible = b.live;
        seen.on = false;
        if (!b.live) continue;
        place(g, b, Math.min(1, 0.3 + b.age * 1.4), Math.min(1, i / 4), SAT_REACH);
        seen.x = sx; seen.y = sy; seen.on = front && gather === 0;
        // the way it lies once it is out: turning slowly over
        const ms = b.age * 1000, lx = 0.55 + 0.35 * Math.sin(b.turn * 0.6), ly = 0.6 * Math.sin(b.turn), lz = 0.35;
        if (ms >= OPENED) g.rotation.set(lx, ly, lz);
        else {
          // It leaves the hatch folded, its two panels standing up beside the body, and drifts clear turning gently; then the panels swing out on
          // their hinges, pass level and settle, the bar drawn out between them; and it comes round to the way it will lie as the next one leaves.
          const drift = sample(driftKeys, ms), to = sample(orientKeys, ms);
          const px = releasePose[0] + (clearPose[0] - releasePose[0]) * drift, py = releasePose[1] + (clearPose[1] - releasePose[1]) * drift, pz = releasePose[2] + (clearPose[2] - releasePose[2]) * drift;
          g.rotation.set(px + (lx - px) * to, py + (ly - py) * to, pz + (lz - pz) * to);
        }
        const fold = ms >= OPENED ? 0 : sample(foldKeys, ms);
        for (let h = 0; h < 2; h++) {
          const hinge = hinges[h], a = hinge.open + (hinge.folded - hinge.open) * fold, panel = s.panels[h];
          panel.rotation.z = a;
          panel.position.set(hinge.pivot[0] + hinge.offset[0] * Math.cos(a), hinge.offset[0] * Math.sin(a), 0);
        }
        s.arm.scale.x = sample(armKeys, ms);
        // now and then the right panel catches the light as it swings through the angle for it: silver for a moment, no more
        const shine = b.glint && ms > glint.armMs && ms < glint.endMs, right = s.panels[1];
        if (shine) glinting.uniforms.uGlint.value = sample(glint.keys, ms);
        if ((right.material === glinting) !== shine) right.material = shine ? glinting : black;
        // a relay's answer: the white light in the middle of its body, where it is drawn
        const lit = i === gear.lit && gear.white > 0.004;
        if (lit) (pulsing.uniforms.uSpot.value as Vector4).set(g.position.x, g.position.y, SPOT * g.scale.x, gear.white);
        if ((s.body.material === pulsing) !== lit) s.body.material = lit ? pulsing : silver;
      }
      for (let i = 0; i < rocks.length; i++) {
        const k = sw.rocks[i], g = rocks[i];
        g.visible = k.live;
        if (!k.live) continue;
        const which = k.shape % STONES.length, shape = STONES[which];
        place(g, k, ROCK * Math.min(1, 0.2 + k.age * 1.6), 0, rockReach[which]);
        if (g.geometry !== rockGeos[which]) g.geometry = rockGeos[which];
        // end over end about an axis a little off the line of sight: the long stone always shows its length, and both show their facets turning
        g.quaternion.setFromAxisAngle(rockAxes[which], shape.phase + shape.rate * k.age);
      }
      for (const b of bits) b.count = 0;
      for (const b of parts) b.count = 0;
      // (the panel the ship goes after is not where the swarm has it: it is drawn below, where the ship has it)
      const gp = gear.panel, taken = gp.on === 2 || (gp.on === 1 && gear.staged) ? gp.i : -1;
      for (let i = 0; i < sw.pieces.length; i++) {
        const b = sw.pieces[i];
        if (!b.live || i === taken) continue;
        const part = b.shape > 0 ? parts[b.shape - 1] : null, mesh = part ?? bits[b.kind ? 2 : i & 1];
        if (part && part.count >= SATS) continue;
        // no two shards the same size (a piece that shows what broke is the size it was), and each burns away at its end
        place(dummy, b, b.size * (part ? 1 : 0.65 + 0.2 * (i % 4)) * Math.min(1, (b.life - b.age) / BURN), (i % 12) / 12, part ? partReach[b.shape - 1] : SHARD_REACH);
        dummy.rotation.set(b.turn, b.turn * 0.7, i);
        dummy.updateMatrix();
        mesh.setMatrixAt(mesh.count++, dummy.matrix);
      }
      if (gp.on === 2 && gather === 0 && parts[0].count < SATS) {
        const k = view.camD / (view.camD - gp.wz), panel = parts[0];
        // (in the ship's claw it is where the ship has it, and that is above the button; should it ever be beside it, it passes behind like the rest)
        const drawn = gp.size * m, near = btn.on ? shy(view.left + view.cx + gp.wx * k, view.cy - gp.wy * k, drawn * partReach[0], btn, btn.clear, btn.fade) : 1;
        dummy.position.set(gp.wx, gp.wy, gp.wz); dummy.scale.setScalar((near * drawn) / k); dummy.rotation.set(gp.turn, gp.turn * 0.7, gp.i);
        dummy.rotateOnWorldAxis(TOWARD, gp.roll);   // (in a claw it turns on the page with the ship that has it)
        dummy.updateMatrix();
        panel.setMatrixAt(panel.count++, dummy.matrix);
      }
      for (const b of bits) b.instanceMatrix.needsUpdate = true;
      for (const b of parts) { b.visible = b.count > 0; if (b.count) b.instanceMatrix.needsUpdate = true; }
      for (let i = 0; i < flashes.length; i++) {
        const f = sw.bursts[i], o = flashes[i], k = f.age / (FLASH * Math.sqrt(f.size));
        o.g.visible = k < 1;
        if (k >= 1) continue;
        // The first strike's: bigger, its white held a moment longer, and a heavier ring near ink that opens from the two that met. As brief as the rest.
        const out = 1 - (1 - k) ** 3, hard = clamp(f.hard, 0, 2), big = 1 + HARD_BIG * hard, ring = hard > 0 ? hardRingGeo : ringGeo;
        place(o.g, f, f.size, 0, (FLASH_REACH + FLASH_OPENS * out) * big);
        if (o.b.geometry !== ring) o.b.geometry = ring;
        (o.ring.uniforms.uCol.value as Vector3).copy(hard > 0 ? ringHard : ringSoft);
        o.a.scale.setScalar((3 + 7 * out) * big); o.core.uniforms.uOpacity.value = Math.min(1, (1 - k) * (1 + 0.6 * hard));
        o.b.scale.setScalar((FLASH_REACH + FLASH_OPENS * out) * big); o.ring.uniforms.uOpacity.value = Math.min(1, 0.8 + 0.2 * hard) * (1 - k);
      }
    },
    setPalette: paint,
    dispose() {
      for (const g of [bodyGeo, panelGeo, armGeo, shardGeo, ...rockGeos, coreGeo, ringGeo, hardRingGeo]) g.dispose();
      for (const b of bits) b.dispose();
      for (const b of parts) { b.geometry.dispose(); b.dispose(); }
      for (const m of [silver, black, glinting, pulsing, silverBits, blackBits, partMats.black, partMats.silver, stone, stoneBits, ...flashes.flatMap((f) => [f.core, f.ring])]) m.dispose();
    },
  };
}
export type Sats3D = ReturnType<typeof createSats3D>;
