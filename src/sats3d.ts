/**
 * The satellites, the rocks that come for them and the pieces of both (core/swarm), in the planet's scene, so the planet and its ring hide them for
 * real. Small solids under the scene's light like the saucer's hull: a silver body with two black panels, dark grey rocks, and shards in
 * silver, black and rock. No accent: that is the planet's and the ship's flame. Whatever comes apart flashes white, with a ring that opens out.
 * The wreckage is in the drawing's ink, not darker than what it came from (core/tune `wreckTone`): a plain shard is a pale silver or, fewer of them, black,
 * and pales to paper over the second half of its life, so a cloud thins out before it is gone; the piece that comes for the ship goes back to full ink as
 * it sets off (core/tune `hitInk`: the black of the panels, whatever it was made of; off, only as dark as its own kind ever was), and the pieces that show
 * what broke never leave it. The first strike's ring is a drawn mark, a thin line in six strokes (`strikeRing`).
 * A piece that comes for the ship is told from the pieces round it by ink alone: a few fine strokes trail it along its way, as speed lines are drawn, and
 * the pieces between it and the ship are a step paler while it comes (core/motionLines; core/tune `hitLines`, `hitLineLen`, `hitPale`).
 * A satellite leaves the hatch folded and opens its panels once clear (assets/satellite-fold). The two rocks are a long stone and a two-lobed one,
 * hard-faceted and turning end over end, so that neither is taken for a moon (assets/rocks). Among the shards the biggest pieces show what broke:
 * a panel, a bent panel and the body of a satellite; a fin, two lengths of hull and the porthole's ring of the ship (assets/wreckage).
 * A relay's answer is a short white light on one satellite's body (assets/gear-jobs); the panel the ship goes after is drawn where the ship has it (core/state gear).
 * None of them is drawn on the corner button: one that comes by it passes behind, smaller as it nears and gone before it is there (core/keepout).
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CircleGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, type IUniform, Mesh, Object3D, RingGeometry, ShaderMaterial, TetrahedronGeometry, Vector2, Vector3, Vector4 } from 'three';
import { rocks as STONES } from './assets/rocks';
import { armKeys, clearPose, driftKeys, foldKeys, glint, hinges, orientKeys, releasePose, sample } from './assets/satellite-fold';
import { fragmentGloss, fragments } from './assets/wreckage';
import { relay, relayOptics } from './assets/gear-jobs';
import { FLASH_REACH, SAT_REACH, SHARD_REACH, reachOf, shy } from './core/keepout';
import { clamp, smooth } from './core/math';
import { gear } from './core/state';
import { scrollTarget } from './ScrollTarget';
import { LINES, besideWay, linesShown, motionLines } from './core/motionLines';
import { BURN, PARTS, PIECES, ROCKS, SATS, type Point, type Swarm, drawnSize, shardScale } from './core/swarm';
import { debrisLook } from './core/tune';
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
/**
 * The same for the wreckage, placing each piece by its own matrix. A piece has its own ink too (`aInk`): x, how far it is drawn in the pale shard's
 * colours (the second set) and not its batch's own; y, how far it has paled toward paper; z, how much of the hull's shade is lifted from it. The hull's
 * shade: every solid here that no relay lights is drawn `caseShade` (assets/gear-jobs) of the way to its dark colour, since LIT_FS `uSpot` keeps the
 * strength it is made with, a Vector4's w of 1; on small pieces that made a cloud the darkest thing on the page. All three 0: the hull's shading, to the bit.
 */
const SHARD_VS = /* glsl */ `
  attribute vec3 aInk;
  varying vec3 vN; varying vec3 vW; varying vec3 vInk;
  void main() {
    mat4 m = modelMatrix * instanceMatrix;
    vN = normalize(mat3(m) * normal);
    vec4 w = m * vec4(position, 1.0);
    vW = w.xyz; vInk = aInk;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const SHARD_FS = /* glsl */ `
  precision highp float;
  varying vec3 vN; varying vec3 vW; varying vec3 vInk;
  uniform vec3 uCol, uDark, uHi, uCol2, uDark2, uHi2, uPaper, uL; uniform float uGloss, uGloss2; uniform vec2 uRamp;
  void main() {
    vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
    vec3 V = normalize(cameraPosition - vW);
    float d = dot(n, uL), e = dot(reflect(-V, n), uL), rim = 1.0 - clamp(dot(n, V), 0.0, 1.0);
    vec3 col = mix(uCol, uCol2, vInk.x), dark = mix(uDark, uDark2, vInk.x), hi = mix(uHi, uHi2, vInk.x);
    vec3 c = mix(dark, col, smoothstep(uRamp.x, uRamp.y, d));
    c = mix(c, hi, mix(uGloss, uGloss2, vInk.x) * smoothstep(0.4, 0.97, e));
    c = mix(c, dark, 0.45 * smoothstep(0.6, 0.95, rim));
    c = mix(c, dark, ${relayOptics.caseShade.toFixed(2)} * (1.0 - vInk.z));
    gl_FragColor = vec4(mix(c, uPaper, vInk.y), 1.0);
  }
`;
/** How long a flash lasts, s. */
const FLASH = 0.5;
/** A rock's radius, px: a little bigger than a satellite. */
const ROCK = 6.5;
/** A satellite has done opening and coming round by this age, ms (the last key of assets/satellite-fold). */
const OPENED = orientKeys[orientKeys.length - 1]![0];
/** The first strike's flash at full strength: this much bigger again, and its ring a little heavier (the inner radius of a ring of 1; the others' is 0.86). */
const HARD_BIG = 0.45, HARD_RING = 0.82;
/** How much wider than it starts a flash's ring has opened by its end, in the px it is modelled in. */
const FLASH_OPENS = 13;
/**
 * The first strike's ring as a drawn mark (core/tune `strikeRing`, k): a line round the same circle in ARCS strokes of ARC_STEPS straight pieces each. Its
 * width is the old band's times k to the power LINE_POW (at 0.4 a twentieth of the radius: about a px and a half on the page), and the gaps between the
 * strokes open from none at 1 to GAP of a stroke's share of the circle at GAPS_BY and below. It starts ARC_FROM round, rad, so no gap sits square on top.
 */
const ARCS = 6, ARC_STEPS = 6, LINE_POW = 1.4, GAP = 0.26, GAPS_BY = 0.4, ARC_FROM = 0.42;
/** The piece that comes for the ship is back in full ink this long after it sets off, s; let go of, one in the full ink leaves it by this much a frame. */
const INK_IN = 0.3, INK_OUT = 0.06;
/**
 * That piece's motion lines (core/motionLines): each stroke is this wide at its end by the piece and this wide at its far end, px on the page, so it thins
 * away as a pen's stroke does. Let go of, the piece loses its lines, and the pieces beside its way their paleness, by this much a frame. A piece is beside
 * its way within this many px of the straight line from it to the ship, on the page; one whose middle is within this many px of the piece's own edge is
 * left as it is (drawn over the piece, a paler one would hide it).
 */
const LINE_W = 1.5, LINE_TIP = 0.4, MARK_OUT = 0.1, PALE_REACH = 30, PALE_CLEAR = 4;
/**
 * Whether black shard `i` (an odd place in the swarm's list) is drawn silver at this tone: none at 0, every second one at 1, in an order that leaves the
 * ones still black spread through a burst. So black is half of a burst's plain shards at 0 and a quarter at 1.
 */
export const turnsSilver = (i: number, tone: number) => (((i >> 1) * 5) % 8) + 0.5 < 4 * tone;
/** How far toward paper a plain shard has paled: not at all over the first half of its life, then evenly, to `tone` at its end. */
export const paled = (age: number, life: number, tone: number) => tone * clamp((2 * age) / life - 1, 0, 1);
/**
 * The batch plain shard `i` is drawn in: the silver (0), the black (1) or the rock's (2). `full`: it comes for the ship and is to be in the full ink; a
 * silver one is then drawn among the black, whose own colours are the ink and whose second set is the pale shard it was.
 */
export const shardBatch = (i: number, kind: 0 | 1, full: boolean) => (kind ? 2 : full ? 1 : i & 1);
/**
 * How far that shard is drawn in its batch's second set of colours. `keep`: 1, or for the piece that comes for the ship how much of its paleness it still
 * has. A pale shard (a silver one, or a black one drawn silver at this tone) wears the second set and leaves it as it comes; a rock's piece in the full ink
 * goes the other way, into its batch's second set, which is the ink.
 */
export const shardSecond = (i: number, batch: number, tone: number, keep: number, full: boolean) =>
  batch === 2 ? (full ? 1 - keep : 0) : batch === 0 ? (tone > 0 ? keep : 0) : (full && !(i & 1)) || (tone > 0 && turnsSilver(i, tone)) ? keep : 0;
/** The ring line's width, as a share of its radius, and the gap after each stroke, as a share of the stroke's sixth of the circle. */
export const ringLine = (k: number) => (1 - HARD_RING) * clamp(k, 0, 1) ** LINE_POW;
export const ringGap = (k: number) => GAP * clamp((1 - k) / (1 - GAPS_BY), 0, 1);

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
  const lit = (gloss: number, lo = -0.7, hi = 0.6) => new ShaderMaterial({
    vertexShader: LIT_VS, fragmentShader: LIT_FS, side: DoubleSide,
    uniforms: { uL, uCol: { value: new Vector3() }, uDark: { value: new Vector3() }, uHi: { value: new Vector3() }, uGloss: { value: gloss }, uGlint: { value: 0 }, uRamp: { value: new Vector2(lo, hi) }, uSpot: { value: new Vector4() } },
  });
  // One slot each for where a satellite is drawn: allocated here, filled every frame, read by the press test (flight/sats).
  scrollTarget.satsSeen = Array.from({ length: SATS }, () => ({ x: 0, y: 0, on: false }));
  // The wreckage's: one program for all of it, in place of the hull's shader with a matrix for each piece. The second set of colours is the pale shard's;
  // a batch that never draws one has its own there.
  const uPaper = { value: new Vector3() };
  const bit = (gloss: number) => new ShaderMaterial({
    vertexShader: SHARD_VS, fragmentShader: SHARD_FS, side: DoubleSide,
    uniforms: {
      uL, uPaper, uCol: { value: new Vector3() }, uDark: { value: new Vector3() }, uHi: { value: new Vector3() }, uGloss: { value: gloss },
      uCol2: { value: new Vector3() }, uDark2: { value: new Vector3() }, uHi2: { value: new Vector3() }, uGloss2: { value: gloss }, uRamp: { value: new Vector2(-0.7, 0.6) },
    },
  });
  const silver = lit(0.75), black = lit(1), silverBits = bit(0.75), blackBits = bit(1), stoneBits = bit(0.12);
  blackBits.uniforms.uGloss2!.value = 0.75;
  // The rocks' own stone: a narrow ramp, so each face is light or dark and the facets show as it turns.
  const stone = lit(0.12, -0.2, 0.3);
  // The one panel that catches the light: black like the rest, and only ever on one satellite at a time (they leave 1.9 s apart, it lasts an eighth of one).
  const glinting = lit(1);
  // The one body that shows a relay's white light: silver like the rest, and only ever one satellite at a time.
  const pulsing = lit(0.75);
  // The pieces that show what broke are duller than the shards, or a fin and a broken panel would flash white as they turn over.
  const partMats = { black: bit(fragmentGloss.black), silver: bit(fragmentGloss.silver), stone: stoneBits };
  // (a silver one that comes for the ship in the full ink is drawn as a black one is: its second set, below)
  partMats.silver.uniforms.uGloss2!.value = fragmentGloss.black;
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

  // Each batch has its pieces' ink beside their matrices (SHARD_VS `aInk`), so each has a geometry of its own: the same small solid three times over.
  const inked = <G extends BufferGeometry>(g: G, n: number) => { g.setAttribute('aInk', new InstancedBufferAttribute(new Float32Array(3 * n), 3).setUsage(DynamicDrawUsage)); return g; };
  // (one more among the black: a silver shard that comes for the ship in the full ink is drawn there)
  const room = [PIECES / 2, PIECES / 2 + 1, PIECES];
  const shardGeos = room.map((n) => inked(new TetrahedronGeometry(2), n));
  const bits = [silverBits, blackBits, stoneBits].map((mat, i) => new InstancedMesh(shardGeos[i], mat, room[i]!));
  const inks = shardGeos.map((g) => g.getAttribute('aInk') as InstancedBufferAttribute);
  // One batch for each piece that shows what broke: as many as there are satellites, or the one ship. Their ink stays whole: all that is ever written of it
  // is how far one that comes for the ship is in its batch's second set, the full ink.
  const parts = PARTS.map((name) => new InstancedMesh(inked(solid(fragments[name].positions), SATS), partMats[fragments[name].material], SATS));
  const partInks = parts.map((b) => b.geometry.getAttribute('aInk') as InstancedBufferAttribute);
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
    const a = new Mesh(coreGeo, core), b = new Mesh<BufferGeometry, ShaderMaterial>(ringGeo, ring), g = new Group();
    a.renderOrder = 6; b.renderOrder = 5;
    g.add(a, b); g.visible = false;
    group.add(g);
    return { g, a, b, core, ring };
  });
  // Never shown either: the thick ring of the first strike, for the warm-up.
  const warmRing = new Mesh(hardRingGeo, flashes[0]!.ring);
  warmRing.visible = false;
  group.add(warmRing);
  // The first strike's ring as strokes: built once, its places written again only when the tune changes how heavy it is. Two places a step, inner and outer.
  // (It has normals as the closed rings have, though nothing reads them: a solid without any is drawn by another program than one with.)
  const arcGeo = new BufferGeometry(), arcAt = new BufferAttribute(new Float32Array(ARCS * (ARC_STEPS + 1) * 6), 3);
  {
    const tris: number[] = [], toward = new Float32Array(arcAt.array.length);
    for (let a = 0; a < ARCS; a++) for (let j = 0; j < ARC_STEPS; j++) { const v = (a * (ARC_STEPS + 1) + j) * 2; tris.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
    for (let i = 2; i < toward.length; i += 3) toward[i] = 1;
    arcGeo.setAttribute('position', arcAt); arcGeo.setAttribute('normal', new BufferAttribute(toward, 3)); arcGeo.setIndex(tris);
  }
  let ringed = -1;
  const strokes = (k: number) => {
    const inner = 1 - ringLine(k), share = (2 * Math.PI) / ARCS, sweep = share * (1 - ringGap(k));
    for (let a = 0, v = 0; a < ARCS; a++) for (let j = 0; j <= ARC_STEPS; j++, v += 2) {
      const th = ARC_FROM + a * share + (sweep * j) / ARC_STEPS, c = Math.cos(th), sn = Math.sin(th);
      arcAt.setXYZ(v, inner * c, inner * sn, 0); arcAt.setXYZ(v + 1, c, sn, 0);
    }
    arcAt.needsUpdate = true; ringed = k;
  };
  strokes(debrisLook.ring);
  // Never shown, and for the warm-up as well: the strokes.
  const warmArcs = new Mesh(arcGeo, flashes[0]!.ring);
  warmArcs.visible = false;
  group.add(warmArcs);
  // The motion lines of the piece that comes for the ship: LINES strokes of four places each, two at the end by the piece and two at the far end, written
  // again every frame there is such a piece. In the ink, by the program that draws the flashes' rings (the same shader, and normals as theirs have).
  const lineGeo = new BufferGeometry(), lineAt = new BufferAttribute(new Float32Array(LINES * 12), 3).setUsage(DynamicDrawUsage), lineEnds = new Float32Array(LINES * 4);
  {
    const tris: number[] = [], toward = new Float32Array(lineAt.array.length);
    for (let i = 0; i < LINES; i++) { const v = 4 * i; tris.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
    for (let i = 2; i < toward.length; i += 3) toward[i] = 1;
    lineGeo.setAttribute('position', lineAt); lineGeo.setAttribute('normal', new BufferAttribute(toward, 3)); lineGeo.setIndex(tris);
  }
  const lineInk = flat(pal.ink, 1), lines = new Mesh<BufferGeometry, ShaderMaterial>(lineGeo, lineInk);
  lines.frustumCulled = false; lines.visible = false; lines.renderOrder = 4;
  group.add(lines);
  // A flash's ring: grey, and for the first strike nearer ink.
  const ringSoft = new Vector3(), ringHard = new Vector3();

  const paint = (p: Palette) => {
    const set = (m: ShaderMaterial, col: Vector3, dark: Vector3, hi: Vector3) => {
      (m.uniforms.uCol!.value as Vector3).copy(col); (m.uniforms.uDark!.value as Vector3).copy(dark); (m.uniforms.uHi!.value as Vector3).copy(hi);
    };
    for (const m of [silver, pulsing, silverBits, partMats.silver]) set(m, mix(p.muted, p.paper, 0.55), mix(p.ink, p.muted, 0.55), mix(p.paper, [1, 1, 1], 0.85));
    for (const m of [black, blackBits, partMats.black]) set(m, mix(p.ink, p.muted, 0.25), mix(p.ink, [0, 0, 0], 0.3), new Vector3(1, 1, 1));
    // (a panel that catches the light goes toward the silver's own highlight)
    set(glinting, mix(p.ink, p.muted, 0.25), mix(p.ink, [0, 0, 0], 0.3), mix(p.paper, [1, 1, 1], 0.85));
    set(stoneBits, mix(p.ink, p.muted, 0.55), mix(p.ink, [0, 0, 0], 0.4), mix(p.muted, p.paper, 0.35));
    // (the rocks: the faces toward the light a clear step lighter than the rest, and both still grey)
    set(stone, mix(p.muted, p.paper, 0.1), mix(p.ink, [0, 0, 0], 0.4), mix(p.muted, p.paper, 0.35));
    ringSoft.copy(mix(p.muted, p.ink, 0.25)); ringHard.copy(mix(p.muted, p.ink, 0.8));
    (lineInk.uniforms.uCol!.value as Vector3).set(p.ink[0], p.ink[1], p.ink[2]);
    // The second set: a batch's own, but for the two that draw the pale shard, whose is silver with its shade side toward the body's own grey (`shade`), and
    // for the rock's pieces and the silver pieces that show what broke, whose is the black: what one of them that comes for the ship is drawn in (`hitInk`).
    uPaper.value.set(p.paper[0], p.paper[1], p.paper[2]);
    for (const m of [silverBits, blackBits, stoneBits, partMats.black, partMats.silver]) {
      const from = m === blackBits ? silverBits : m === stoneBits ? blackBits : m === partMats.silver ? partMats.black : m, u = m.uniforms;
      for (const k of ['uCol', 'uDark', 'uHi']) (u[`${k}2`]!.value as Vector3).copy(from.uniforms[k]!.value as Vector3);
    }
    shade(debrisLook.tone);
  };
  // The pale shard's shade side: the silver's near ink at tone 0, the satellite body's lit grey at 1.
  let shaded = -1;
  const shade = (tone: number) => {
    const body = silverBits.uniforms.uCol!.value as Vector3, dark = silverBits.uniforms.uDark!.value as Vector3;
    for (const m of [silverBits, blackBits]) (m.uniforms.uDark2!.value as Vector3).copy(dark).lerp(body, tone);
    shaded = tone;
  };
  paint(pal);

  const dummy = new Object3D(), TOWARD = new Vector3(0, 0, 1);
  // The piece last in the full ink, how far it still is, and how old it was then (its place in the list may since have gone to a new piece).
  let inkOf = -1, inkK = 0, inkAge = 0;
  // The same for its motion lines and the paler pieces beside its way: the piece last marked so, how far the marks still are in, and how old it was then.
  let markOf = -1, markK = 0, markAge = 0;
  return {
    group,
    /** Places are from the planet's middle: they go where the planet is drawn, and grow and shrink with it. */
    apply(sw: Swarm | null, pf: PlanetFrame | null, view: SatsView) {
      group.visible = !!sw && !!pf;
      if (!sw || !pf) return;
      const m = (pf.Rw * view.camD) / (view.camD - pf.zp) / sw.r, gather = pf.gather ?? 0;
      const tone = debrisLook.tone, ringK = debrisLook.ring;
      if (tone !== shaded) shade(tone);
      if (ringK !== ringed) strokes(ringK);
      // (how far the piece that comes for the ship is back in its ink. In the full ink, one that is let go of leaves it over a few frames and not at once)
      const inkOn = debrisLook.hitInk > 0;
      let hunter = sw.hunter, hunted = hunter >= 0 ? smooth(clamp(sw.hunt / INK_IN, 0, 1)) : 0;
      if (!inkOn) inkK = 0;
      else if (hunter >= 0) { inkOf = hunter; inkK = hunted; inkAge = sw.pieces[hunter]!.age; }
      else if (inkK > 0 && sw.pieces[inkOf]!.live && sw.pieces[inkOf]!.age >= inkAge) { hunter = inkOf; hunted = inkK = Math.max(0, inkK - INK_OUT); inkAge = sw.pieces[inkOf]!.age; }
      else inkK = 0;
      // (how far its motion lines and the paleness beside its way are in: over the first of its way; let go of, out over a few frames, as its ink is)
      const lineS = debrisLook.lineLen > 0 ? clamp(debrisLook.lines, 0, 1) : 0, paleS = clamp(debrisLook.pale, 0, 1);
      let marked = sw.hunter;
      if (!(lineS > 0 || paleS > 0)) markK = 0;
      else if (marked >= 0) { markOf = marked; markK = sw.way.n > 0 ? linesShown(sw.hunt) : 0; markAge = sw.pieces[marked]!.age; }
      else if (markK > 0 && sw.pieces[markOf]!.live && sw.pieces[markOf]!.age >= markAge) { marked = markOf; markK = Math.max(0, markK - MARK_OUT); markAge = sw.pieces[markOf]!.age; }
      else markK = 0;
      if (!(markK > 0) || gather > 0) marked = -1;
      // Its way, as the planet's px have it: from the piece to the ship it is coming for (core/swarm `way`: where it is from the ship's place).
      const comer = marked >= 0 ? sw.pieces[marked] : null, dim = comer ? paleS * markK : 0, wayR = PALE_REACH / m, wayC = comer ? 0.5 * drawnSize(comer, marked) + PALE_CLEAR / m : 0;
      const way0x = comer ? comer.x : 0, way0y = comer ? comer.y : 0, way1x = way0x - sw.way.rx, way1y = way0y - sw.way.ry;
      lines.visible = false;
      // As the planet leaves it gathers them in: one after another (`at`, 0 the first to 1 the last) each swings in round behind it, smaller as it goes, and is gone.
      // Where the last one placed is drawn, window px, and whether the planet's disc leaves it in view. `reach`: how far it reaches from its middle at scale 1
      // (0: not given). By the corner button it is drawn smaller, never bigger than the room it has, and not at all on the button (core/keepout shy).
      let sx = 0, sy = 0, front = false, shied = 1;
      const btn = scrollTarget.button;
      const place = (o: Object3D, p: Point, s: number, at = 0, reach = 0) => {
        const f = gather > 0 ? smooth(clamp(gather * 1.7 - 0.7 * at, 0, 1)) : 0, c = Math.cos(1.3 * f), sn = Math.sin(1.3 * f), in_ = 1 - 0.75 * f;
        const x = (p.x * c - p.y * sn) * in_, y = (p.x * sn + p.y * c) * in_, pz = p.z + (-1.4 * sw.r - p.z) * f;
        const z = pf.zp + (pz * pf.Rw) / sw.r, k = view.camD / (view.camD - z);
        sx = pf.cx + x * m; sy = pf.cy + y * m; front = pz >= 0 || Math.hypot(x, y) >= sw.r;
        o.position.set((sx - view.left - view.cx) / k, -(sy - view.cy) / k, z);
        const drawn = s * (1 - f) ** 0.7 * m;
        shied = btn.on && reach > 0 ? shy(sx, sy, drawn * reach, btn, btn.clear, btn.fade) : 1;
        o.scale.setScalar((shied * drawn) / k);
      };
      for (let i = 0; i < sats.length; i++) {
        const b = sw.sats[i]!, s = sats[i]!, g = s.g, seen = scrollTarget.satsSeen[i]!;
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
          const hinge = hinges[h]!, a = hinge.open + (hinge.folded - hinge.open) * fold, panel = s.panels[h]!;
          panel.rotation.z = a;
          panel.position.set(hinge.pivot[0] + hinge.offset[0] * Math.cos(a), hinge.offset[0] * Math.sin(a), 0);
        }
        s.arm.scale.x = sample(armKeys, ms);
        // now and then the right panel catches the light as it swings through the angle for it: silver for a moment, no more
        const shine = b.glint && ms > glint.armMs && ms < glint.endMs, right = s.panels[1]!;
        if (shine) glinting.uniforms.uGlint!.value = sample(glint.keys, ms);
        if ((right.material === glinting) !== shine) right.material = shine ? glinting : black;
        // a relay's answer: the white light in the middle of its body, where it is drawn
        const lit = i === gear.lit && gear.white > 0.004;
        if (lit) (pulsing.uniforms.uSpot!.value as Vector4).set(g.position.x, g.position.y, SPOT * g.scale.x, gear.white);
        if ((s.body.material === pulsing) !== lit) s.body.material = lit ? pulsing : silver;
      }
      for (let i = 0; i < rocks.length; i++) {
        const k = sw.rocks[i]!, g = rocks[i]!;
        g.visible = k.live;
        if (!k.live) continue;
        const which = k.shape % STONES.length, shape = STONES[which]!;
        place(g, k, ROCK * Math.min(1, 0.2 + k.age * 1.6), 0, rockReach[which]);
        if (g.geometry !== rockGeos[which]) g.geometry = rockGeos[which]!;
        // end over end about an axis a little off the line of sight: the long stone always shows its length, and both show their facets turning
        g.quaternion.setFromAxisAngle(rockAxes[which]!, shape.phase + shape.rate * k.age);
      }
      for (const b of bits) b.count = 0;
      for (const b of parts) b.count = 0;
      // (the panel the ship goes after is not where the swarm has it: it is drawn below, where the ship has it)
      const gp = gear.panel, taken = gp.on === 2 || (gp.on === 1 && gear.staged) ? gp.i : -1;
      for (let i = 0; i < sw.pieces.length; i++) {
        const b = sw.pieces[i]!;
        if (!b.live || i === taken) continue;
        const full = inkOn && i === hunter, batch = shardBatch(i, b.kind, full), part = b.shape > 0 ? parts[b.shape - 1] : null, mesh = part ?? bits[batch];
        if (part && part.count >= SATS) continue;
        if (!part) {
          // A plain shard's ink: a silver one, and a black one that is drawn silver at this tone, wear the pale shard's colours; all of them pale over
          // the second half of their lives, and have the hull's shade lifted from them as far as the tone goes. Not the one that comes for the ship:
          // that is as dark as a shard ever was, and in the full ink it is black whatever it was.
          const keep = i === hunter ? 1 - hunted : 1, ink = inks[batch]!.array, at = 3 * mesh!.count;
          ink[at] = shardSecond(i, batch, tone, keep, full);
          ink[at + 1] = keep * paled(b.age, b.life, tone);
          ink[at + 2] = keep * tone;
          // (one that lies beside the way of the piece that comes for the ship is a step paler while it comes, so that piece stands out from it)
          if (dim > 0 && i !== marked) ink[at + 1] = Math.max(ink[at + 1]!, dim * besideWay(b.x, b.y, way0x, way0y, way1x, way1y, wayR, wayC));
        } else {
          // (a piece that shows what broke: only how far it is in the full ink, and how pale beside that way, is written, and only when either changes)
          const ink = partInks[b.shape - 1]!, at = 3 * part.count, k = full ? hunted : 0, pale = dim > 0 && i !== marked ? dim * besideWay(b.x, b.y, way0x, way0y, way1x, way1y, wayR, wayC) : 0;
          if (ink.array[at] !== k || ink.array[at + 1] !== pale) { ink.array[at] = k; ink.array[at + 1] = pale; ink.needsUpdate = true; }
        }
        // no two shards the same size (a piece that shows what broke is the size it was), and each burns away at its end
        place(dummy, b, b.size * (part ? 1 : shardScale(i)) * Math.min(1, (b.life - b.age) / BURN), (i % 12) / 12, part ? partReach[b.shape - 1] : SHARD_REACH);
        dummy.rotation.set(b.turn, b.turn * 0.7, i);
        dummy.updateMatrix();
        mesh!.setMatrixAt(mesh!.count++, dummy.matrix);
        if (i === marked && lineS > 0 && shied > 0) {
          // Its motion lines: behind it along the way it moves on the page, where it is drawn and at its depth (so the planet hides them with it), a px
          // of the page to a unit. Each stroke a thin blade, widest by the piece.
          const n = motionLines(lineEnds, sw.way.wvx * m, sw.way.wvy * m, 0.5 * drawnSize(b, i) * m, debrisLook.lineLen);
          for (let j = 0; j < n; j++) {
            const x0 = lineEnds[4 * j]!, y0 = lineEnds[4 * j + 1]!, x1 = lineEnds[4 * j + 2]!, y1 = lineEnds[4 * j + 3]!, len = Math.hypot(x1 - x0, y1 - y0) || 1;
            const nx = (-(y1 - y0) / len) * 0.5, ny = ((x1 - x0) / len) * 0.5, v = 4 * j;
            lineAt.setXYZ(v, x0 + nx * LINE_W, -(y0 + ny * LINE_W), 0); lineAt.setXYZ(v + 1, x0 - nx * LINE_W, -(y0 - ny * LINE_W), 0);
            lineAt.setXYZ(v + 2, x1 + nx * LINE_TIP, -(y1 + ny * LINE_TIP), 0); lineAt.setXYZ(v + 3, x1 - nx * LINE_TIP, -(y1 - ny * LINE_TIP), 0);
          }
          if (n > 0) {
            lineAt.needsUpdate = true; lines.visible = true;
            lines.position.copy(dummy.position); lines.scale.setScalar((shied * (view.camD - dummy.position.z)) / view.camD);
            lineInk.uniforms.uOpacity!.value = lineS * markK;
          }
        }
      }
      if (gp.on === 2 && gather === 0 && parts[0]!.count < SATS) {
        const k = view.camD / (view.camD - gp.wz), panel = parts[0]!;
        // (in the ship's claw it is where the ship has it, and that is above the button; should it ever be beside it, it passes behind like the rest)
        const drawn = gp.size * m, near = btn.on ? shy(view.left + view.cx + gp.wx * k, view.cy - gp.wy * k, drawn * partReach[0]!, btn, btn.clear, btn.fade) : 1;
        dummy.position.set(gp.wx, gp.wy, gp.wz); dummy.scale.setScalar((near * drawn) / k); dummy.rotation.set(gp.turn, gp.turn * 0.7, gp.i);
        dummy.rotateOnWorldAxis(TOWARD, gp.roll);   // (in a claw it turns on the page with the ship that has it)
        dummy.updateMatrix();
        panel.setMatrixAt(panel.count++, dummy.matrix);
      }
      for (const b of bits) b.instanceMatrix.needsUpdate = true;
      for (let i = 0; i < inks.length; i++) if (bits[i]!.count) inks[i]!.needsUpdate = true;
      for (const b of parts) { b.visible = b.count > 0; if (b.count) b.instanceMatrix.needsUpdate = true; }
      for (let i = 0; i < flashes.length; i++) {
        const f = sw.bursts[i]!, o = flashes[i]!, k = f.age / (FLASH * Math.sqrt(f.size));
        o.g.visible = k < 1;
        if (k >= 1) continue;
        // The first strike's: bigger, its white held a moment longer, and a ring nearer ink that opens from the two that met. As brief as the rest.
        // (the first strike's ring: the closed band it was with the tune at 1, the strokes below that)
        const out = 1 - (1 - k) ** 3, hard = clamp(f.hard, 0, 2), big = 1 + HARD_BIG * hard, ring = hard > 0 ? (ringK < 1 ? arcGeo : hardRingGeo) : ringGeo;
        place(o.g, f, f.size, 0, (FLASH_REACH + FLASH_OPENS * out) * big);
        if (o.b.geometry !== ring) o.b.geometry = ring;
        (o.ring.uniforms.uCol!.value as Vector3).copy(hard > 0 ? ringHard : ringSoft);
        o.a.scale.setScalar((3 + 7 * out) * big); o.core.uniforms.uOpacity!.value = Math.min(1, (1 - k) * (1 + 0.6 * hard));
        o.b.scale.setScalar((FLASH_REACH + FLASH_OPENS * out) * big); o.ring.uniforms.uOpacity!.value = Math.min(1, 0.8 + 0.2 * hard) * (1 - k);
      }
    },
    setPalette: paint,
    dispose() {
      for (const g of [bodyGeo, panelGeo, armGeo, ...shardGeos, ...rockGeos, coreGeo, ringGeo, hardRingGeo, arcGeo, lineGeo]) g.dispose();
      for (const b of bits) b.dispose();
      for (const b of parts) { b.geometry.dispose(); b.dispose(); }
      for (const m of [silver, black, glinting, pulsing, silverBits, blackBits, partMats.black, partMats.silver, stone, stoneBits, lineInk, ...flashes.flatMap((f) => [f.core, f.ring])]) m.dispose();
    },
  };
}
export type Sats3D = ReturnType<typeof createSats3D>;
