import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ASKS, type AskState, cueWhy } from '../example/TunePanel';
import { LAP_EASE, LAP_LEAD, LAP_LEAST, LAP_SLACK, LOOK_EASE, LOOK_RATE, lapBegins } from '../src/core/arc';
import { eventFlight, gearTurn, hatchHolds, heldHome, homeOwed, lookFits, mayGear, mayLap, mayRocks, maySalute, maySats, mayTurn, rocksHeld, rocksWait, rocksWord, rollFits, satsCalm, shipWhole } from '../src/core/asks';
import { createOrbit, orbitJoin, orbitMove, orbitSettled, orbitStart, orbitTurnAgain } from '../src/core/orbit';
import { initialPad } from '../src/core/pad';
import { DEFAULTS } from '../src/core/tune';
import { ROCKET_CUES, momentOf } from '../src/flight/rig';
import { groundedHolds, groundedHome, notGrounded, orGrounded } from '../src/grounded';

const src = (f: string) => readFileSync(join(__dirname, '..', 'src', f), 'utf8');
/** A flight in its orbit with nothing asked for and nothing out: the cue is taken. */
const ORBIT = { flying: true, whole: true, homeward: false, asked: false, coming: 0, live: 0 };

describe("cue('satellites'): never more than one batch out at once", () => {
  it('is taken on a flight that is up with none out, and refused while a batch is asked for, coming out, or still round the planet', () => {
    expect(maySats(ORBIT)).toBe(true);
    expect(maySats({ ...ORBIT, asked: true })).toBe(false);
    expect(maySats({ ...ORBIT, coming: 2 })).toBe(false);
    for (const live of [1, 3, 4]) expect(maySats({ ...ORBIT, live }), `${live} out`).toBe(false);
  });

  it('is refused where nothing would come of it: on the pad or on the way down, called home, lost', () => {
    expect(maySats({ ...ORBIT, flying: false })).toBe(false);
    expect(maySats({ ...ORBIT, homeward: true })).toBe(false);
    expect(maySats({ ...ORBIT, whole: false })).toBe(false);
  });

  it('the flight asks the rule, counts what is out, and keeps the ask for this flight only', () => {
    const sats = src('flight/sats.ts');
    expect(sats).toMatch(/r\.cues\.satellites = \(\) => \{[^}]*\n\s+if \(!maySats\(\{ flying: ship\.phase === 'chase',[^}]*asked: cued \|\| forced, coming: left, live: liveSats\(\) \}\)\) return false;/);
    // (the ask is dropped when the flight is over, and a kept one is never taken beside satellites that are out)
    expect(sats).toMatch(/const quiet = \(\) => \{[^}]*cued = false;/);
    expect(sats).toMatch(/if \(cued && ship\.phase !== 'chase'\) cued = false;/);
    expect(sats).toMatch(/if \(cued && left === 0 && there && flying && orbitQuiet\([^)]*\) && !sw\.sats\.some\(\(b\) => b\.live\)\)/);
  });
});

describe("cue('rocks'): true only where the frame will throw them", () => {
  it('is taken in orbit with satellites out, and refused on the way home, called home, lost, or with none out', () => {
    const ok = { inOrbit: true, whole: true, homeward: false, asked: false, live: 3 };
    expect(mayRocks(ok)).toBe(true);
    expect(mayRocks({ ...ok, inOrbit: false })).toBe(false); // (phase `land`, 35 ms after heading-home: it answered true and no rocks came)
    expect(mayRocks({ ...ok, homeward: true })).toBe(false);
    expect(mayRocks({ ...ok, whole: false })).toBe(false);
    expect(mayRocks({ ...ok, live: 0 })).toBe(false);
    expect(src('flight/sats.ts')).toMatch(/r\.cues\.rocks = \(\) => \{\n\s+if \(off \|\| !mayRocks\(\{ inOrbit: ship\.phase === 'chase' && ship\.orbit\.on,/);
  });

  it('is refused where no rock can come: with rocks asked for that have not come yet, and with a rock already on its way to every satellite out', () => {
    const ok = { inOrbit: true, whole: true, homeward: false, asked: false, live: 3 };
    expect(mayRocks({ ...ok, asked: true })).toBe(false);
    const sats = src('flight/sats.ts');
    // (the rule is given the satellites a rock can still be thrown at, by the test the throw itself makes)
    expect(sats).toMatch(/asked: rocksCued && rocksAt >= 0, live: preySats\(\) \}\)\) return false;/);
    expect(sats).toMatch(/const preySats = \(\) => \{[^\n]*sw\.sats\[i\]\.live && !sw\.rocks\.some\(\(k\) => k\.live && k\.prey === i\)/);
  });

  it('leaves word and throws nothing: the rocks come due a beat on, at a time above 0, so every wait of the flight\'s own rocks holds them', () => {
    const BEAT = 1500;
    // (the word is a time on the flight's clock, above 0 even on a clock that has not run)
    expect(rocksWord(52220, BEAT)).toBe(53720);
    expect(rocksWord(0, BEAT)).toBeGreaterThan(0);
    // A wait holds them a beat ahead of now, each frame it is asked: a relay under way, gear out, the hatch open.
    let at = rocksWord(52220, BEAT);
    for (let t = 52236; t < 60000; t += 16) at = rocksHeld(at, t, BEAT);
    expect(at).toBeGreaterThan(60000);
    // The main failure: rocks "at once" (0, what the cue used to set, and still a check's own) are held by nothing, and none (below 0) stay none.
    expect(rocksHeld(0, 52236, BEAT)).toBe(0);
    expect(rocksHeld(-1, 52236, BEAT)).toBe(-1);
    // (rocks that are due further off than the beat are left where they are: the flight's own, 9 s after the last satellite)
    expect(rocksHeld(61000, 52236, BEAT)).toBe(61000);
    const sats = src('flight/sats.ts');
    expect(sats).toMatch(/rocksAt = rocksDue = aimBy = rocksWord\(r\.time\.clock, RELAY_ROCKS\); rocksCued = true; thrown = 0; r\.start\(\); return true;/);
    expect(sats).toMatch(/const holdRocks = \(t: number\) => \{ const at = rocksHeld\(rocksAt, t, RELAY_ROCKS\); aimBy \+= at - rocksAt; rocksAt = at; \};/);
  });

  it('they wait for the hatch while satellites are still coming out of it and until it has shut, and for gear that is out, as the flight\'s own do', () => {
    expect(hatchHolds(3, false)).toBe(true);
    expect(hatchHolds(0, true)).toBe(true);
    expect(hatchHolds(0, false)).toBe(false);
    // (the gear's wait runs from when the rocks came due, which for a cue is its word)
    expect(rocksWait(true, 0, 30)).toBe(true);
    const sats = src('flight/sats.ts');
    expect(sats).toMatch(/if \(hatchHolds\(left, t < shutAt\)\) holdRocks\(t\);/);
    // Word left while they were coming out stands when the last is out: the flight's own rocks do not replace it, nor follow it.
    expect(sats).toMatch(/if \(!left\) \{ shutAt = t \+ SHUT_AFTER; thrown = 0; if \(!\(rocksCued && rocksAt >= 0\)\) \{ rocksCued = false; rocksAt = rocksDue = t \+ SPREAD; aimBy = rocksAt \+ AIM_WAIT; \} \}/);
    expect(sats).toMatch(/const quiet = \(\) => \{[^}]*rocksAt = -1; rocksCued = false;/);
  });
});

describe('a flight home that is owed: no cue is taken', () => {
  it('owed: a landing wanted, a home() held for a booster that is still up, or grounded with the ship out', () => {
    expect(homeOwed(false, false, false, true)).toBe(false);
    expect(homeOwed(true, false, false, true)).toBe(true);
    expect(homeOwed(false, true, false, true)).toBe(true);
    expect(homeOwed(false, false, true, true)).toBe(true);
    // (grounded with the ship at home owes no flight: the pad's own block answers there)
    expect(homeOwed(false, false, true, false)).toBe(false);
  });

  it('every cue rule reads the one reader on the rig as its `homeward`, and none reads the landing wanted alone', () => {
    const flight = src('flight/flight.ts'), sats = src('flight/sats.ts');
    expect(src('Rocket.tsx')).toMatch(/homeOwed: \(\) => homeOwed\(ship\.landWanted, homeHeld >= 0, groundedRef\.current, ship\.phase !== 'pad'\),/);
    expect(flight.match(/homeward: r\.homeOwed\(\)/g)?.length).toBe(1);
    expect(sats.match(/homeward: r\.homeOwed\(\)/g)?.length).toBe(3);
    expect(flight + sats).not.toMatch(/homeward: ship\.landWanted/);
    // With a flight home owed each rule answers false, the satellites and the rocks with the rest.
    const UP = { inOrbit: true, whole: true, homeward: homeOwed(false, false, true, true), shown: true };
    expect(maySats({ flying: true, whole: true, homeward: UP.homeward, asked: false, coming: 0, live: 0 })).toBe(false);
    expect(mayRocks({ inOrbit: true, whole: true, homeward: UP.homeward, asked: false, live: 3 })).toBe(false);
    expect([mayGear({ ...UP, out: false, asked: false }), mayLap({ ...UP, tuned: true, asked: false, moving: false, room: true }), mayTurn({ ...UP, tuned: true, asked: false, turning: false }), maySalute({ ...UP, tuned: true, asked: false, rocking: false })]).toEqual([false, false, false, false]);
  });
});

describe('the `satellites` event: told when they come out, not when they are asked for', () => {
  it('the line written when they are asked for is no public moment; the first one out of a batch tells it, once', () => {
    expect(momentOf('the ship opens its hatch for its satellites')).toBeNull();
    const sats = src('flight/sats.ts');
    expect(sats).toMatch(/const i = launch\(sw, train, from,[^\n]*\n(?:[^\n]*\n){1,4}?\s+if \(i >= 0 && !told\) \{ told = true; r\.tell\('satellites'\); \}/);
    expect(sats).toMatch(/first = true; told = false;/);
    expect(sats).toContain("r.logEv(t, 'the ship opens its hatch for its satellites');"); // (the log line itself stays, word for word)
  });

  it('a batch given up with none out is not the flight\'s satellites spent: they are due again after their wait', () => {
    expect(src('flight/sats.ts')).toMatch(/if \(t - askedAt > HATCH_WAIT && flying && !told\) \{ left = 0; done = false; missed = true; slowAt = t; \}/);
  });
});

describe('home() during the climb does not hurry the booster', () => {
  const ASKED = 1000;
  it('is held while the booster is up, and passed on once the pad is clear', () => {
    expect(heldHome(ASKED, true, true, false, 900, false)).toBe('wait');
    expect(heldHome(ASKED, true, true, false, 900, true)).toBe('go');
  });

  it('is dropped by a scroll or a manoeuvre since, by a landing wanted anyhow, and when the flight is over or the ship lost', () => {
    expect(heldHome(ASKED, true, true, false, 1001, true)).toBe('drop');
    expect(heldHome(ASKED, true, true, true, 900, false)).toBe('drop');
    expect(heldHome(ASKED, false, true, false, 900, true)).toBe('drop');
    expect(heldHome(ASKED, true, false, false, 900, true)).toBe('drop');
  });

  it('the ref wants the landing only with the pad clear for the ship (a landing wanted before that is what hurries the pad)', () => {
    const rocket = src('Rocket.tsx');
    expect(rocket).toMatch(/home: \(\) => \{\n\s+if \(ship\.phase !== 'chase' \|\| !whole\(\)\) return false;\n[^\n]*\n\s+if \(!ship\.landWanted\) \{ if \(mayLand\(seq\.s\)\) wantHome\(\); else homeHeld = now\(\); \}/);
    expect(rocket).toMatch(/const how = heldHome\(homeHeld, ship\.phase === 'chase', whole\(\), ship\.landWanted, Math\.max\(mind\.lastScroll, mind\.engageT\), mayLand\(seq\.s\)\);/);
  });

  it('a struck ship is not whole, though it is not lost yet: nothing calls it home, held, grounded or asked, and it comes apart as it would', () => {
    expect(shipWhole(-1, -1)).toBe(true);
    // (struck this frame: its last turn has begun, at 0 ms; and lost)
    expect(shipWhole(-1, 0)).toBe(false);
    expect(shipWhole(-1, 120)).toBe(false);
    expect(shipWhole(13645, -1)).toBe(false);
    // Grounded switched on between the strike and the ship coming apart: it is not sent home, and a held home() is dropped.
    expect(groundedHome(true, shipWhole(-1, 60), false, true)).toBe(false);
    expect(heldHome(ASKED, true, shipWhole(-1, 60), false, 900, true)).toBe('drop');
    const rocket = src('Rocket.tsx');
    expect(rocket).toMatch(/const whole = \(\) => shipWhole\(ship\.lostT, lastTurn\.ms\);/);
    expect(rocket).not.toMatch(/(heldHome|groundedHome)\([^\n]*ship\.lostT < 0/);
  });
});

describe("cue('satellites') against the paints the primer still owes a flight", () => {
  const CALM = { coming: 0, standing: false, struck: false, loose: 0 };

  it('satellites that are out and only going round do not hold the primer: the rule does not ask how many are out', () => {
    expect(satsCalm(CALM)).toBe(true);
    expect(Object.keys(CALM)).not.toContain('live');
  });

  it('a batch coming out, the ship standing for it, a struck or lost ship, and rocks or wreckage do', () => {
    expect(satsCalm({ ...CALM, coming: 1 })).toBe(false);
    expect(satsCalm({ ...CALM, standing: true })).toBe(false);
    expect(satsCalm({ ...CALM, struck: true })).toBe(false);
    for (const loose of [1, 2, 40]) expect(satsCalm({ ...CALM, loose }), `${loose} loose`).toBe(false);
  });

  it('the primer asks that rule, not whether any satellite is out (a batch cued at the orbit is out for the rest of the flight)', () => {
    const rocket = src('Rocket.tsx'), sats = src('flight/sats.ts');
    expect(rocket).toMatch(/steady: \(\) => ship\.phase === 'chase' && orbitSettled\(ship\.orbit\) && !orbitTurning\(ship\.orbit\) && !ship\.landWanted && !booster\.busy\(\) && !sats\.acting\(\) && !alien\.busy\(\),/);
    expect(sats).toMatch(/const acting = \(\) => \{ let loose = 0; for \(const b of sw\.pieces\) if \(b\.live\) loose\+\+; for \(const b of sw\.rocks\) if \(b\.live\) loose\+\+; return !satsCalm\(\{ coming: left, standing: ship\.poise !== 0 \|\| ship\.poiseK !== 0, struck: ship\.lostT >= 0 \|\| hitAt >= 0, loose \}\); \};/);
    // (the pad's rest still waits for all of them to be gone)
    expect(sats).toMatch(/busy: \(\) => left > 0 \|\| ship\.lostT >= 0 \|\| swarmBusy\(sw\), acting,/);
  });
});

describe("the ship's own acts, cued: gear, roll, look, turn, salute", () => {
  /** The ship whole in its orbit, not called home, with the act there to be had. */
  const UP = { inOrbit: true, whole: true, homeward: false, shown: true };
  const GEAR = { ...UP, out: false, asked: false }, LAP = { ...UP, tuned: true, asked: false, moving: false, room: true }, TURN = { ...UP, tuned: true, asked: false, turning: false }, SALUTE = { ...UP, tuned: true, asked: false, rocking: false };

  it('each is taken in orbit, and refused on the pad or the way down, called home, lost, or where there is nothing to show it', () => {
    expect([mayGear(GEAR), mayLap(LAP), mayTurn(TURN), maySalute(SALUTE)]).toEqual([true, true, true, true]);
    for (const no of [{ inOrbit: false }, { whole: false }, { homeward: true }, { shown: false }])
      expect([mayGear({ ...GEAR, ...no }), mayLap({ ...LAP, ...no }), mayTurn({ ...TURN, ...no }), maySalute({ ...SALUTE, ...no })], Object.keys(no)[0]).toEqual([false, false, false, false]);
  });

  it('gear: not while gear is out or one turn is asked for; the dish, the probe and the arm come in turn', () => {
    expect(mayGear({ ...GEAR, out: true })).toBe(false);
    expect(mayGear({ ...GEAR, asked: true })).toBe(false);
    expect([0, 1, 2, 3, 4].map(gearTurn)).toEqual([1, 2, 3, 1, 2]);
  });

  it('roll and look: not tuned off, not with one asked for, not with the hull already off its home angle', () => {
    for (const no of [{ tuned: false }, { asked: true }, { moving: true }, { room: false }]) expect(mayLap({ ...LAP, ...no }), Object.keys(no)[0]).toBe(false);
  });

  it('look: not where no pass of the orbit has had room for it as it is tuned, its angle and the wait at its end', () => {
    // what a look needs of a clear view: out and back at LOOK_RATE (LOOK_EASE s to come up to it), the wait, and home LAP_LEAD s before the view ends
    const needs = (deg: number, hold: number) => 2 * (deg / LOOK_RATE + LOOK_EASE) + hold + LAP_SLACK + LAP_LEAD;
    const shipped = needs(DEFAULTS.lapLook, DEFAULTS.lapLookHold);
    // as shipped it fits a pass a little longer than it needs and not one a little shorter; no pass read yet: nothing says it does not fit
    expect(lookFits(shipped + 0.05, DEFAULTS.lapLook, DEFAULTS.lapLookHold)).toBe(true);
    expect(lookFits(shipped - 0.05, DEFAULTS.lapLook, DEFAULTS.lapLookHold)).toBe(false);
    expect(lookFits(0, DEFAULTS.lapLook, DEFAULTS.lapLookHold)).toBe(true); expect(lookFits(-1, 24, 4)).toBe(true);
    // the wait counts: on a pass the shipped look fits, the same angle with a second more at its end does not
    expect(needs(DEFAULTS.lapLook, DEFAULTS.lapLookHold + 1)).toBeGreaterThan(shipped + 0.9);
    expect(lookFits(shipped + 0.5, DEFAULTS.lapLook, DEFAULTS.lapLookHold + 1)).toBe(false);
    expect(lookFits(shipped + 1.05, DEFAULTS.lapLook, DEFAULTS.lapLookHold + 1)).toBe(true);
    // the flight reads the passes where a lap's move looks for its room, leaves out the first of an orbit just settled or turned, and asks the tuned wait both
    // where the cue is taken and where the lap begins the look
    const flight = src('flight/flight.ts');
    expect(flight).toMatch(/if \(!settled \|\| orbitTurning\(ob\)\) quiet\.view = -1;\n\s+else if \(inView && quiet\.seen >= seen && quiet\.seen - dt < seen\) quiet\.view = quiet\.view < 0 \? 0 : Math\.max\(quiet\.view, orbitView\(ob, scrollTarget\.pos\.r, world\.dims\.cw, world\.dims\.vh, LAP_LOOK\)\);/);
    expect(flight).toMatch(/const room = card === 'roll' \? rollFits\(quiet\.view, world\.tune\.orbitRoll, world\.tune\.orbitReach, world\.tune\.orbitDwell\) : lookFits\(quiet\.view, world\.tune\.lapLook, world\.tune\.lapLookHold\);/);
    expect(flight).toMatch(/quiet\.view = -1;\n\s+\}\n\s+const settled = orbitSettled\(ob\);/);
  });

  it('roll: not where no pass of the orbit has had room for it as it is tuned: the way out, the wait at its reach and the way home', () => {
    // what a roll with a wait at its reach needs of a clear view: out and back at its rate (LAP_EASE s to come up to it), the wait, and home LAP_LEAD s
    // before the view ends
    const needs = (rate: number, reach: number, dwell: number) => 2 * (reach / rate + LAP_EASE) + dwell + LAP_SLACK + LAP_LEAD;
    const { orbitRoll: rate, orbitReach: reach, orbitDwell: dwell } = DEFAULTS, shipped = needs(rate, reach, dwell);
    expect([rate, reach, dwell]).toEqual([28, 35, 0.5]);
    expect(shipped).toBeCloseTo(7, 5);
    // as shipped it fits a pass a little longer than it needs and not one a little shorter; no pass read yet: nothing says it does not fit
    expect(rollFits(shipped + 0.05, rate, reach, dwell)).toBe(true);
    expect(rollFits(shipped - 0.05, rate, reach, dwell)).toBe(false);
    expect(rollFits(0, rate, reach, dwell)).toBe(true); expect(rollFits(-1, 5, 50, 4)).toBe(true);
    // the wait counts, and so do the reach and the rate: on a pass the shipped roll fits, one that waits longer, goes farther or turns slower does not
    expect(rollFits(shipped + 0.5, rate, reach, dwell + 1)).toBe(false);
    expect(rollFits(shipped + 1.05, rate, reach, dwell + 1)).toBe(true);
    expect(rollFits(shipped + 0.5, rate, 50, dwell)).toBe(false);
    expect(rollFits(shipped + 0.5, 20, reach, dwell)).toBe(false);
    // it is the rule a lap begins its roll on, so the cue says yes to what a lap with that view would take up and no to what it would not (with no wait
    // kept, LAP_LEAST deg of it are enough for a lap, and for the cue)
    for (const view of [3, 5, 6.4, 6.6, 6.9, 7.1, 9, 14]) for (const d of [0, 0.5, 2, 4]) expect(rollFits(view, rate, reach, d), `${view} s, wait ${d}`).toBe(lapBegins(view, rate, reach, d));
    expect([rollFits(6.4, rate, 50, 0), rollFits(6.6, rate, 50, 0)]).toEqual([false, true]);
    expect(LAP_LEAST).toBe(35);
    // a roll tuned off fits none, and the cue is refused for that before any pass is read (`tuned`)
    expect(rollFits(14, 0, reach, dwell)).toBe(false);
    expect(mayLap({ ...LAP, room: rollFits(shipped - 0.05, rate, reach, dwell) })).toBe(false);
    expect(mayLap({ ...LAP, room: rollFits(shipped + 0.05, rate, reach, dwell) })).toBe(true);
  });

  it('turn: not tuned off, not asked for twice, not while one is announced or under way', () => {
    for (const no of [{ tuned: false }, { asked: true }, { turning: true }]) expect(mayTurn({ ...TURN, ...no }), Object.keys(no)[0]).toBe(false);
  });

  it('salute: not tuned off, not asked for twice, not while it is being given', () => {
    for (const no of [{ tuned: false }, { asked: true }, { rocking: true }]) expect(maySalute({ ...SALUTE, ...no }), Object.keys(no)[0]).toBe(false);
  });

  it('a cue begins nothing itself: it leaves word, and the frame takes the act up on its own terms (so it is home before a hatch, a gear job or a call home)', () => {
    const flight = src('flight/flight.ts'), sats = src('flight/sats.ts');
    // the ground they share: in orbit, whole, not called home, and never under a replayed flight (`quiet.on`, `off`) or a rocket that is not let fly
    expect(flight).toMatch(/const up = \(\) => \(\{ inOrbit: ship\.phase === 'chase' && ship\.orbit\.on, whole: ship\.lostT < 0 && lastTurn\.ms < 0, homeward: r\.homeOwed\(\), shown: quiet\.on && !!ship\.r3d && !r\.blocked\(\) \}\);/);
    expect(sats).toMatch(/r\.cues\.gear = \(\) => \{\n\s+if \(!mayGear\(\{ inOrbit: ship\.phase === 'chase' && ship\.orbit\.on, whole: ship\.lostT < 0 && hitAt < 0, homeward: r\.homeOwed\(\), shown: !off && !!ship\.r3d && !!scrollTarget\.gl && !blocked\(\), out: bay\.busy, asked: gear\.force > 0 \}\)\) return false;\n\s+gear\.force = gearTurn\(gearCues\+\+\); geared = true; r\.start\(\); return true;/);
    expect(flight).toMatch(/if \(!mayLap\(\{ \.\.\.up\(\), tuned, asked: quiet\.want !== null, moving: !level\(\) \|\| quiet\.wagT >= 0 \|\| quiet\.card === 'roll' \|\| quiet\.card === 'look', room \}\)\) return false;\n\s+quiet\.want = card; r\.start\(\); return true;/);
    expect(flight).toMatch(/if \(!mayTurn\(\{ \.\.\.up\(\), tuned: world\.tune\.polarTurn > 0, asked: ask\.turn, turning: orbitTurning\(ship\.orbit\) \}\)\) return false;\n\s+ask\.turn = true; r\.start\(\); return true;/);
    expect(flight).toMatch(/if \(!maySalute\(\{ \.\.\.up\(\), tuned: world\.tune\.salute >= 0\.5, asked: quiet\.hail, rocking: quiet\.wagT >= 0 \|\| art\.wag !== 0 \}\)\) return false;\n\s+quiet\.hail = true; r\.start\(\); return true;/);
    // a cued move is a quiet lap's own: it waits for the same quiet, the same clear view and the same room, and only the rest between moves and the deck's choice are set aside
    expect(flight).toMatch(/&& !due && !ask\.back && quiet\.wagT < 0 && art\.wag === 0 && quiet\.calm >= seen && quiet\.still >= LAP_CALM\n\s+&& \(quiet\.want !== null \|\| \(\(quiet\.moveT < 0 \|\| t - quiet\.moveT >= world\.tune\.lapRest \* 1000\) && \(!dealt \|\| \(!quiet\.dealt && quiet\.seen <= seen \+ LAP_FRESH\)\)\)\) && ob\.thrust === 0 && ob\.burn === 0/);
    expect(flight).toMatch(/const card = want \? \(\(want === 'roll' \? room : lookBegins\(quiet\.clear, nod, nodHold\)\) \? want : null\) : dealt \? lapDeal\(deck, Math\.random, room, lookBegins\(quiet\.clear, nod, nodHold\)\)/);
    expect(flight).toMatch(/if \(want && card\) \{ quiet\.want = null; deck\.last = deck\.hull = card; \}/);
    // a cued salute is the salute, with its clear view, its room from the button and the engine dark; it is not the visit's own unless the page stands at its end
    expect(flight).toMatch(/, due = own \|\| quiet\.hail;/);
    expect(flight).toMatch(/if \(own\) quiet\.saluted = true;\n\s+quiet\.wagT = t; quiet\.puffs = 0; logEv\(t, quiet\.hail \? 'the ship rocks its wings for its host' : "the ship rocks its wings at the page's end"\); quiet\.hail = false;/);
  });

  it('a cued turn goes back to where it turns from with the engine lit as for any change of orbit, a little after the mark and with nothing else under way', () => {
    const flight = src('flight/flight.ts'), orbit = src('core/orbit.ts'), sats = src('flight/sats.ts');
    // each pass may be the one to go back on, but for satellites just let out; no salute and no move of a quiet lap begins on it meanwhile
    expect(flight).toMatch(/if \(ob\.pass !== quiet\.pass\) \{ quiet\.pass = ob\.pass; quiet\.markT = t; ask\.back = ask\.turn && ob\.turn === 3 && !ob\.hold; \}/);
    expect(flight).toMatch(/\} else if \(due && !ask\.back && L\.a === 0 /);
    expect(flight).toMatch(/&& \(quiet\.want !== null \|\| dealt \|\| rate > 0\) && !due && !ask\.back && quiet\.wagT < 0 /);
    // it begins once, where nothing else is under way, the hull is at home, the engine dark and the page still; if not, the next pass is asked again
    expect(flight).toMatch(/if \(ask\.back && t - quiet\.markT >= TURN_AFTER\) \{\n\s+ask\.back = false;\n\s+if \(idle && ob\.turn === 3 && !ob\.hold && ob\.lag === 0 && ob\.held === 0 && ob\.tug === 0 && ob\.thrust === 0 && ob\.burn === 0 && level\(\) && orbitTurnAgain\(ob\)\) ob\.burn = TURN_BURN;\n\s+\}/);
    expect(flight.match(/const TURN_BURN = ([\d.]+), TURN_AFTER = \d+;/)?.[1]).toBe(orbit.match(/const MARK = markPhase, BURN = ([\d.]+);/)?.[1]);
    // (on a flight that still owes its turn and waits with it for the satellites, the turn stops waiting; made or let go of, the ask is spent)
    expect(sats).toMatch(/ship\.apart\.wait = turnWaits\(opens, done \|\| missed \|\| r\.flight\.ask\.turn, there\);/);
    expect(flight).toMatch(/if \(ob\.turn === 3\) ask\.turn = false;/);
  });

  it('gone back on that long after its mark, the orbit is counted round once a lap and its turn is announced again; at the mark itself it would not be', () => {
    const after = +(src('flight/flight.ts').match(/TURN_AFTER = (\d+);/)?.[1] ?? 0) / 1000, burn = 1.9;
    expect(after).toBe(3);
    let seed = 7;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    /** One flight on its own orbit and page: its turn made, it is sent back `d` s after a mark. What became of that: passes counted twice, and how the turn came. */
    const flown = (d: number, R: number, X: number, Y: number, H: number, wait: number) => {
      const o = createOrbit(), p = orbitJoin(R);
      orbitStart(o, { x: X + p.x, y: Y + p.y, vx: p.vx, vy: p.vy }, R);
      let made = -1, called = -1, pass = o.pass, markT = -1, twice = 0, unannounced = false, again = -1;
      for (let t = 0; t < 260 && again < 0 && (called < 0 || t < called + 90); t += H) {
        const was = o.turn;
        orbitMove(o, H, X, Y, R, 210, rand);
        if (o.pass !== pass) { if (called >= 0 && t - markT < 3) twice++; pass = o.pass; markT = t; }
        if (o.turn !== was && o.turn === 3) { if (made < 0) made = t; else if (was === 0) unannounced = true; else if (was === 2) again = t - called; }
        if (made >= 0 && called < 0 && t > made + wait && orbitSettled(o) && t - markT >= d && t - markT < d + 2 * H && orbitTurnAgain(o)) { o.burn = Math.max(o.burn, burn); called = t; }
      }
      return { called: called >= 0, twice, unannounced, again };
    };
    let atMark = 0;
    for (let k = 0; k < 48; k++) {
      // (planets of every size the page has them, anywhere in the window's right part, at the frame rates there are; the same orbit for each of the two)
      const R = 28 + rand() * 40, X = 1100 + rand() * 500, Y = 200 + rand() * 500, H = [1 / 240, 1 / 120, 1 / 60, 1 / 30][k % 4], wait = 10 + rand() * 60, from = seed;
      for (const d of [after, after + 1]) {
        seed = from;
        const got = flown(d, R, X, Y, H, wait);
        expect(got.called).toBe(true); expect(got.twice).toBe(0); expect(got.unannounced).toBe(false);
        // announced at the next pass that finds it lying there, and made: under two laps from the burn that took it back
        expect(got.again).toBeGreaterThan(8); expect(got.again).toBeLessThan(26);
      }
      seed = from;
      const bad = flown(0, R, X, Y, H, wait);
      if (bad.twice > 0 || bad.unannounced) atMark++;
    }
    // (the reason it is not begun at the mark: there the mark moves back under the ship as the orbit swings, and most orbits are counted round twice)
    expect(atMark).toBeGreaterThan(12);
  });

  it('each is kept for this flight only', () => {
    const flight = src('flight/flight.ts'), sats = src('flight/sats.ts');
    expect(flight).toMatch(/if \(quiet\.flight !== ship\.launchT\) \{[^}]*\n[^}]*\n\s+quiet\.want = null; quiet\.hail = ask\.turn = ask\.back = false;/);
    expect(sats).toMatch(/const quiet = \(\) => \{[^}]*bay\.cargo = 0; if \(geared\) \{ geared = false; gear\.force = 0; \} \};/);
  });

  it("the demo's buttons are made from the list of cues, and say why the rocket would refuse each", () => {
    expect(ASKS.map(([a]) => a)).toEqual(['launch', 'home', ...ROCKET_CUES]);
    const orbit: AskState = { phase: 'orbit', lost: false, sats: false, asked: false, hit: false, menu: false, booster: true, still: false, grounded: false };
    for (const cue of ['gear', 'roll', 'look', 'turn', 'salute'] as const) {
      expect(cueWhy(cue, orbit), cue).toBe('');
      expect(cueWhy(cue, { ...orbit, phase: 'pad' }), cue).toBe('on the pad');
      expect(cueWhy(cue, { ...orbit, phase: 'climb' }), cue).toBe('orbit only');
      expect(cueWhy(cue, { ...orbit, phase: 'home' }), cue).toBe('coming home');
      expect(cueWhy(cue, { ...orbit, lost: true }), cue).toBe('ship lost');
      expect(cueWhy(cue, { ...orbit, grounded: true }), cue).toBe('grounded');
    }
  });
});

describe('what an event carries', () => {
  it('a countdown carries the number of the flight it starts; every other moment the flights so far', () => {
    expect(eventFlight('countdown', 0)).toBe(1);
    expect(eventFlight('countdown', 1)).toBe(2);
    expect(eventFlight('liftoff', 1)).toBe(1);
    expect(eventFlight('stack-ready', 0)).toBe(0);
  });

  it('`t` is the clock at the moment, not the last frame\'s: the teller reads it on from the last time the clock was moved', () => {
    const rocket = src('Rocket.tsx');
    expect(rocket).not.toMatch(/t: Math\.round\(time\.clock\) \}/);
    expect(rocket).toMatch(/flight: eventFlight\(m\.name, flights\), phase, t: Math\.round\(time\.clock \+ \(performance\.now\(\) - realPrev\) \* /);
  });
});

describe('grounded: the reader keeps the rocket on its pad', () => {
  const QUIET = initialPad({ booster: true });

  it('a ship that is out is sent home once the pad is clear for it, and the flight home says why', () => {
    expect(groundedHome(true, true, false, true)).toBe(true);
    expect(momentOf('land begins (grounded) from the orbit')).toMatchObject({ name: 'heading-home', phase: 'home', detail: 'grounded' });
  });

  it('not from the pad, not a lost ship, not one already called home, and not while the booster is still up: it is not hurried', () => {
    expect(groundedHome(false, true, false, true)).toBe(false);
    expect(groundedHome(true, false, false, true)).toBe(false);
    expect(groundedHome(true, true, true, true)).toBe(false);
    expect(groundedHome(true, true, false, false)).toBe(false);
  });

  it('the mark is set on a quiet pad only: not with the ship in the arms, the tower up, the truck at work, the tower yet to fold or a launch owed', () => {
    expect(groundedHolds(QUIET)).toBe(true);
    const busy = [{ ship: 'arms' as const }, { tower: 'caught' as const }, { work: 'restack' as const }, { wake: { id: 1, ms: 300 } }, { pre: { t0: 0, go: 400, v: 0, y: 10, t: 0 } }, { launchQueued: true }];
    for (const b of busy) expect(groundedHolds({ ...QUIET, ...b }), Object.keys(b)[0]).toBe(false);
  });

  it('the mark and reduced motion are one answer with one change, and where the planet flies is nowhere under the mark', () => {
    let marked = false;
    const root = { hasAttribute: () => marked };
    const mq = { matches: false, on: [] as (() => void)[], addEventListener(_: string, f: () => void) { this.on.push(f); }, removeEventListener(_: string, f: () => void) { this.on = this.on.filter((g) => g !== f); } };
    const still = orGrounded(mq as unknown as MediaQueryList, root), flies = notGrounded({ matches: true }, root);
    expect([still.matches, flies.matches]).toEqual([false, true]);
    marked = true;
    expect([still.matches, flies.matches]).toEqual([true, false]);
    marked = false;
    const heard = vi.fn();
    still.addEventListener('change', heard);
    mq.matches = true; for (const f of mq.on) f();
    for (const f of mq.on) f(); // (told twice of the same answer: heard once)
    expect(heard).toHaveBeenCalledTimes(1);
    still.removeEventListener('change', heard);
    expect(mq.on.length).toBe(0);
  });

  it('the flight asks both rules, and a grounded reader\'s scroll reaches no flight: nothing calls the ship back', () => {
    const rocket = src('Rocket.tsx');
    expect(rocket).toMatch(/if \(groundedRef\.current && groundedHome\(ship\.phase === 'chase', whole\(\), ship\.landWanted, mayLand\(seq\.s\)\)\) wantHome\('grounded'\);/);
    expect(rocket).toMatch(/if \(!groundedRef\.current \|\| down \|\| !groundedHolds\(seq\.s\)\) return;/);
    expect(rocket).toMatch(/createInput\(\{ \.\.\.rig, blocked: \(\) => cannot\(\) \|\| groundedRef\.current \}\)/);
  });

  it('a mark the host set before the flight was up is the flight\'s own from its mount with `grounded` on, and taken off without', () => {
    const rocket = src('Rocket.tsx');
    expect(rocket).toMatch(/const found = docEl\.hasAttribute\(GROUNDED\), hosted = found && groundedRef\.current;\n\s+let down = hosted, padAt = 0;\n\s+if \(found && !hosted\) docEl\.removeAttribute\(GROUNDED\);/);
    // (left as it was found on unmount while grounded is still on, so a second mount finds it again)
    expect(rocket).toMatch(/if \(down && !\(hosted && groundedRef\.current\)\) docEl\.removeAttribute\(GROUNDED\);/);
    // The stylesheet gives the scrollbar back for the mark whoever set it, and hides the marks at rest where the flight failed to load.
    const css = readFileSync(join(__dirname, '..', 'styles.css'), 'utf8');
    expect(css).toMatch(/html\[data-rocket-grounded\] \{ scrollbar-width: auto; \}/);
    expect(css).toMatch(/html\[data-rocket-failed\] \.scroll-target__marks \{ display: none !important; \}/);
  });
});
