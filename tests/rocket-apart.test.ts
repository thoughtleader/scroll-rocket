import { describe, expect, it } from 'vitest';
import { type Opens, type Orbit, QUIET_MS, createOrbit, orbitJoin, orbitMove, orbitOpens, orbitQuiet, orbitStart, orbitTurning, satsWait, turnWaits } from '../src/core/orbit';

const X = 1449, Y = 300, R = 46, H = 1 / 240, TOP = 210;
/** Joined at the planet, exactly on the orbit. */
function joined() {
  const o = createOrbit(), p = orbitJoin(R);
  orbitStart(o, { x: X + p.x, y: Y + p.y, vx: p.vx, vy: p.vy }, R);
  return o;
}
/**
 * A flight round a still planet as the flight runs it: satellites last on their way out at `satsT` (ms on the flight's clock, which starts with the orbit
 * here; -1: none), the turn held off by the rule. Gives when (s) the turn was announced and over, the pass the orbit went up over the poles at, and when the
 * satellites would first be let out again after it. `sats`: satellites of the flight's own, on their way out from `from` to `to` (ms), with what the flight
 * opens with and whether they can come at all: the turn then also waits as `turnWaits` has it.
 */
function flown(o: Orbit, secs: number, satsT: number, sats?: { opens: Opens; can: boolean; from: number; to: number }) {
  const got = { led: -1, over: -1, polar: -1, rolled: 0, turnT: -1, satsFrom: -1 };
  for (let t = 0; t < secs; t += H) {
    const ms = t * 1000, turn = o.turn;
    const out = sats?.can && ms >= sats.from;
    if (sats && out) satsT = Math.min(ms, sats.to);
    o.hold = (!!sats && turnWaits(sats.opens, !!out, sats.can)) || !orbitQuiet(satsT, ms); o.free = !o.hold;
    orbitMove(o, H, X, Y, R, TOP, () => 0.5);
    if (orbitTurning(o)) got.turnT = ms;
    if (o.turn !== turn) { if (o.turn === 1) got.led = t; else if (o.turn === 3) got.over = t; }
    got.rolled = Math.max(got.rolled, o.bank);
    if (got.polar < 0 && o.want.ax >= 60) got.polar = o.pass;
    if (got.satsFrom < 0 && got.over >= 0 && orbitQuiet(got.turnT, ms)) got.satsFrom = t;
  }
  return got;
}

describe('the turn up over the poles and the satellites keep well apart', () => {
  it('lets the other start only after a long quiet stretch, or when the first has not been at all on this flight', () => {
    expect(QUIET_MS).toBe(90000);
    expect(orbitQuiet(-1, 0)).toBe(true); expect(orbitQuiet(-1, 5e6)).toBe(true);
    expect(orbitQuiet(40000, 40000)).toBe(false); expect(orbitQuiet(40000, 129999)).toBe(false); expect(orbitQuiet(40000, 130000)).toBe(true);
  });

  it('keeps the satellites in for 90 s after an ordinary flight’s turn: it is over about 30 s into the orbit, and they may come from 120 s', () => {
    const got = flown(joined(), 130, -1);
    expect(got.polar).toBe(4); expect(got.rolled).toBeGreaterThan(67);
    expect(got.led).toBeGreaterThan(20); expect(got.over).toBeGreaterThan(got.led + 5); expect(got.over).toBeLessThan(32);
    // (the release that used to follow the turn by a few seconds: 40 s of settled orbit were long up)
    expect(got.satsFrom - got.over).toBeGreaterThan(89.9); expect(got.satsFrom - got.over).toBeLessThan(90.1);
  });

  it('holds the turn, and the change of orbit with it, for 90 s after satellites: it is then announced as ever, a lap or more later', () => {
    // satellites on their way out 20 s into the orbit, before the fourth pass where the turn would have been
    const held = flown(joined(), 150, 20000);
    expect(held.led * 1000).toBeGreaterThanOrEqual(20000 + QUIET_MS); expect(held.led).toBeLessThan(20 + 90 + 16);
    expect(held.polar).toBeGreaterThanOrEqual(10); expect(held.rolled).toBeGreaterThan(67);
    // while it waits the orbit stays as it lay: no unannounced change comes in the quiet stretch (as it would at the sixth pass for any other hold-up)
    const waiting = flown(joined(), 105, 20000);
    expect(waiting.led).toBe(-1); expect(waiting.over).toBe(-1); expect(waiting.polar).toBe(-1); expect(waiting.rolled).toBe(0);
  });

  it('has the two take turns to come first: the satellites on the first flight, the turn on the next, and on from whatever a check forced', () => {
    let last: Opens | null = null;
    const kinds: Opens[] = [];
    for (let flight = 0; flight < 6; flight++) { last = orbitOpens(last); kinds.push(last); }
    expect(kinds).toEqual(['sats', 'turn', 'sats', 'turn', 'sats', 'turn']);
    // (a check's own choice for one flight, and the flights after it carry on from there)
    expect(orbitOpens('sats', 'sats')).toBe('sats'); expect(orbitOpens(null, 'turn')).toBe('turn'); expect(orbitOpens(orbitOpens('sats', 'sats'))).toBe('turn');
    // the turn waits only on a flight that opens with the satellites, only while they can come, and only until they are asked for
    expect(turnWaits('sats', false, true)).toBe(true);
    expect(turnWaits('turn', false, true)).toBe(false); expect(turnWaits('sats', true, true)).toBe(false); expect(turnWaits('sats', false, false)).toBe(false); expect(turnWaits(null, false, true)).toBe(false);
  });

  it('has the satellites due after the short wait on every flight that opens with them, and after the long one on a flight that opens with the turn', () => {
    // six flights of a visit as they come: the first, third and fifth open with the satellites, like the first
    let last: Opens | null = null;
    const waits: number[] = [];
    for (let flight = 1; flight <= 6; flight++) { last = orbitOpens(last); waits.push(satsWait(last, flight)); }
    expect(waits).toEqual([40000, 90000, 40000, 90000, 40000, 90000]);
    // short enough to come before a flight nobody keeps up heads home (about 69 s into its orbit, some 10 of them spent settling); the long one is not
    expect(satsWait('sats', 3)).toBeLessThan(55000); expect(satsWait('turn', 2)).toBeGreaterThanOrEqual(QUIET_MS);
    // (a check that has the first flight open with the turn, or a later one with the satellites: the first keeps its short wait, as it always had)
    expect(satsWait('turn', 1)).toBe(40000); expect(satsWait('sats', 2)).toBe(40000); expect(satsWait('turn', 3)).toBe(90000);
  });

  it('holds the turn on a flight that opens with the satellites until 90 s after them, and leaves it where it was on one that opens with the turn', () => {
    // satellites due where an ordinary first flight has them (about 46 s into the orbit) and out for 12 s
    const first = flown(joined(), 170, -1, { opens: 'sats', can: true, from: 46000, to: 58000 });
    expect(first.led * 1000).toBeGreaterThanOrEqual(58000 + QUIET_MS); expect(first.led).toBeLessThan(58 + 90 + 16);
    expect(first.polar).toBeGreaterThanOrEqual(12); expect(first.rolled).toBeGreaterThan(67);
    // (nothing of the turn before or under them: the orbit lies as it lay, with no change slipped in unannounced)
    const before = flown(joined(), 140, -1, { opens: 'sats', can: true, from: 46000, to: 58000 });
    expect(before.led).toBe(-1); expect(before.polar).toBe(-1); expect(before.rolled).toBe(0);
    // the next flight opens with the turn: it comes when it always did, and the satellites wait for it
    const plain = flown(joined(), 60, -1), next = flown(joined(), 60, -1, { opens: 'turn', can: true, from: 46000, to: 58000 });
    expect(next.led).toBe(plain.led); expect(next.over).toBe(plain.over); expect(next.polar).toBe(plain.polar);
  });

  it('does not hold the turn for satellites that cannot come: it is announced and made at the very moments of a flight without the rule', () => {
    const plain = flown(joined(), 60, -1), none = flown(joined(), 60, -1, { opens: 'sats', can: false, from: 46000, to: 58000 });
    expect(plain.led).toBeGreaterThan(20);
    expect(none.led).toBe(plain.led); expect(none.over).toBe(plain.over); expect(none.polar).toBe(plain.polar); expect(none.rolled).toBe(plain.rolled);
  });
});
