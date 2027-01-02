import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { markPhase, maxRollRate } from '../src/assets/polar-handoff';
import { BATCHES_MOST, GEAR_WAIT, GEAR_WAIT_AFTER, GEAR_WAIT_MOST, GEAR_WAIT_SATS, type Opens, QUIET_MS, SATS_WAIT, SATS_WAIT_FIRST, SATS_WAIT_LATER, firstOpens, flightDeal, mayEncore, orbitCalm, satsWait } from '../src/core/orbit';
import { WORLDS, pageDraw, planetFor } from '../src/core/tune';
import { GEAR_VIEW, HOME_ROOM, HOME_WAIT, type Orbit, createOrbit, flipRoom, homeRoom, orbitJoin, orbitLeaves, orbitMove, orbitPoint, orbitSeen, orbitSettled, orbitShade, orbitStart, orbitTall, orbitTug, orbitTurnAgain, orbitTurning, orbitView } from '../src/core/orbit';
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

  it('hurries home gently: the hurry comes on with no step, and in view the ship is never seen faster than it may go', () => {
    const r = 78; let quickest = 0;
    for (let from = 12; from < 60; from += 2.7) {
      const o = joined(r); o.vw = 1440;
      let s = orbitMove(o, H, X, Y, r, TOP, rnd), last = s;
      for (let t = 0; t < from; t += H) { last = s; s = orbitMove(o, H, X, Y, r, TOP, rnd); }
      const seen = !hidden(o.z, s, r);
      let was = Math.hypot(s.x - last.x, s.y - last.y) / H;
      // called home from a place with no room to leave from: it has to go round for one
      o.hurry = true; o.hx = X - 41; o.hy = 842;
      for (let t = 0; t < 12 && !orbitLeaves(o, s.x, r, 1440); t += H) {
        last = s; s = orbitMove(o, H, X, Y, r, TOP, rnd);
        const v = Math.hypot(s.x - last.x, s.y - last.y) / H;
        // (it used to be 2.6 times quicker from one step to the next: 71 px/s more in 1/240 s, and up to 278 px/s in view)
        if (t < 0.1 && seen) expect(Math.abs(v - was), `step at the call, from ${from.toFixed(1)} s`).toBeLessThan(3);
        if (!hidden(o.z, s, r) && !hidden(o.z, last, r)) expect(v, `seen at ${t.toFixed(2)} s, from ${from.toFixed(1)} s`).toBeLessThan(TOP * 1.02);
        quickest = Math.max(quickest, v); was = v;
      }
      expect(o.hf).toBeGreaterThanOrEqual(1); expect(o.hf).toBeLessThanOrEqual(2.6);
    }
    // out of sight it still makes up the time
    expect(quickest).toBeGreaterThan(1.5 * TOP);
  });

  it('lets the hurry go as gently when the call is taken back', () => {
    const o = joined();
    for (let t = 0; t < 14; t += H) orbitMove(o, H, X, Y, R, TOP, rnd);
    o.hurry = true;
    for (let t = 0; t < 1; t += H) orbitMove(o, H, X, Y, R, TOP, rnd);
    expect(o.hf).toBeGreaterThan(2.4);
    o.hurry = false; orbitMove(o, H, X, Y, R, TOP, rnd);
    expect(o.hf).toBeGreaterThan(2.3);
    for (let t = 0; t < 3; t += H) orbitMove(o, H, X, Y, R, TOP, rnd);
    expect(o.hf).toBe(1);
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

  /** A flight round a still planet: what the roll got to, how fast it ever went, when (s) the turn was announced, begun and over, and the ship's way summed up. */
  function flown(o: Orbit, secs: number, each?: (t: number, s: { x: number; y: number }) => void, y = Y) {
    const got = { most: 0, rate: 0, led: -1, begun: -1, over: -1, polar: -1, way: 0 };
    for (let t = 0; t < secs; t += H) {
      const was = o.bank, turn = o.turn, s = orbitMove(o, H, X, y, R, TOP, () => 0.5);
      got.most = Math.max(got.most, o.bank); got.rate = Math.max(got.rate, Math.abs(o.bank - was) / H); got.way += s.x + 1.7 * s.y + o.th;
      if (o.turn !== turn) { if (o.turn === 1) got.led = t; else if (o.turn === 2) got.begun = t; else if (o.turn === 3) got.over = t; }
      if (got.polar < 0 && o.want.ax >= 60) got.polar = o.pass;
      each?.(t, s);
    }
    return got;
  }

  it('announces its turn up over the poles: it rolls its steel side out as the burn comes, never fast, and is level again as the new orbit is made', () => {
    const o = joined(), seen: boolean[] = [];
    let atBurn = -1, late = -1;
    const got = flown(o, 34, (t) => {
      if (o.turn === 2 && atBurn < 0) atBurn = o.bank;
      if (orbitTurning(o)) seen.push(orbitSeen(o, R, GEAR_VIEW, 1440, 800, true));
      if (o.turn === 3 && late < 0 && t > 31) late = o.bank;
    });
    // a second ahead of the fourth pass's burn, which comes where burns always have
    expect(markPhase).toBe(-0.95); expect(got.polar).toBe(4);
    expect(got.begun - got.led).toBeGreaterThan(0.9); expect(got.begun - got.led).toBeLessThan(1.1);
    // some of the roll is on by the burn, the most of it (68 deg) 1.9 s after, and it is over 4.6 s after
    expect(atBurn).toBeGreaterThan(12); expect(atBurn).toBeLessThan(26); expect(got.most).toBeGreaterThan(67); expect(got.most).toBeLessThanOrEqual(68.01);
    expect(got.over - got.begun).toBeGreaterThan(4.5); expect(got.over - got.begun).toBeLessThan(4.7); expect(late).toBe(0); expect(o.bank).toBe(0);
    // no fast twirl
    expect(got.rate).toBeLessThanOrEqual(maxRollRate + 0.01);
    // nothing else starts while it turns
    expect(seen.length).toBeGreaterThan(1000); expect(seen.some(Boolean)).toBe(false);
    // and it flies the very way it did unannounced
    const plain = joined(); plain.turnK = 0;
    const p = flown(plain, 34);
    expect(p.most).toBe(0); expect(p.led).toBe(-1); expect(p.polar).toBe(4); expect(p.way).toBe(got.way);
  });

  it('puts the turn off while something else is going on, though not past the sixth pass, and lets go of it when called home', () => {
    // a hatch open as the fourth pass comes: announced a lap later
    const busy = joined();
    const a = flown(busy, 44, (t) => { busy.free = t > 30; });
    expect(a.polar).toBe(5); expect(a.most).toBeGreaterThan(67);
    // never free: it goes up over the poles all the same at the sixth, with no roll
    const never = joined();
    const b = flown(never, 60, () => { never.free = false; });
    expect(b.polar).toBe(6); expect(b.most).toBe(0); expect(b.led).toBe(-1);
    // called home a second into it: the roll goes back at its own slow rate, and the orbit is swung up as it would have been
    const home = joined();
    let let_go = -1, level = -1;
    const c = flown(home, 31, (t) => {
      if (home.turn === 2 && home.turnT > 1) home.hurry = true;
      if (home.turn === 3 && let_go < 0) let_go = t;
      if (let_go >= 0 && level < 0 && home.bank === 0) level = t;
    });
    expect(c.polar).toBe(4); expect(c.most).toBeGreaterThan(40); expect(c.most).toBeLessThan(60); expect(c.rate).toBeLessThanOrEqual(maxRollRate + 0.01);
    expect(level - let_go).toBeGreaterThan(1); expect(level - let_go).toBeLessThan(1.6); expect(home.want.ax).toBeGreaterThanOrEqual(80);
  });

  it('is not announced where the turn would leave the window: a planet near the top of it', () => {
    const o = joined();
    const p0 = orbitJoin(R); orbitStart(o, { x: X + p0.x, y: 80 + p0.y, vx: p0.vx, vy: p0.vy }, R);
    o.vw = 1440; o.vh = 800;
    const got = flown(o, 60, undefined, 80);
    expect(got.most).toBe(0); expect(got.polar).toBe(6);
    // lower down, in the same window, it is
    const low = joined(); low.vw = 1440; low.vh = 800;
    expect(flown(low, 34).most).toBeGreaterThan(67);
  });

  it('can make that first pass close in, in front of the ring, and is out on the orbit it picked a lap later; and can be sent round to turn again', () => {
    const far = joined(), near = joined(); near.close = 1;
    let leastFar = 9, leastNear = 9;
    flown(far, 31, () => { if (far.turn === 2) leastFar = Math.min(leastFar, far.far); });
    flown(near, 31, () => { if (near.turn === 2) leastNear = Math.min(leastNear, near.far); });
    expect(leastFar).toBeGreaterThan(2.45); expect(leastNear).toBeGreaterThan(1.6); expect(leastNear).toBeLessThan(1.8);
    // (dev checks) sent back to the halfway orbit at once, it is not announced while it still swings there, but a lap later; and the roll only ever grows up to its most
    expect(orbitTurnAgain(near)).toBe(true); expect(near.want.ax).toBe(54);
    let was = 0, fell = 0, swinging = 9;
    const again = flown(near, 34, () => {
      if (near.turn === 1 && was === 0) swinging = Math.abs(near.ax - 54);
      if (orbitTurning(near) && near.turnT < 1.9) fell = Math.max(fell, was - near.bank);
      was = near.bank;
    });
    expect(again.led).toBeGreaterThan(8); expect(swinging).toBeLessThan(2); expect(again.most).toBeGreaterThan(67); expect(fell).toBe(0); expect(near.want.ax).toBeGreaterThanOrEqual(80);
    expect(Math.abs(near.far - near.want.far)).toBeLessThan(0.05);
  });

  it('keeps its roll where the lead got it to when the burn comes late: the orbit was sent on while it still swung', () => {
    const o = joined();
    flown(o, 24);
    // (it lies all but halfway, and is announced; then its orbit is pulled about under it, so the mark comes later than the lead counted on)
    let was = 0, fell = 0, late = 0;
    const got = flown(o, 8, () => {
      if (o.turn === 1) { o.ax -= 12 * H; if (o.turnT === 0) late += H; }
      if (orbitTurning(o) && o.turnT < 1.9) fell = Math.max(fell, was - o.bank);
      was = o.bank;
    });
    expect(got.begun).toBeGreaterThan(0); expect(late).toBeGreaterThan(0.05); expect(fell).toBe(0); expect(got.most).toBeGreaterThan(67);
  });

  it('keeps less under a low flight home for the flip than under a high one, but never less than the flip takes', () => {
    expect(flipRoom(400)).toBe(90); expect(flipRoom(180)).toBe(90); expect(flipRoom(160)).toBe(80); expect(flipRoom(119)).toBe(72); expect(flipRoom(0)).toBe(72);
  });
});

describe('long stays and return visits', () => {
  it('lets one more batch out only into an empty orbit, only after the quiet stretch, and never more than the flight may have', () => {
    const T = 400000;
    // as shipped a flight has its one batch, whatever the orbit and however long the stay
    for (const had of [0, 1, 2, 3]) expect(mayEncore(1, had, 0, 0, T)).toBe(false);
    // at 2: a second, once the orbit is empty and a minute and a half has gone by since anything went on there
    expect(mayEncore(2, 1, 0, T - QUIET_MS, T)).toBe(true);
    // never with anything out: one satellite, one piece or one rock still round the planet is enough to keep it in
    for (const out of [1, 2, 4, 40]) for (const since of [0, QUIET_MS, 10 * QUIET_MS]) expect(mayEncore(3, 1, out, T - since, T)).toBe(false);
    // never inside the quiet stretch, to the millisecond
    for (const since of [0, 1, 30000, QUIET_MS - 1]) expect(mayEncore(3, 1, 0, T - since, T)).toBe(false);
    expect(mayEncore(3, 1, 0, T - QUIET_MS, T)).toBe(true);
    // never before the flight's first batch (that one has its own wait), and nothing has gone on yet to count from
    expect(mayEncore(3, 0, 0, T - QUIET_MS, T)).toBe(false); expect(mayEncore(3, 1, 0, -1, T)).toBe(false);
    // never past what the flight may have, and never past three whatever is asked for
    expect(mayEncore(2, 2, 0, 0, T)).toBe(false); expect(mayEncore(3, 2, 0, 0, T)).toBe(true); expect(mayEncore(3, 3, 0, 0, T)).toBe(false);
    expect(BATCHES_MOST).toBe(3); expect(mayEncore(9, 3, 0, 0, T)).toBe(false); expect(mayEncore(9, 2, 0, 0, T)).toBe(true);
    // a stay of 450 s: with the first batch's hatch at 50 s and its wreckage gone at 176 s, the second cannot come before 266 s
    let at = -1;
    for (let t = 50000; t <= 450000 && at < 0; t += 1000) if (mayEncore(2, 1, t < 176000 ? 5 : 0, Math.min(t, 176000), t)) at = t;
    expect(at).toBe(266000);
  });

  it('keeps the next batch in until the hull is at its home angle: no roll, no salute, no look at the planet (the flight closes over the whole rocket, so this reads the source)', () => {
    const read = (f: string) => readFileSync(join(process.cwd(), 'src', f), 'utf8');
    const flight = read('flight/flight.ts'), sats = read('flight/sats.ts');
    // one reader of the hull's home angle, with all three of a quiet lap's moves in it, and handed out by the flight
    const level = /const level = \(\) => ([^;]+);/.exec(flight)?.[1] ?? '';
    for (const move of ['art.lap.a === 0', 'art.wag === 0', 'quiet.nod.a === 0']) expect(level, move).toContain(move);
    expect(/return \{[^}]*\blevel\b[^}]*\};\s*\}\s*export type Flight/.test(flight)).toBe(true);
    // the next batch asks it, on the line that says whether one may come
    const encore = /const encore = ([^;]+);/.exec(sats)?.[1] ?? '';
    expect(encore).toContain('mayEncore('); expect(encore).toContain('r.flight.level()');
    // and so do the call home and the turn's announcement: a move added to the reader holds all three
    expect(flight).toContain('if (level()) { quiet.askT = -1; return true; }');
    expect(/ship\.orbit\.free = [^;]*&& level\(\);/.test(flight)).toBe(true);
  });

  it('opens a page load\'s first flight with the satellites as shipped, or by the day or the page: the same day or page, the same answer', () => {
    // 0: the satellites, whatever the day and the page
    for (let day = 20000; day < 20060; day++) for (let page = 0; page < 3; page++) expect(firstOpens(0, day, page)).toBe('sats');
    // 1: by the day alone, the same all day on every page, and the other the day after
    for (let day = 20000; day < 20060; day++) {
      const a = firstOpens(1, day, 0);
      for (let page = 0; page < 3; page++) expect(firstOpens(1, day, page)).toBe(a);
      expect(firstOpens(1, day + 1, 0)).not.toBe(a);
    }
    // 2: by the page alone, the same on every day; the front page (0) keeps the satellites, and the other pages are of both kinds
    for (let page = 0; page < 3; page++) for (let day = 20000; day < 20060; day++) expect(firstOpens(2, day, page)).toBe(firstOpens(2, 20000, page));
    expect([0, 1, 2].map((page) => firstOpens(2, 7, page))).toEqual(['sats', 'turn', 'sats']);
    // the flights after the first take turns from whatever it was, and a check's choice still wins
    for (const first of ['sats', 'turn'] as Opens[]) {
      let last: Opens | null = null;
      const kinds: Opens[] = [];
      for (let flight = 0; flight < 5; flight++) { last = flightDeal(last, null, first, 1, 0.5).opens; kinds.push(last); }
      expect(kinds).toEqual(first === 'sats' ? ['sats', 'turn', 'sats', 'turn', 'sats'] : ['turn', 'sats', 'turn', 'sats', 'turn']);
    }
    expect(flightDeal(null, 'turn', 'sats', 1, 0).opens).toBe('turn'); expect(flightDeal('sats', 'sats', 'sats', 1, 0).opens).toBe('sats');
  });

  it('deals each flight its wait for the first gear: 2.4 s with no jitter, never under that, never over 12 s, and short enough before satellites', () => {
    for (const last of [null, 'sats', 'turn'] as (Opens | null)[]) {
      // no jitter: the wait it always had, whatever is drawn
      for (const u of [0, 0.3, 1]) expect(flightDeal(last, null, 'sats', 0, u).gear).toBe(GEAR_WAIT);
      const most = flightDeal(last, null, 'sats', 1, 0).opens === 'sats' ? GEAR_WAIT_SATS : GEAR_WAIT_MOST;
      let lo = Infinity, hi = 0;
      for (let i = 0; i <= 200; i++) {
        const w = flightDeal(last, null, 'sats', 1, i / 200).gear;
        expect(w).toBeGreaterThanOrEqual(GEAR_WAIT); expect(w).toBeLessThanOrEqual(most);
        lo = Math.min(lo, w); hi = Math.max(hi, w);
      }
      // (the whole range is used, and half the jitter reaches half as far)
      expect(lo).toBe(GEAR_WAIT); expect(hi).toBe(most);
      expect(flightDeal(last, null, 'sats', 0.5, 1).gear).toBeCloseTo((GEAR_WAIT + most) / 2, 9);
      // a jitter or a draw outside 0 to 1 is held to it
      expect(flightDeal(last, null, 'sats', 7, 3).gear).toBe(most); expect(flightDeal(last, null, 'sats', -2, -1).gear).toBe(GEAR_WAIT);
    }
    expect(GEAR_WAIT).toBe(2.4); expect(GEAR_WAIT_MOST).toBe(12);
    // before satellites the gear's longest turn (some 27 s from its hatch opening to it shut again) is over before they come due
    expect(GEAR_WAIT_SATS + 27).toBeLessThan(SATS_WAIT / 1000 - 2);
    expect(flightDeal(null, null, 'sats', 1, 1).gear).toBe(GEAR_WAIT_SATS); expect(flightDeal('sats', null, 'sats', 1, 1).gear).toBe(GEAR_WAIT_MOST);
  });
});

describe('satellites before the gear on a flight that opens with them (--rocket-sats-first)', () => {
  it('has them 20 s into the slow orbit and the gear after them at 45 s, whatever the jitter draws', () => {
    for (const flight of [1, 2, 5]) expect(satsWait('sats', flight, true)).toBe(SATS_WAIT_FIRST);
    for (const u of [0, 0.5, 1]) expect(flightDeal(null, null, 'sats', 1, u, true)).toEqual({ opens: 'sats', gear: GEAR_WAIT_AFTER });
    expect(SATS_WAIT_FIRST).toBe(20000); expect(GEAR_WAIT_AFTER).toBe(45);
    expect(GEAR_WAIT_AFTER).toBeGreaterThan(SATS_WAIT_FIRST / 1000 + 20);
  });

  it('leaves a flight that opens with the turn, and every flight with it off, as they were', () => {
    expect(satsWait('turn', 1, true)).toBe(SATS_WAIT); expect(satsWait('turn', 2, true)).toBe(SATS_WAIT_LATER);
    for (const flight of [1, 2]) for (const opens of ['sats', 'turn'] as Opens[]) expect(satsWait(opens, flight, false)).toBe(satsWait(opens, flight));
    for (const u of [0, 0.5, 1]) {
      expect(flightDeal(null, 'turn', 'sats', 1, u, true)).toEqual(flightDeal(null, 'turn', 'sats', 1, u));
      expect(flightDeal(null, null, 'sats', 1, u, false)).toEqual(flightDeal(null, null, 'sats', 1, u));
    }
  });
});

describe('a change of orbit put off while the ship is wanted for something else (--rocket-burn-waits)', () => {
  /** `secs` from the join with `put` and `waits` as they are: the pass of each change of orbit and whether it is one of the small ones, and the ship's way. */
  const flown = (put: boolean, waits: number, secs = 240) => {
    let i = 0;
    const draw = () => [0.1, 0.9, 0.2, 0.3, 0.8, 0.5][i++ % 6];
    const o = joined(), changes: { pass: number; small: boolean }[] = [], way: number[] = [];
    o.put = put; o.waits = waits;
    for (let t = 0, want = o.want; t < secs; t += H) {
      const turn = o.turn, s = orbitMove(o, H, X, Y, R, TOP, draw);
      if (o.want !== want) { changes.push({ pass: o.pass, small: turn === 3 }); want = o.want; }
      way.push(s.x, s.y);
    }
    return { changes, way };
  };

  it('waits the passes it may and no more, then comes; the brakes and the turn up over the poles never wait', () => {
    const plain = flown(false, 2).changes;
    for (const waits of [1, 2]) {
      const put = flown(true, waits).changes, first = put.findIndex((c) => c.small);
      expect(first).toBeGreaterThan(1);
      expect(put.slice(0, first)).toEqual(plain.slice(0, first));
      expect(put.length).toBeGreaterThan(first + 2);
      for (let k = first; k < put.length; k++) expect(put[k].pass - put[k - 1].pass, `change ${k}`).toBe(plain[k].pass - plain[k - 1].pass + waits);
    }
  });

  it('is as it was with nothing to wait for, and at 0 passes whatever the ship is wanted for', () => {
    const was = flown(false, 0).way;
    expect(flown(false, 2).way).toEqual(was);
    expect(flown(true, 0).way).toEqual(was);
    expect(flown(true, 2).way).not.toEqual(was);
  });

  it('counts a change that will be put off as none for a move about to begin, until the passes have run out', () => {
    const o = joined();
    Object.assign(o, { turn: 3, ax: 91, pass: 10, next: 11, put: true, waits: 2, waited: 0 });
    o.want.ax = 91;
    expect(orbitCalm(o, 10, 12, 15)).toBe(true);
    o.waited = 2;
    expect(orbitCalm(o, 10, 12, 15)).toBe(false);
  });
});

describe('what a page\'s first flight opens with, apart from its world (--rocket-opens 3)', () => {
  const pages = Array.from({ length: 8000 }, (_, i) => `/${['work', 'blog', 'notes', 'a'][i % 4]}/page-${(i * 7919) % 100003}`);
  const opening = (by: number, p: string) => firstOpens(by, 7, planetFor(p, 3), pageDraw(p));

  it('pairs every world with either opening about as often, and keeps the front page with its satellites', () => {
    const pairs = new Map<string, number>();
    for (const p of pages) { const k = `${planetFor(p)} ${opening(3, p)}`; pairs.set(k, (pairs.get(k) ?? 0) + 1); }
    const each = pages.length / (2 * (WORLDS.length - 1));
    expect(pairs.size).toBe(2 * (WORLDS.length - 1));
    for (const [pair, n] of pairs) { expect(n, pair).toBeGreaterThan(0.8 * each); expect(n, pair).toBeLessThan(1.2 * each); }
    expect(opening(3, '/')).toBe('sats');
    expect(pageDraw('/Work/?x=1')).toBe(pageDraw('/work'));
  });

  it('at 2 opens every page as it did: by the bit its world is drawn from', () => {
    for (const p of pages.slice(0, 500)) expect(opening(2, p)).toBe(firstOpens(2, 7, planetFor(p, 3)));
  });
});
