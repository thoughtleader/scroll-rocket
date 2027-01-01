import { describe, expect, it } from 'vitest';
import { orbitPoint } from '../src/core/orbit';
import { HUNT, SHIP, ahead, createSwarm, drawnSize, heldLong, hunt, launch, letGo, stepSwarm, throwRock, type Fair, type Swarm } from '../src/core/swarm';
import { DEFAULTS } from '../src/core/tune';

/*
 * The piece that ends the ship, as a reader sees it. The picture is the demo's at 1440 by 900: a planet of 54 px whose middle lies just past the window's
 * right edge, the ship's slow orbit round it, the strip the 3D scene is drawn in, and a ship struck within 10.7 px. A cloud is made as a flight makes one:
 * three or four satellites let out on the ship's orbit, left to spread, and the two rocks.
 */
const R = 54.4, CX = 1452, CY = 359, LEFT = 1147, CW = 1440, VH = 900, H = 1 / 60, RAD = 10.7, LEAD = DEFAULTS.hitLead, TAU = 2 * Math.PI;
type At = { x: number; y: number; z: number };
const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const front = (b: At) => b.z >= 0 || Math.hypot(b.x, b.y) >= R;
const inView = (b: At) => { const x = CX + b.x, y = CY + b.y; return front(b) && x > LEFT + 24 && x < CW - 20 && y > 40 && y < VH - 40; };
const roomy = (b: At) => { const x = CX + b.x, y = CY + b.y; return x > LEFT + 30 && x < CW - 30 && y > 30 && y < VH - 30; };
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
const TODAY: Omit<Fair, 'lie'> = { size: 0, way: 0, pace: 0 };
const SHIPPED: Omit<Fair, 'lie'> = { size: DEFAULTS.hitSize, way: DEFAULTS.hitWay, pace: DEFAULTS.hitPace };

/** A ship in its slow orbit with a fresh cloud of wreckage round the planet. `step` takes both a frame on; `clear`: the ship has view and room for its end to be seen. */
function scene(seed: number) {
  const rnd = seeded(seed), sw = createSwarm(rnd), lie = { far: 2.8, inc: 40, ax: 54, th: rnd() * TAU }, mark = { x: 0, y: 0, z: 0, r: RAD };
  const adv = (h: number) => { orbitPoint(lie, R, 1, P); lie.th = (lie.th + P.w * h) % TAU; orbitPoint(lie, R, 1, P); mark.x = P.x; mark.y = P.y; mark.z = P.z; };
  const step = () => { adv(H); return stepSwarm(sw, H, R, [], [], mark); };
  const stepFor = (secs: number) => { for (let t = 0; t < secs; t += H) step(); };
  adv(0); sw.r = R;
  for (let i = 0; i < 2000 && !(inView(mark) && roomy(mark) && mark.z > 0.5 * R); i++) step();
  const n = 3 + (rnd() < 0.5 ? 1 : 0), from = { x: LEFT + 6 - CX, y: 0, z: 0.8 * R }, there = { x: 0, y: 0, z: 0 }, T = [4.2, 5.4];
  for (let left = n; left > 0; left--) { launch(sw, { ...lie }, { ...mark }, R, (left * 15) / (n + 1)); stepFor(1.9); }
  stepFor(9);
  let thrown = 0;
  const rock = (i: number) => { from.y = (thrown ? 2.1 : -2.3) * R; if (throwRock(sw, from, i, T[thrown], thrown)) thrown++; };
  for (let t = 0; t < 9 && thrown < 2; t += 0.25) {
    for (let i = 0; i < sw.sats.length && thrown < 2; i++) if (sw.sats[i].live && !sw.rocks.some((k) => k.live && k.prey === i) && inView(ahead(sw, i, T[thrown], there))) rock(i);
    stepFor(0.25);
  }
  for (let i = 0; i < sw.sats.length && thrown < 2; i++) if (sw.sats[i].live) rock(i);
  for (let i = 0; i < 1200 && !sw.pieces.some((b) => b.live); i++) step();
  stepFor(3);
  const clear = () => {
    if (!(front(mark) && roomy(mark))) return false;
    const l = { ...lie }, q = { ...P };
    for (let t = 0; t <= LEAD + 0.7; t += 0.1) { orbitPoint(l, R, 1, q); if (!(front(q) && roomy(q))) return false; l.th += q.w * 0.1; }
    return true;
  };
  return { sw, lie, mark, step, stepFor, clear };
}

/** The first piece sent under `fair` in that cloud (looked for ten times a second while the ship's end would be seen), flown to its end. Null: none was sent. */
function sent(seed: number, fair: Omit<Fair, 'lie'> | null, lead = LEAD) {
  const s = scene(seed), { sw, mark } = s;
  let held = 0;
  for (let t = 0; t < 50 && sw.pieces.some((b) => b.live); t += 0.1, s.stepFor(0.1)) {
    if (!s.clear()) continue;
    if (!hunt(sw, mark, lead, RAD, inView, fair ? { ...fair, lie: s.lie } : undefined)) { if (sw.held) held++; continue; }
    const i = sw.hunter, p = sw.pieces[i], size = drawnSize(p, i, lead), gap = Math.hypot(p.x - mark.x, p.y - mark.y), cap = sw.aim.fast;
    let own = 0, fast = 0, shipFast = 0, px = p.x, py = p.y, pz = p.z, sx = mark.x, sy = mark.y, sz = mark.z, secs = 0, struck = 0;
    while (secs < lead + 3 && !(struck & SHIP) && sw.hunter >= 0) {
      struck = s.step(); secs += H;
      shipFast = Math.max(shipFast, Math.hypot(mark.x - sx, mark.y - sy, mark.z - sz) / H);
      if (!(struck & SHIP)) {
        // (how far the piece has moved along the line between the two, as the window shows them: its own share of the closing)
        const gx = (px + p.x - sx - mark.x) / 2, gy = (py + p.y - sy - mark.y) / 2;
        own -= ((p.x - px) * gx + (p.y - py) * gy) / (Math.hypot(gx, gy) || 1);
        if (secs > 2.5 * H) fast = Math.max(fast, Math.hypot(p.x - px, p.y - py, p.z - pz) / H);
        px = p.x; py = p.y; pz = p.z;
      }
      sx = mark.x; sy = mark.y; sz = mark.z;
    }
    return { i, size, gap, cap, own, share: own / (gap - Math.hypot(px - sx, py - sy)), fast, shipFast, secs, struck: !!(struck & SHIP), held };
  }
  return null;
}
/**
 * The first piece sent in that cloud as a flight sends it: looked for ten times a second while the ship's end would be seen, the strike held back while pieces
 * are about and none is fit, and after `most` s of that (0: no limit) a piece let go that is not fit. `kind`: what it was as it set off (fit; not fit but on a
 * fair way of its own; or only in reach); `most`: whether it is the largest of its kind; then it is flown to its end. Null: none was sent.
 */
function waited(seed: number, most: number, ask: Omit<Fair, 'lie'> = SHIPPED) {
  const s = scene(seed), { sw, mark } = s;
  let held = 0, back = false;
  for (let t = 0; t < 50 && sw.pieces.some((b) => b.live); t += 0.1, s.stepFor(0.1)) {
    if (back) held += 0.1;
    if (!s.clear()) continue;
    const late = heldLong(held, most), fair = { ...ask, lie: s.lie };
    const look = (f: Fair) => { const got = hunt(sw, mark, LEAD, RAD, inView, f); letGo(sw); return got; };
    if (!look({ ...fair, late })) { back = sw.held; continue; }
    const kind = look(fair) ? 'fit' : look({ ...fair, size: 0 }) ? 'way' : 'reach';
    hunt(sw, mark, LEAD, RAD, inView, { ...fair, late });
    const i = sw.hunter, p = sw.pieces[i], size = drawnSize(p, i, LEAD), cap = sw.aim.fast, way = sw.aim.on;
    // (the largest of its kind: one that big is found the stricter way, and none bigger is)
    const stricter = kind === 'way' ? fair : { ...fair, way: 0, pace: 0 }, largest = kind === 'fit' || (look({ ...stricter, size }) && !look({ ...stricter, size: size + 0.01 }));
    hunt(sw, mark, LEAD, RAD, inView, { ...fair, late });
    let fast = 0, px = p.x, py = p.y, pz = p.z, secs = 0, struck = 0;
    while (secs < LEAD + 3 && !(struck & SHIP) && sw.hunter >= 0) {
      struck = s.step(); secs += H;
      if (!(struck & SHIP) && secs > 2.5 * H) fast = Math.max(fast, Math.hypot(p.x - px, p.y - py, p.z - pz) / H);
      px = p.x; py = p.y; pz = p.z;
    }
    return { t: +t.toFixed(1), held: +held.toFixed(1), late, i, same: sw.pieces[i] === p && i >= 0, kind, largest, size, way, cap, fast, secs, struck: !!(struck & SHIP) };
  }
  return null;
}
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

describe('the piece that ends the ship is one a reader sees', () => {
  it('ships asking for a piece of 6 px on a way of its own at no more than twice the ship\'s pace', () => {
    expect([DEFAULTS.hitSize, DEFAULTS.hitWay, DEFAULTS.hitPace, DEFAULTS.hitInk]).toEqual([6, 1, 2, 1]);
  });

  it('is never smaller than asked as it is drawn when it strikes, and the ship is still ended', () => {
    for (const seed of SEEDS) {
      const got = sent(seed, SHIPPED);
      expect(got, `cloud ${seed}`).not.toBeNull();
      expect(got!.size, `cloud ${seed}`).toBeGreaterThanOrEqual(DEFAULTS.hitSize);
      expect(got!.struck, `cloud ${seed}`).toBe(true);
      expect(got!.secs, `cloud ${seed}`).toBeGreaterThanOrEqual(LEAD);
      expect(got!.secs, `cloud ${seed}`).toBeLessThan(LEAD + 1);
    }
    // (the same with the old way in: the nearest piece of those big enough, with and without a time to be seen coming)
    for (const lead of [LEAD, 0]) for (const seed of SEEDS.slice(0, 4)) expect(sent(seed, { size: 5, way: 0, pace: 0 }, lead)!.size, `cloud ${seed}`).toBeGreaterThanOrEqual(5);
  });

  it('with no piece big enough none is sent: the strike waits, and says that a piece would have gone as it always did', () => {
    const s = scene(3), { sw, mark } = s;
    while (!s.clear()) s.stepFor(0.1);
    expect(hunt(sw, mark, LEAD, RAD, inView)).toBe(true);
    letGo(sw);
    expect(hunt(sw, mark, LEAD, RAD, inView, { size: 40, way: 0, pace: 0, lie: s.lie })).toBe(false);
    expect([sw.hunter, sw.held]).toEqual([-1, true]);
    expect(hunt(sw, mark, LEAD, RAD, inView, { size: 40, way: 1, pace: 2, lie: s.lie })).toBe(false);
    expect([sw.hunter, sw.held]).toEqual([-1, true]);
    // (and nothing strikes meanwhile: the cloud goes on round the ship that is given to it)
    expect(sent(3, { size: 40, way: 1, pace: 2 })).toBeNull();
    // with no piece about at all there is nothing that would have gone: that wait is the old one
    const empty: Swarm = createSwarm(seeded(5));
    expect(hunt(empty, mark, LEAD, RAD, inView, { ...SHIPPED, lie: s.lie })).toBe(false);
    expect(empty.held).toBe(false);
  });

  it('off, the piece and its way are the ones they always were', () => {
    for (const seed of SEEDS.slice(0, 6)) {
      const was = sent(seed, null)!, off = sent(seed, TODAY)!;
      expect(off).toEqual(was);
      expect(off.cap).toBe(0);
    }
  });

  it('closes most of the way to the ship itself: over half of it in every cloud, where the ship used to fly most of it', () => {
    const now = SEEDS.map((seed) => sent(seed, SHIPPED)!.share), was = SEEDS.map((seed) => sent(seed, TODAY)!.share);
    for (let k = 0; k < SEEDS.length; k++) expect(now[k], `cloud ${SEEDS[k]}`).toBeGreaterThanOrEqual(0.5);
    expect(median(was)).toBeLessThan(0.5);
    expect(median(now)).toBeGreaterThan(median(was));
    // (and it is seen from far enough off for that to be watched: from half as far again on the page as a piece seen coming is taken from, and it closes that much itself)
    for (const seed of SEEDS) {
      const got = sent(seed, SHIPPED)!, least = 1.5 * Math.max(40, 4 * RAD);
      expect(got.gap, `cloud ${seed}`).toBeGreaterThanOrEqual(least);
      expect(got.own, `cloud ${seed}`).toBeGreaterThanOrEqual(0.9 * least);
    }
  });

  it('never moves faster than its limit, which is the ship\'s own fastest pace over that time, times what is asked', () => {
    for (const seed of SEEDS) {
      const got = sent(seed, SHIPPED)!;
      expect(got.cap, `cloud ${seed}`).toBeGreaterThan(0);
      expect(got.fast, `cloud ${seed}`).toBeLessThanOrEqual(got.cap * 1.001);
      expect(got.cap / got.shipFast, `cloud ${seed}`).toBeLessThanOrEqual(DEFAULTS.hitPace * 1.02);
    }
    // (another limit holds as well; with none asked for there is none)
    for (const seed of SEEDS.slice(0, 4)) {
      const other = sent(seed, { size: 0, way: 1, pace: 2.4 })!;
      expect(other.fast, `cloud ${seed}`).toBeLessThanOrEqual(other.cap * 1.001);
      expect(sent(seed, { size: 0, way: 1, pace: 0 })!.cap, `cloud ${seed}`).toBe(0);
    }
  });
});

describe('the wait for a fit piece has an end', () => {
  const NONE_FIT: Omit<Fair, 'lie'> = { size: 40, way: DEFAULTS.hitWay, pace: DEFAULTS.hitPace };

  it('ships at 8 s, is over from then on, and with no limit is never over', () => {
    expect(DEFAULTS.hitHold).toBe(8);
    expect([heldLong(0, 8), heldLong(7.99, 8), heldLong(8, 8), heldLong(30, 8)]).toEqual([false, false, true, true]);
    expect([heldLong(0, 0), heldLong(8, 0), heldLong(1e9, 0)]).toEqual([false, false, false]);
  });

  it('after it, in a cloud where no piece is ever fit, one that is not goes and the ship is ended; with no limit none goes, as it was', () => {
    for (const seed of SEEDS) {
      const got = waited(seed, DEFAULTS.hitHold, NONE_FIT);
      expect(got, `cloud ${seed}`).not.toBeNull();
      expect([got!.late, got!.struck, got!.same], `cloud ${seed}`).toEqual([true, true, true]);
      expect(got!.held, `cloud ${seed}`).toBeGreaterThanOrEqual(DEFAULTS.hitHold);
      // (it goes the first time the ship's end would be seen after the wait: within one more turn round the planet)
      expect(got!.held, `cloud ${seed}`).toBeLessThan(DEFAULTS.hitHold + 13);
      expect(got!.secs, `cloud ${seed}`).toBeGreaterThanOrEqual(LEAD);
      expect(got!.secs, `cloud ${seed}`).toBeLessThan(LEAD + 1);
      expect(waited(seed, 0, NONE_FIT), `cloud ${seed}`).toBeNull();
    }
  });

  it('the piece that goes then is the largest that has a fair way of its own, whatever its size', () => {
    // (clouds 12 and 15 as shipped: when the wait is over only shards under 6 px have a fair way)
    for (const seed of [12, 15]) {
      const got = waited(seed, DEFAULTS.hitHold)!;
      expect([got.late, got.kind, got.largest, got.struck], `cloud ${seed}`).toEqual([true, 'way', true, true]);
      expect(got.size, `cloud ${seed}`).toBeLessThan(DEFAULTS.hitSize);
      expect(got.size, `cloud ${seed}`).toBeGreaterThan(0);
    }
    // (and wherever one has a fair way it is one of those, the largest: no piece that only is in reach goes before it)
    for (const seed of SEEDS) { const got = waited(seed, DEFAULTS.hitHold, NONE_FIT)!; expect(got.largest, `cloud ${seed}`).toBe(true); }
  });

  it('with no piece on a fair way it is the largest in reach, sent on a way of its own and no faster than the limit', () => {
    // (clouds 5 and 19 as shipped: when the wait is over no piece has a fair way)
    for (const seed of [5, 19]) {
      const got = waited(seed, DEFAULTS.hitHold)!;
      expect([got.late, got.kind, got.largest, got.struck], `cloud ${seed}`).toEqual([true, 'reach', true, true]);
      expect(got.way, `cloud ${seed}`).toBe(DEFAULTS.hitWay);
      expect(got.cap, `cloud ${seed}`).toBeGreaterThan(0);
      expect(got.fast, `cloud ${seed}`).toBeLessThanOrEqual(got.cap * 1.001);
      expect(got.secs, `cloud ${seed}`).toBeLessThan(LEAD + 1);
    }
    // (every piece that goes after the wait flies the same way under the same limit)
    for (const seed of SEEDS) {
      const got = waited(seed, DEFAULTS.hitHold, NONE_FIT)!;
      expect(got.way, `cloud ${seed}`).toBe(DEFAULTS.hitWay);
      expect(got.fast, `cloud ${seed}`).toBeLessThanOrEqual(got.cap * 1.001);
    }
  });

  it('a fit piece still goes before any other, after the wait as before it', () => {
    // (clouds 6, 7, 9 and 22: the wait is over and a fit piece is there)
    for (const seed of [6, 7, 9, 22]) {
      const got = waited(seed, DEFAULTS.hitHold)!, was = sent(seed, SHIPPED)!;
      expect([got.late, got.kind], `cloud ${seed}`).toEqual([true, 'fit']);
      expect([got.i, got.size, got.secs], `cloud ${seed}`).toEqual([was.i, was.size, was.secs]);
    }
  });

  it('with no limit the piece, its way and its time are the ones they were', () => {
    for (const seed of SEEDS) {
      const off = waited(seed, 0)!, was = sent(seed, SHIPPED)!;
      expect([off.late, off.kind], `cloud ${seed}`).toEqual([false, 'fit']);
      expect([off.i, off.size, off.cap, off.secs, off.struck], `cloud ${seed}`).toEqual([was.i, was.size, was.cap, was.secs, was.struck]);
    }
    for (const seed of SEEDS.slice(0, 6)) expect(sent(seed, { ...SHIPPED, late: false }), `cloud ${seed}`).toEqual(sent(seed, SHIPPED));
    // (the old way too: with the wait over the largest piece goes where none is big enough, and before it none does)
    const s = scene(3), { sw, mark } = s;
    while (!s.clear()) s.stepFor(0.1);
    for (const lead of [LEAD, 0]) {
      expect(hunt(sw, mark, lead, RAD, inView, { size: 40, way: 0, pace: 0, lie: s.lie, late: false })).toBe(false);
      expect(hunt(sw, mark, lead, RAD, inView, { size: 40, way: 0, pace: 0, lie: s.lie, late: true })).toBe(true);
      const size = drawnSize(sw.pieces[sw.hunter], sw.hunter, lead > 0 ? lead : HUNT);
      letGo(sw);
      expect(hunt(sw, mark, lead, RAD, inView, { size, way: 0, pace: 0, lie: s.lie })).toBe(true);
      letGo(sw);
      expect(hunt(sw, mark, lead, RAD, inView, { size: size + 0.01, way: 0, pace: 0, lie: s.lie })).toBe(false);
    }
    // with no piece about at all there is none to send, however long the wait has been
    const empty: Swarm = createSwarm(seeded(5));
    expect(hunt(empty, mark, LEAD, RAD, inView, { ...SHIPPED, lie: s.lie, late: true })).toBe(false);
    expect(empty.held).toBe(false);
  });
});
