import { describe, expect, it } from 'vitest';
import { HIT_WAIT, PAST, SHIP, SHORT, STAYS, STEPS, blow, commit, createSwarm, dodgeDraw, hunt, launch, letGo, onLine, passGap, stalk, stepSwarm, strikeLead, strikeSeen, type Pivot } from '../src/core/swarm';
import { orbitPoint } from '../src/core/orbit';
import { debrisAt, dodge, dodgeDistance } from '../src/assets/dodge';

const R = 46, H = 1 / 60, RAD = 8.16;
const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
/** A near pass, as flight/sats makes it: the piece is held to a way this many times the ship's reach to one side of it, and only if it will come no nearer than this many. */
const GAP = 1.7, LEAST = 1.3;
const LIES = [{ far: 3, inc: 24, ax: 17 }, { far: 2.8, inc: 40, ax: 54 }, { far: 2.8, inc: 55, ax: 91 }, { far: 3.1, inc: 62, ax: 102 }];

/**
 * A ship on its orbit lets four satellites out, one is blown apart, and a piece of it is sent at the ship as flight/sats sends it: straight on (`kind` STAYS), or
 * round to the line of the hull and held to its pass, the ship stepping its full step (STEPS) or too short a one (SHORT). `h`: the frame, s. What came of it.
 * `near` (1 or -1, a side of the hull): no step at all, the piece is brought to and held to a way through the place beside the ship, and until it is held to it
 * the pieces are given a ship that nothing strikes.
 */
function threat(seed: number, kind: number, h = H, rad = RAD, near = 0) {
  const rnd = seeded(seed), sw = createSwarm(rnd), lie = { ...LIES[seed % LIES.length], th: 2 + rnd() * 3 };
  const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 };
  const way: Pivot = { x: 0, y: 0, z: 0, ax: 0, ay: -1 }, mark = { x: 0, y: 0, z: 0, r: rad }, ghost = { x: 0, y: 0, z: 0, r: 0 }, off = { ms: -1, nx: 0, ny: 0, far: 0 }, side = { x: 0, y: 0 };
  const ship = () => {
    orbitPoint(lie, R, 1, P);
    const v = Math.hypot(P.vx, P.vy) || 1, f = off.ms >= 0 ? off.far * debrisAt(dodge.keys, off.ms, 2) : 0;
    way.x = P.x; way.y = P.y; way.z = P.z; way.ax = P.vx / v; way.ay = P.vy / v;
    mark.x = P.x + off.nx * f; mark.y = P.y + off.ny * f; mark.z = P.z;
    ghost.x = mark.x; ghost.y = mark.y; ghost.z = mark.z;
    // (the place beside the ship turns with the hull until the piece is held to its pass, and from then keeps where it lay from the ship)
    if (near && !sw.pass.on) { side.x = -way.ay * near * GAP * rad; side.y = way.ax * near * GAP * rad; }
    if (near) { way.x += side.x; way.y += side.y; }
  };
  const go = (dt: number) => { orbitPoint(lie, R, 1, P); lie.th += P.w * dt; if (off.ms >= 0) off.ms += dt * 1000; ship(); };
  for (let i = 0; i < 4; i++) { ship(); launch(sw, lie, mark, R, (4 - i) * 3); for (let t = 0; t < 1.9; t += H) { go(H); stepSwarm(sw, H, R); } }
  for (let t = 0, T = 6 + rnd() * 6; t < T; t += H) { go(H); stepSwarm(sw, H, R); }
  blow(sw, Math.floor(rnd() * 4));
  for (let t = 0; t < 3; t += H) { go(H); stepSwarm(sw, H, R, [], [], mark, way); }
  const lead = Math.min(dodge.maxRangePx - 4, Math.max(dodge.minRangePx, dodge.minRangeRadii * rad) + 8);
  const res = { out: 'none', held: false, said: 0, least: Infinity, tries: 0, jump: 0, range: 0 };
  for (let t = 0; t < 40 && res.out === 'none'; t += h) {
    go(h);
    if (sw.hunter < 0 && off.ms < 0) { if (kind === STAYS) hunt(sw, mark); else stalk(sw, way, lead, res.tries > 4 ? Infinity : 160, 2 * rad); }
    else if (sw.hunter >= 0 && sw.way.lead && !sw.pass.on) {
      if (near && onLine(sw, rad)) {
        const gap = passGap(sw, way.ay * near, -way.ax * near, GAP * rad, true);
        if (gap >= LEAST * rad && commit(sw)) { res.held = true; res.said = gap; res.range = Math.hypot(sw.way.rx, sw.way.ry); }
      } else if (onLine(sw, rad)) {
        const far = dodgeDistance(rad, kind === SHORT);
        let side = 0, gap = kind === SHORT ? Infinity : -Infinity;
        for (let s = 1; s >= -1; s -= 2) { const g = passGap(sw, -way.ay * s, way.ax * s, far); if (kind === SHORT ? g < gap : g > gap) { gap = g; side = s; } }
        if ((kind === SHORT ? gap < 0.9 * rad : gap >= 1.5 * rad) && commit(sw)) { off.ms = 0; off.nx = -way.ay * side; off.ny = way.ax * side; off.far = far; res.held = true; res.said = gap; res.range = Math.hypot(sw.way.rx, sw.way.ry); }
      }
      if (!sw.pass.on && sw.hunt > 3.1) { letGo(sw); res.tries++; }
    }
    const n = sw.hunter, p = sw.pieces[n], x = p?.x ?? 0, y = p?.y ?? 0, held = sw.pass.on;
    const struck = stepSwarm(sw, h, R, [], [], near && !sw.pass.on ? ghost : mark, way);
    if (held && sw.pass.on) res.least = Math.min(res.least, Math.hypot(p.x - mark.x, p.y - mark.y, p.z - mark.z));
    if (struck & SHIP) res.out = 'hit';
    else if (struck & PAST) { res.out = 'past'; res.jump = Math.hypot(sw.pieces[n].x - x, sw.pieces[n].y - y); }
  }
  return res;
}

describe('the step aside from a piece of wreckage', () => {
  it('is drawn once a cloud: never at chance 0, and never twice running before a ship has been lost', () => {
    let drawn = 0;
    const count = () => { drawn++; return 0; };
    expect(dodgeDraw(count, 0, 0, 0)).toBe(STAYS);
    expect(drawn).toBe(0);
    const rnd = seeded(7), n = [0, 0, 0];
    for (let i = 0; i < 4000; i++) n[dodgeDraw(rnd, 0.6, 0, 0)]++;
    expect(n[STAYS] / 4000).toBeCloseTo(0.4, 1);
    expect(n[SHORT] / 4000).toBeCloseTo(0.6 * dodge.failChance, 1);
    expect(n[STEPS] / 4000).toBeCloseTo(0.6 * (1 - dodge.failChance), 1);
    // it has stepped clear once and no ship has been lost: the next piece strikes, whatever is drawn (and one number is still drawn, so the rest fall as they would)
    for (let i = 0; i < 50; i++) expect(dodgeDraw(rnd, 1, 1, 0)).toBe(STAYS);
    expect(dodgeDraw(count, 1, 1, 0)).toBe(STAYS);
    expect(drawn).toBe(1);
    // once one has been lost it may step clear again
    expect(dodgeDraw(() => 0.5, 1, 1, 1)).toBe(STEPS);
    expect(dodgeDraw(() => 0.1, 1, 0, 0)).toBe(SHORT);
    expect(dodgeDraw(() => 0.99, 0.6, 0, 0)).toBe(STAYS);
  });

  it('saves the ship that steps its full step, and loses the one whose push is too short: the same piece, the same way in', () => {
    let saves = 0, losses = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const full = threat(seed, STEPS), short = threat(seed, SHORT);
      if (full.held) {
        // seen coming from far enough, it goes by through the place the ship left, with room to spare, as it was said to; and let go there it does not jump
        expect(full.out).toBe('past');
        expect(full.range).toBeGreaterThanOrEqual(Math.max(dodge.minRangePx, dodge.minRangeRadii * RAD));
        expect(full.least).toBeGreaterThan(1.5 * RAD);
        expect(full.least).toBeGreaterThan(full.said - 1.5);
        expect(full.jump).toBeLessThan(6);
        saves++;
      }
      if (short.held) { expect(short.out).toBe('hit'); expect(short.said).toBeLessThan(0.9 * RAD); losses++; }
    }
    expect(saves).toBeGreaterThanOrEqual(22);
    expect(losses).toBeGreaterThanOrEqual(22);
  });

  it('is struck every time it does not try, as it was before it could', () => {
    for (let seed = 1; seed <= 24; seed++) expect(threat(seed, STAYS).out).toBe('hit');
  });

  it('ends the same way on slow frames: a short push is still struck, a full step still clears', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const full = threat(seed, STEPS, 0.05), short = threat(seed, SHORT, 0.05);
      if (full.held) expect(full.out).toBe('past');
      if (short.held) expect(short.out).toBe('hit');
    }
  });

  it('lets a piece go by close with no step at all: held to a way beside the ship, it comes near and never touches it', () => {
    let passes = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const by = threat(seed, STEPS, H, RAD, seed % 2 ? 1 : -1);
      if (!by.held) continue;
      // the ship has not moved and can be struck all through the pass: the piece goes by outside its reach, as near as it was said to, and within two reaches
      expect(by.out).toBe('past');
      expect(by.least).toBeGreaterThan(LEAST * RAD - 1.5);
      expect(by.least).toBeGreaterThan(by.said - 1.5);
      expect(by.least).toBeLessThan(2 * RAD);
      expect(by.jump).toBeLessThan(6);
      passes++;
    }
    expect(passes).toBeGreaterThanOrEqual(20);
    // on slow frames too
    for (let seed = 1; seed <= 12; seed++) { const by = threat(seed, STEPS, 0.05, RAD, 1); if (by.held) { expect(by.out).toBe('past'); expect(by.least).toBeGreaterThan(RAD); } }
  });

  it('holds back the piece that ends a ship with no step until its end will be seen whole, and not for ever', () => {
    // no view asked for: it goes at once, as it did
    expect(strikeSeen(0, 0, false, 0)).toBe(true);
    // view enough ahead and room in the window: it goes
    expect(strikeSeen(2.5, 2.5, true, 0)).toBe(true);
    // too short a view, or too near the window's edge: it waits
    expect(strikeSeen(2.4, 2.5, true, 0)).toBe(false);
    expect(strikeSeen(0, 2.5, true, 3)).toBe(false);
    expect(strikeSeen(5, 2.5, false, HIT_WAIT - 0.1)).toBe(false);
    // held back long enough with the ship in sight, it goes all the same: a planet with no pass that long still ends a ship
    expect(strikeSeen(0, 2.5, false, HIT_WAIT)).toBe(true);
  });

  it('strikes a ship that is held to no step at all, and one let go of before its pass is left alone', () => {
    const sw = createSwarm(seeded(3)), way: Pivot = { x: 150, y: 0, z: 0, ax: 0, ay: -1 }, mark = { x: 150, y: 0, z: 0, r: RAD };
    launch(sw, { far: 3.2, inc: 0, ax: 0, th: 0 }, { x: 150, y: -60, z: 0 }, R);
    for (let t = 0; t < 1; t += H) stepSwarm(sw, H, R);
    blow(sw, 0);
    for (let t = 0; t < 1; t += H) stepSwarm(sw, H, R);
    expect(stalk(sw, way, 60)).toBe(true);
    expect(commit(sw)).toBe(false); // (not before it has been watched for two steps)
    let on = false;
    for (let t = 0; t < 3.2 && !on; t += H) { stepSwarm(sw, H, R, [], [], mark, way); on = onLine(sw, RAD); }
    expect(on).toBe(true);
    // with no step the pass goes through the ship's middle; a step of 19 px either way clears it by more than its reach
    expect(passGap(sw, 1, 0, 0)).toBeLessThan(1);
    expect(passGap(sw, 1, 0, 19)).toBeGreaterThan(1.5 * RAD);
    expect(passGap(sw, -1, 0, 19)).toBeGreaterThan(1.5 * RAD);
    const n = sw.hunter, p = sw.pieces[n], x = p.x, y = p.y;
    letGo(sw);
    expect(sw.hunter).toBe(-1);
    stepSwarm(sw, H, R, [], [], null);
    expect(Math.hypot(p.x - x, p.y - y)).toBeLessThan(3);
    // sent again and held to its pass, with the ship staying where it is: struck, at the crossing
    expect(stalk(sw, way, 60)).toBe(true);
    let struck = 0, ms = 0;
    for (let t = 0; t < 8 && !(struck & (SHIP | PAST)); t += H) {
      if (!sw.pass.on && onLine(sw, RAD)) commit(sw);
      struck = stepSwarm(sw, H, R, [], [], mark, way);
      if (sw.pass.on) ms = sw.pass.ms;
    }
    expect(struck & SHIP).toBe(SHIP);
    expect(ms).toBeLessThan(dodge.crossingMs);
    expect(ms).toBeGreaterThan(dodge.minimumWarningMs);
  });
});

/**
 * Two flights that lost the ship to a stray on the first cloud, at the step the piece it had stepped clear of was let go: how far that flight's ship could be
 * struck from, and where the stray lay from its middle, px.
 */
const LOST = [{ flight: 17, r: 10.81, x: 6.05, y: -1.4 }, { flight: 199, r: 10.06, x: 3.01, y: 1.01 }];

describe('a stray, on the step the pass ends', () => {
  /** A ship that has stepped clear of the piece held to its pass, and another piece of the same cloud; `strayOn` puts that one `at` from the ship's middle on the step asked. */
  const passing = (r: number) => {
    const sw = createSwarm(seeded(3)), way: Pivot = { x: 100, y: 0, z: 0, ax: 0, ay: -1 }, mark = { x: 100, y: 0, z: 0, r };
    launch(sw, { far: 3.2, inc: 0, ax: 0, th: 0 }, { x: 150, y: -60, z: 0 }, R);
    for (let t = 0; t < 1; t += H) stepSwarm(sw, H, R);
    blow(sw, 0);
    for (let t = 0; t < 1; t += H) stepSwarm(sw, H, R);
    expect(stalk(sw, way, 60)).toBe(true);
    for (let t = 0; t < 3.2 && !onLine(sw, r); t += H) stepSwarm(sw, H, R, [], [], { ...mark, r: 0 }, way);
    expect(commit(sw)).toBe(true);
    mark.x += 40; // (stepped aside)
    // (one later in the list than the piece held to its pass: the ones before it are looked at while the pass still stands)
    const stray = sw.pieces.findIndex((p, i) => i > sw.hunter && p.live);
    expect(stray).toBeGreaterThan(sw.hunter);
    const p = sw.pieces[stray];
    const strayOn = (at: { x: number; y: number }) => {
      p.ox += mark.x + at.x - p.x; p.oy += mark.y + at.y - p.y; p.oz += mark.z - p.z; p.vx = p.vy = p.vz = 0;
      return stepSwarm(sw, H, R, [], [], mark, way);
    };
    const step = () => stepSwarm(sw, H, R, [], [], mark, way);
    return { sw, step, strayOn, hunter: sw.hunter };
  };

  it.each(LOST)('lets the ship be, as flight $flight did not', ({ r, x, y }) => {
    const { sw, step, strayOn } = passing(r);
    while (sw.pass.ms + H * 1000 < dodge.releaseMs) expect(step() & (SHIP | PAST)).toBe(0);
    expect(strayOn({ x, y }) & (SHIP | PAST)).toBe(PAST);
    expect(sw.pass.on).toBe(false);
  });

  it('lets the ship be where the pass ends for the held piece burning away', () => {
    const { sw, step, strayOn, hunter } = passing(RAD);
    step();
    sw.pieces[hunter].age = sw.pieces[hunter].life;
    step(); // (it goes out in this step, and the pass still stands)
    expect([sw.pieces[hunter].live, sw.pass.on]).toEqual([false, true]);
    expect(strayOn({ x: 2, y: 0 }) & SHIP).toBe(0);
    expect(sw.pass.on).toBe(false);
  });
});

describe('the ship\'s end, seen coming', () => {
  /**
   * The card that ends the ship, as flight/sats plays it with no step aside. The ship goes round inside a cloud of pieces (one of them always within its reach),
   * a ship that nothing strikes until a piece is sent; the piece is sent once the end will be seen (`view`: the seconds of clear view it has, of the `need`) and
   * is to be seen coming for `lead` seconds. `sight`: the ship is in sight for this long at a time and then out of it for a second, which lets go of any piece
   * that is on its way; another is sent 2.5 s later. What came of it: when it was struck, how long after the piece that struck it was sent, how many pieces
   * were let go of, and whether a piece other than the one sent ever struck.
   */
  function end(seed: number, lead: number, sight = Infinity, view = 10) {
    const sw = createSwarm(seeded(seed)), mark = { x: 0, y: 0, z: 0, r: RAD }, ghost = { x: 0, y: 0, z: 0, r: 0 };
    launch(sw, { far: 3.2, inc: 0, ax: 0, th: 0 }, { x: 150, y: -60, z: 0 }, R);
    for (let t = 0; t < 1; t += H) stepSwarm(sw, H, R);
    blow(sw, 0);
    for (let t = 0; t < 6; t += H) stepSwarm(sw, H, R);
    const stray = sw.pieces.find((b) => b.live)!;
    let waited = 0, coming = false, tryAt = 0, sentAt = -1, sent = -1, dropped = 0;
    for (let t = 0; t < 34; t += H) {
      if (stray.live) { mark.x = stray.x + 3; mark.y = stray.y; mark.z = stray.z; }
      const seen = t % (sight + 1) < sight;
      if (seen && sw.hunter < 0 && t >= tryAt) {
        const l = strikeLead(lead, waited), need = l > 0 ? Math.max(2.5, l + 0.7) : 2.5;
        if (!strikeSeen(view, need, true, waited)) waited += H;
        else if (hunt(sw, mark, l, RAD)) { coming = l > 0; sentAt = t; sent = sw.hunter; }
        else if (l > 0) waited += H;
      }
      ghost.x = mark.x; ghost.y = mark.y; ghost.z = mark.z;
      const struck = stepSwarm(sw, H, R, [], [], !seen ? null : sw.hunter < 0 ? ghost : mark);
      if (struck & SHIP) return { at: t, since: t - sentAt, dropped, waited, byOther: sw.pieces[sent].live, staged: coming };
      if (coming) { if (sw.hunter < 0) { coming = false; dropped++; tryAt = t + 2.5; } else waited += H; }
    }
    return { at: -1, since: -1, dropped, waited, byOther: false, staged: false };
  }

  it('is struck by the piece that was sent and by no other, the whole of the time after it set off', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const e = end(seed, 2.5);
      expect(e.at).toBeGreaterThanOrEqual(0);
      expect(e.staged).toBe(true);
      expect(e.byOther).toBe(false);
      expect(e.since).toBeGreaterThanOrEqual(2.5 - 1e-9);
      expect(e.since).toBeLessThan(2.5 + 2 * H);
      expect(e.dropped).toBe(0);
      // a longer time asked for is a longer time given
      const long = end(seed, 4);
      expect(long.since).toBeGreaterThanOrEqual(4 - 1e-9);
      expect(long.byOther).toBe(false);
    }
  });

  it('is struck as it always was with no time asked for: at once, by whichever piece is within its reach', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const e = end(seed, 0);
      expect(e.at).toBeGreaterThanOrEqual(0);
      expect(e.staged).toBe(false);
      expect(e.since).toBeLessThan(2 * H);
    }
  });

  it('is still ended when every piece sent is let go of: after the wait, the old way', () => {
    for (let seed = 1; seed <= 20; seed++) {
      // in sight for a second and a half at a time: no piece ever has its two and a half seconds
      const e = end(seed, 2.5, 1.5);
      expect(e.at).toBeGreaterThanOrEqual(0);
      expect(e.dropped).toBeGreaterThanOrEqual(3);
      expect(e.waited).toBeGreaterThanOrEqual(HIT_WAIT);
      expect(e.staged).toBe(false);
      // and when the view is never long enough (a small planet, or one at the window's edge): the same
      const blind = end(seed, 2.5, Infinity, 1);
      expect(blind.at).toBeGreaterThanOrEqual(HIT_WAIT - 2 * H);
      expect(blind.at).toBeLessThan(HIT_WAIT + 3);
      expect(blind.staged).toBe(false);
    }
  });
});
