import { describe, expect, it } from 'vitest';
import { GEAR_VIEW, HOME_ROOM, HOME_WAIT, createOrbit, homeRoom, orbitJoin, orbitLeaves, orbitMove, orbitPoint, orbitSeen, orbitSettled, orbitShade, orbitStart, orbitTall, orbitTug, orbitView } from '../src/core/orbit';
import { SCORCH_MAX, scorchLand, scorchStep } from '../src/core/wear';

const X = 1449, Y = 300, R = 46, H = 1 / 240, TOP = 210;
/** Joined at the planet, exactly on the orbit. */
function joined(r = R) {
  const o = createOrbit(), p = orbitJoin(r);
  orbitStart(o, { x: X + p.x, y: Y + p.y, vx: p.vx, vy: p.vy }, r);
  return o;
}
const rnd = (() => { let i = 0; return () => [0.1, 0.9, 0.2, 0.3, 0.8, 0.5][i++ % 6]; })();
/** Out of sight: past the window's edge, or behind the planet. */
const hidden = (z: number, s: { x: number; y: number }, r = R) => s.x > 1444 || (z < 0 && Math.hypot(s.x - X, s.y - Y) < r);

describe('the ship round the planet', () => {
  it('comes in at the left, up of the middle, goes behind, and comes back low from right to left', () => {
    const o = joined(), p0 = orbitJoin(R);
    expect(p0.x).toBeLessThan(-1.5 * R); expect(p0.y).toBeLessThan(0); expect(p0.vx).toBeGreaterThan(0);
    const back = orbitPoint({ ...o, th: 1.5 * Math.PI }, R, 1), front = orbitPoint({ ...o, th: 0.5 * Math.PI }, R, 1);
    expect(back.z).toBeLessThan(-R); expect(back.vx).toBeGreaterThan(0); expect(back.y).toBeLessThan(0);
    expect(front.z).toBeGreaterThan(R); expect(front.vx).toBeLessThan(0); expect(front.y).toBeGreaterThan(0);
    const s = orbitMove(o, H, X, Y, R, TOP);
    expect(Math.hypot(s.x - X - p0.x, s.y - Y - p0.y)).toBeLessThan(1);
  });

  it('comes in at speed, and on two passes turns tail first, holds there dark a moment, then lights up and slows', () => {
    const o = joined(), burns: { flip: number; thrust: number; held: number }[] = [];
    let lit = false, back = 0, one = 0, turned = -1, burnt = false, dark = 0, noseFirst = 0;
    expect(o.pace).toBeGreaterThan(1.8);
    for (let t = 0; t < 20; t += H) {
      const was = o.pace, s = orbitMove(o, H, X, Y, R, TOP, rnd), slowing = o.pace < was;
      if (o.flip < 1) turned = -1; else if (turned < 0) turned = t;
      if (o.flip === 0) { if (burnt) noseFirst++; burnt = false; }
      if (slowing && !lit) { burns.push({ flip: o.flip, thrust: o.thrust, held: t - turned }); burnt = true; }
      if (slowing) expect(hidden(o.z, s)).toBe(false);
      // from the first puff of the turn until the burn, nothing comes out of the engine
      if (o.flip > 0 && !burnt) dark = Math.max(dark, o.thrust);
      lit = slowing;
      if (!one && o.pass === 1) one = t;
      if (!back && o.pace === 1 && o.flip === 0) back = t;
    }
    expect(burns.length).toBe(2); expect(dark).toBe(0); expect(noseFirst).toBe(2);
    for (const b of burns) { expect(b.flip).toBe(1); expect(b.thrust).toBeLessThan(0.05); expect(b.held).toBeGreaterThan(0.35); expect(b.held).toBeLessThan(0.5); }
    expect(one).toBeLessThan(5); expect(back).toBeGreaterThan(0); expect(back).toBeLessThan(15);
  });

  it('keeps its engine dark through the turn even with the planet scrolled away under it', () => {
    const o = joined();
    let y = Y, most = 0;
    for (let t = 0; t < 8; t += H) {
      orbitMove(o, H, X, y, R, TOP, rnd);
      if (o.flip > 0.3) y = Y + 600;
      if (o.flip > 0.6 && o.pace === o.came) most = Math.max(most, o.thrust);
    }
    expect(y).not.toBe(Y); expect(o.pace).toBeLessThan(o.came); expect(most).toBe(0);
  });

  it.each([[46, 'at the top of the page'], [78, 'at its foot']])('planet radius %i, %s: in sight nearly all the time, never gone for long, and over the poles in the end', (r) => {
    const o = joined(r);
    let gone = 0, most = 0, seen = 0, n = 0, last = orbitMove(o, H, X, Y, r, TOP, rnd), jump = 0;
    for (let t = 0; t < 110; t += H) {
      const s = orbitMove(o, H, X, Y, r, TOP, rnd), hid = hidden(o.z, s, r);
      gone = hid ? gone + H : 0; most = Math.max(most, gone); n++; if (!hid) seen++;
      if (!hid) jump = Math.max(jump, Math.hypot(s.x - last.x, s.y - last.y));
      last = s;
      expect(s.x).toBeGreaterThan(X - 215);
    }
    expect(seen / n).toBeGreaterThan(0.75); expect(most).toBeLessThan(2.6); expect(jump).toBeLessThan(2);
    expect(o.ax).toBeGreaterThan(75); expect(o.pass).toBeGreaterThan(5);
  });

  it.each([[600, 'a long way down'], [40, 'a little']])('the planet moved %i px: the orbit follows at the ship’s own pace and settles on it', (by) => {
    const o = joined();
    let fast = 0, over = 0;
    for (let t = 0; t < 9; t += H) { orbitMove(o, H, X, Y + by, R, TOP); fast = Math.max(fast, Math.hypot(o.cvx, o.cvy)); over = Math.max(over, o.cy - (Y + by)); }
    expect(fast).toBeLessThanOrEqual(TOP + 1); expect(over).toBeLessThan(6);
    expect(Math.abs(o.cy - Y - by)).toBeLessThan(1); expect(o.thrust).toBeLessThan(1.01);
  });

  it('leaves for home only in view, and from anywhere on its orbit is soon there when asked', () => {
    for (let from = 0; from < 40; from += 2.7) {
      const o = joined();
      let x = X, t = 0;
      for (; t < from; t += H) x = orbitMove(o, H, X, Y, R, TOP, rnd).x;
      o.hurry = true;
      for (t = 0; t < 6 && !orbitLeaves(o, x, R, 1440); t += H) x = orbitMove(o, H, X, Y, R, TOP, rnd).x;
      expect(t).toBeLessThan(2.6); expect(x).toBeLessThan(1420);
    }
  });

  /** Radians gone round in `secs`, from a settled slow orbit, with the planet's moons at `whirl` times their resting pace. */
  function settledThen(secs: number, whirl: number, each: (o: ReturnType<typeof createOrbit>, t: number) => void = () => {}) {
    const o = joined();
    for (let t = 0; t < 40 && !(orbitSettled(o) && o.burn === 0); t += H) orbitMove(o, H, X, Y, R, TOP, () => 0.99);
    expect(orbitSettled(o)).toBe(true);
    let gone = 0, most = 0;
    for (let t = 0; t < secs; t += H) {
      const was = o.th, s = orbitMove(o, H, X, Y, R, TOP, () => 0.99, whirl);
      gone += (o.th - was + 2 * Math.PI) % (2 * Math.PI); most = Math.max(most, Math.hypot(s.vx, s.vy)); each(o, t);
    }
    return { o, gone, most };
  }

  it('goes round quicker while a scroll has the planet spinning, but by less than the moons do, and not at once', () => {
    // a whole lap (the same stretch of the orbit either way, so the paces compare)
    const lap = (whirl: number) => { let at = 0; settledThen(30, whirl, (o, t) => { if (!at && o.age > 0 && t > 1 && (lapGone += 0) >= 0 && (turned(o) >= 2 * Math.PI)) at = t; }); return at; };
    let lapGone = 0, from = -1, sum = 0, last = 0;
    const turned = (o: { th: number }) => { if (from < 0) { from = o.th; last = o.th; sum = 0; } sum += (o.th - last + 2 * Math.PI) % (2 * Math.PI); last = o.th; return sum; };
    const still = lap(1); from = -1;
    const quick = lap(3.4);
    expect(still).toBeGreaterThan(10); expect(quick).toBeLessThan(0.62 * still); expect(quick).toBeGreaterThan(0.42 * still);
    const spun = settledThen(6, 3.4), first = settledThen(0.25, 3.4);
    expect(first.o.quick).toBeLessThan(1.45); expect(spun.o.quick).toBeGreaterThan(1.9); expect(spun.o.quick).toBeLessThan(2.1);
    // and settles back to its own pace when the page is still again
    for (let t = 0; t < 8; t += H) orbitMove(spun.o, H, X, Y, R, TOP, () => 0.99, 1);
    expect(spun.o.quick).toBeLessThan(1.02);
  });

  it('held by a beam it all but stops; it gets away on its engine, and is back at its own pace after', () => {
    const free = settledThen(1.2, 1);
    const held = settledThen(1.2, 1, (o, t) => { if (t === 0) orbitTug(o, -0.6); });
    expect(held.gone).toBeLessThan(0.6 * free.gone); expect(held.o.thrust).toBeLessThan(0.05);
    orbitTug(held.o, 1.3);
    let lit = 0, fast = 0;
    for (let t = 0; t < 1.2; t += H) { orbitMove(held.o, H, X, Y, R, TOP, () => 0.99); lit = Math.max(lit, held.o.thrust); fast = Math.max(fast, held.o.held); }
    expect(lit).toBeGreaterThan(0.9); expect(fast).toBeGreaterThan(1.2);
    orbitTug(held.o, 0);
    for (let t = 0; t < 2; t += H) orbitMove(held.o, H, X, Y, R, TOP, () => 0.99);
    expect(Math.abs(held.o.held)).toBeLessThan(0.01);
  });

  /** In a window 1440 by 800, and in view there. */
  const RIGHT = 1440, TALL = 800;
  const seenAt = (o: { z: number }, at: { x: number; y: number }) => o.z > 0 && at.x < RIGHT - 24 && at.y > 24 && at.y < TALL - 24;

  it('says how long the ship stays in view ahead, and it does, the orbit changing or not', () => {
    const { o } = settledThen(0, 1);
    // up to an orbit change, so that it swings into a new lie while it is looked along
    for (let t = 0; t < 40 && o.burn === 0; t += H) orbitMove(o, H, X, Y, R, TOP, () => 0.99);
    expect(o.burn).toBeGreaterThan(0);
    let long = 0;
    for (let n = 0; n < 24; n++) {
      const says = orbitView(o, R, RIGHT, TALL, 8), ahead = { ...o, v: { ...o.v } };
      let does = 0;
      for (; does < 8; does += H) if (!seenAt(ahead, orbitMove(ahead, H, X, Y, R, TOP, () => 0.99))) break;
      // (coming round to the mark again can pick another lie by chance, which nothing can say ahead of time)
      if (ahead.pass === o.pass) { expect(Math.abs(says - does)).toBeLessThan(0.35); if (does > 2) long++; }
      for (let t = 0; t < 0.5; t += H) orbitMove(o, H, X, Y, R, TOP, () => 0.99);
    }
    expect(long).toBeGreaterThan(8);
  });

  it('looks on through the mark where the orbit changes', () => {
    // a big planet near the top of the window; settled, the next time round is the first orbit change, and what it swings to then is not left to chance
    const r = 78, top = 120, o = createOrbit(), p = orbitJoin(r), move = () => orbitMove(o, H, X, top, r, TOP, () => 0.99);
    orbitStart(o, { x: X + p.x, y: top + p.y, vx: p.vx, vy: p.vy }, r);
    const inView = () => orbitView(o, r, RIGHT, TALL, 8) > 0;
    for (let t = 0; t < 40 && !(orbitSettled(o) && o.burn === 0); t += H) move();
    for (let t = 0; t < 40 && inView(); t += H) move();
    for (let t = 0; t < 40 && !inView(); t += H) move();
    expect(o.pass).toBe(o.next - 1);
    const says = orbitView(o, r, RIGHT, TALL, 8), ahead = { ...o, v: { ...o.v } };
    // too short for the gear here, though the orbit's passes are long enough for it: it waits, the change on the way or not
    expect(says).toBeLessThan(GEAR_VIEW); expect(orbitSeen(o, r, GEAR_VIEW, RIGHT, TALL, true)).toBe(false);
    let does = 0;
    for (; does < 8; does += H) if (!seenAt(ahead, orbitMove(ahead, H, X, top, r, TOP, () => 0.99))) break;
    expect(ahead.pass).toBe(o.pass + 1); expect(says).toBeGreaterThan(2.5); expect(Math.abs(says - does)).toBeLessThan(0.35);
  });

  it('holds an event for a pass long enough to see it, and where there is never one goes by the rule of thumb', () => {
    const { o } = settledThen(0, 1);
    const until = (ok: (ahead: number) => boolean) => { for (let t = 0; t < 40; t += H) { orbitMove(o, H, X, Y, R, TOP, () => 0.99); if (ok(orbitView(o, R, RIGHT, TALL, 8))) return; } throw new Error('never'); };
    until((s) => s > 5);
    expect(orbitSeen(o, R, GEAR_VIEW, RIGHT, TALL, false)).toBe(true);
    // the end of a pass: wait for the next
    until((s) => s > 0 && s < 1);
    expect(orbitSeen(o, R, GEAR_VIEW, RIGHT, TALL, true)).toBe(false);
    // the window's edge so far left that no pass is ever long enough
    expect(orbitSeen(o, R, GEAR_VIEW, X - 150, TALL, true)).toBe(true);
    expect(orbitSeen(o, R, GEAR_VIEW, X - 150, TALL, false)).toBe(false);
  });

  it('a flight home marks the tiles while the heat is on them, one flight’s worth at most', () => {
    let n = 0;
    for (let t = 0; t < 0.5; t += 1 / 60) n = scorchStep(n, 1, 0.8, 1 / 60);
    expect(n).toBeGreaterThan(0.2); expect(n).toBeLessThan(0.5);
    for (let t = 0; t < 3; t += 1 / 60) n = scorchStep(n, 1, 0.8, 1 / 60);
    expect(n).toBe(1); expect(scorchStep(n, 1, 0, 1)).toBe(1); expect(SCORCH_MAX).toBe(3);
  });

  it('a short flight home still leaves its whole mark, through the flip and the catch, and never more than one', () => {
    // short of heat: 0.09 of a mark burnt in by the flip
    let n = 0.09;
    const seen: number[] = [];
    for (const done of [0, 0.25, 0.5, 0.75, 1]) seen.push((n = scorchLand(n, 1, done)));
    expect(seen).toEqual([0.09, 0.25, 0.5, 0.75, 1]);
    // the heat had done more than the flip has yet: it does not go back; and a ship as marked as it gets stays there
    expect(scorchLand(0.8, 1, 0.3)).toBe(0.8); expect(scorchLand(2, 3, 1)).toBe(3); expect(scorchLand(SCORCH_MAX, SCORCH_MAX, 1)).toBe(SCORCH_MAX);
    // (home with nothing asked of it: nothing added)
    expect(scorchLand(1, 1, 1)).toBe(1);
  });

  it('flies after a planet that jumped away without going round nothing: in view, no faster than the orbit itself moves, and dark behind no planet', () => {
    // late in the way up the page jumped to its foot: the orbit starts where the ship is, the planet 560 px below
    const o = createOrbit(), p = orbitJoin(R), foot = 699;
    orbitStart(o, { x: X + p.x, y: 140 + p.y, vx: p.vx, vy: p.vy + 150 }, R, TOP);
    let fast = 0, out = 0, shade = 0, last = { x: X + p.x, y: 140 + p.y };
    for (let t = 0; t < 30; t += H) {
      const s = orbitMove(o, H, X, foot, R, TOP, () => 0.99, t < 1.5 ? 3.4 : 1), far = Math.hypot(o.cx - X, o.cy - foot) > 2 * R;
      if (far) { fast = Math.max(fast, Math.hypot(s.x - last.x, s.y - last.y) / H); shade = Math.max(shade, orbitShade(o, s.x, s.y, R)); if (s.x > 1440) out += H; }
      last = s;
    }
    expect(out).toBe(0); expect(fast).toBeLessThan(1.05 * TOP); expect(shade).toBeLessThan(0.05);
    // there, it goes round as ever and slows on two passes
    expect(Math.hypot(o.cx - X, o.cy - foot)).toBeLessThan(1); expect(o.lag).toBe(0); expect(orbitSettled(o)).toBe(true);
  });

  it('is not pushed much past its own speed by a hard scroll, and still brakes in two burns with a dark turn between', () => {
    const run = (whirl: number) => {
      const o = joined(), burns: number[] = [];
      let fast = 0, lit = 0, last = { x: X + orbitJoin(R).x, y: Y + orbitJoin(R).y };
      for (let t = 0; t < 30 && !orbitSettled(o); t += H) {
        const s = orbitMove(o, H, X, Y, R, TOP, () => 0.99, whirl);
        if (!hidden(o.z, s)) fast = Math.max(fast, Math.hypot(s.x - last.x, s.y - last.y) / H);
        last = s;
        // a braking burn: tail first with the engine lit, from its first light to the flame out
        if (o.flip > 0.5 && o.thrust > 0) lit += H;
        else if (lit > 0) { burns.push(lit); lit = 0; }
      }
      return { fast, burns, o };
    };
    const still = run(1), spun = run(3.4);
    expect(still.burns).toHaveLength(2); expect(spun.burns).toHaveLength(2);
    // each burn as long as on a still page: the two have not run into one
    for (const b of spun.burns) expect(b).toBeLessThan(Math.max(...still.burns) + 0.05);
    expect(spun.fast).toBeLessThan(1.25 * Math.max(TOP, still.fast)); expect(spun.o.cue).toBe(2);
  });

  it('begins its second braking cue only at a pass that finds the first over', () => {
    // brought round to the mark again while still tail first from the first cue: that pass is not the second cue
    const o = joined();
    for (let t = 0; t < 30 && o.pass < 1; t += H) orbitMove(o, H, X, Y, R, TOP, () => 0.99);
    for (let t = 0; t < 30 && o.flip < 1; t += H) orbitMove(o, H, X, Y, R, TOP, () => 0.99);
    expect(o.cue).toBe(1);
    const far = Math.atan2(Math.sin(o.inc * Math.PI / 180) * Math.sin(o.ax * Math.PI / 180), -Math.cos(o.ax * Math.PI / 180));
    o.th = far - 0.96;
    for (let i = 0; i < 24 && o.pass < 2; i++) orbitMove(o, H, X, Y, R, TOP, () => 0.99);
    expect(o.pass).toBe(2); expect(o.cue).toBe(1); expect(o.pace).toBeGreaterThan(1);
    // the next pass, the first long over, is
    for (let t = 0; t < 30 && o.pass < 3; t += H) orbitMove(o, H, X, Y, R, TOP, () => 0.99);
    expect(o.cue).toBe(2);
    for (let t = 0; t < 10 && !orbitSettled(o); t += H) orbitMove(o, H, X, Y, R, TOP, () => 0.99);
    expect(orbitSettled(o)).toBe(true);
  });

  it('wants more height to go home from the further to the side of the pad it is, and lets a low place go by for a better one', () => {
    expect(homeRoom(0)).toBeGreaterThan(HOME_ROOM); expect(homeRoom(87)).toBeGreaterThan(homeRoom(0) + 40); expect(homeRoom(-87)).toBe(homeRoom(87));
    expect(homeRoom(2000)).toBe(homeRoom(400));
    // a planet low by the pad, the ship in its slow orbit over the poles, the arms 112 px under the planet's middle and 50 px left of it
    const o = joined(), low = Y + 112, pad = X - 50, RIGHT = 1440;
    for (let t = 0; t < 120 && !(orbitSettled(o) && o.ax > 80 && Math.abs(o.v.ax) < 0.05); t += H) orbitMove(o, H, X, Y, R, TOP, () => 0.5);
    expect(o.ax).toBeGreaterThan(80);
    // with no home told it, any place in view will do, as before
    const free = { ...o };
    expect(free.room).toBe(Number.POSITIVE_INFINITY);
    o.hx = pad; o.hy = low; o.hurry = true;
    let left: { x: number; y: number } | null = null, passed = 0, most = -1e9;
    for (let t = 0; t < 2 * HOME_WAIT && !left; t += H) {
      const s = orbitMove(o, H, X, Y, R, TOP, () => 0.5), seen = (o.z > 0 || s.x < o.cx - 1.4 * R) && s.x < RIGHT - 24;
      if (seen) most = Math.max(most, o.room);
      if (orbitLeaves(o, s.x, R, RIGHT)) left = s;
      // the old rule alone (in view, 110 px up) would have gone from here
      else if (seen && s.y <= low - HOME_ROOM) passed += H;
    }
    expect(left).not.toBeNull(); expect(passed).toBeGreaterThan(0.2); expect(o.asked).toBeLessThan(HOME_WAIT);
    // where it leaves from is as good a place as this orbit has (within 20 px), with a good deal more height than the old least
    expect(o.room).toBeGreaterThan(most - 21); expect(low - left!.y).toBeGreaterThan(HOME_ROOM + 25);
    // and waited out, it goes from wherever it is in view
    const late = { ...o, room: -80, asked: HOME_WAIT, z: 10 };
    expect(orbitLeaves(late, X - 100, R, RIGHT)).toBe(true); expect(orbitLeaves({ ...late, asked: 0 }, X + 20, R, 1400)).toBe(false);
  });

  it('is a little bigger than it was, and no giant at the foot of the page', () => {
    expect(orbitTall(46)).toBeGreaterThan(23); expect(orbitTall(46)).toBeLessThan(32); expect(orbitTall(78, 150)).toBeLessThan(46);
  });
});
