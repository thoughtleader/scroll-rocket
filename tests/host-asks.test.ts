import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Window } from 'happy-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ASKS, type AskState, cueWhy } from '../example/TunePanel';
import { LAP_EASE, LAP_LEAD, LAP_LEAST, LAP_SLACK, LOOK_EASE, LOOK_RATE, lapBegins } from '../src/core/arc';
import { AGAIN_MOST, actBusy, callWaits, eventFlight, gearTurn, hatchHolds, heldHome, homeOwed, keptAsks, lookFits, mayGear, mayLap, mayRocks, maySalute, maySats, mayTurn, rocksHeld, rocksWait, rocksWord, rollFits, satsCalm, shipWhole } from '../src/core/asks';
import { createOrbit, orbitJoin, orbitMove, orbitSettled, orbitStart, orbitTurnAgain } from '../src/core/orbit';
import { initialPad } from '../src/core/pad';
import { DEFAULTS, pageFlies, pageScrolls } from '../src/core/tune';
import { ROCKET_CUES, type RocketPhase, momentOf } from '../src/flight/rig';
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
    expect(sats).toMatch(/const preySats = \(\) => \{[^\n]*sw\.sats\[i\]!\.live && !sw\.rocks\.some\(\(k\) => k\.live && k\.prey === i\)/);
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
    expect([mayGear({ ...UP, out: false, asked: false }), mayLap({ ...UP, tuned: true, asked: false, moving: false, busy: false, room: true }), mayTurn({ ...UP, tuned: true, asked: false, turning: false }), maySalute({ ...UP, tuned: true, asked: false, rocking: false })]).toEqual([false, false, false, false]);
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
  const GEAR = { ...UP, out: false, asked: false }, LAP = { ...UP, tuned: true, asked: false, moving: false, busy: false, room: true }, TURN = { ...UP, tuned: true, asked: false, turning: false }, SALUTE = { ...UP, tuned: true, asked: false, rocking: false };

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
    for (const no of [{ tuned: false }, { asked: true }, { moving: true }, { busy: true }, { room: false }]) expect(mayLap({ ...LAP, ...no }), Object.keys(no)[0]).toBe(false);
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

  it('roll and look: refused while satellites, rocks or wreckage have the ship', () => {
    const free = { hatch: false, coming: false, standing: false, rocks: false, job: false };
    expect(actBusy(free)).toBe(false);
    for (const k of Object.keys(free)) expect(actBusy({ ...free, [k]: true }), k).toBe(true);
    expect(src('flight/sats.ts')).toMatch(/r\.flight\.act\.busy = \(\) => !off && actBusy\(/);
  });

  it('roll and look, once taken: a small change of orbit waits until the move is over, and the gear starts no turn before it begins', () => {
    const flight = src('flight/flight.ts');
    expect(flight).toContain("ship.orbit.put = scrollTarget.stow.busy || quiet.want !== null || (quiet.cued && (quiet.card === 'roll' || quiet.card === 'look'));");
    expect(flight).toMatch(/\(quiet\.want !== null \|\| ob\.burn > 0\) && !scrollTarget\.stow\.busy && scrollTarget\.stow\.cargo === 0 && gear\.ask === 0\) scrollTarget\.stow\.req = true;/);
    // a salute asks it too, and keeps asking while it plays: a gear job held back for it must not begin on its first frame and cut it short
    expect(flight).toContain('(world.tune.salute >= 1.5 && quiet.wagT >= 0) || ');
  });

  it('a wreckage card counts as played at a strike, at a piece held to its near pass or step aside, and where the arm goes for a panel', () => {
    const sats = src('flight/sats.ts');
    expect(sats).toMatch(/const strike = \(t: number\) => \{\n\s+played = true;/);
    expect(sats.match(/passing = played = true;/g)?.length).toBe(2);
    expect(sats).toContain('played ||= taken === 2;');
    expect(sats).toMatch(/if \(cardBack\(card, played, landed, world\.tune\.cardKeep > 0\)\) putBack\(fates, card\);/);
  });

  it('a cue begins nothing itself: it leaves word, and the frame takes the act up on its own terms (so it is home before a hatch, a gear job or a call home)', () => {
    const flight = src('flight/flight.ts'), sats = src('flight/sats.ts');
    // the ground they share: in orbit, whole, not called home, and never under a replayed flight (`quiet.on`, `off`) or a rocket that is not let fly
    expect(flight).toMatch(/const up = \(\) => \(\{ inOrbit: ship\.phase === 'chase' && ship\.orbit\.on, whole: ship\.lostT < 0 && lastTurn\.ms < 0, homeward: r\.homeOwed\(\), shown: quiet\.on && !!ship\.r3d && !r\.blocked\(\) \}\);/);
    expect(sats).toMatch(/r\.cues\.gear = \(\) => \{\n\s+if \(!mayGear\(\{ inOrbit: ship\.phase === 'chase' && ship\.orbit\.on, whole: ship\.lostT < 0 && hitAt < 0, homeward: r\.homeOwed\(\), shown: !off && !!ship\.r3d && !!scrollTarget\.gl && !blocked\(\), out: bay\.busy, asked: gear\.force > 0 \}\)\) return false;\n\s+gear\.force = gearTurn\(gearCues\+\+\); geared = true; r\.start\(\); return true;/);
    expect(flight).toMatch(/if \(!mayLap\(\{ \.\.\.up\(\), tuned, asked: quiet\.want !== null, moving: !level\(\) \|\| quiet\.wagT >= 0 \|\| quiet\.card === 'roll' \|\| quiet\.card === 'look', busy: act\.busy\(\), room \}\)\) return false;\n\s+quiet\.want = card; r\.start\(\); return true;/);
    expect(flight).toMatch(/if \(!mayTurn\(\{ \.\.\.up\(\), tuned: world\.tune\.polarTurn > 0, asked: ask\.turn, turning: orbitTurning\(ship\.orbit\) \}\)\) return false;\n\s+ask\.turn = true; r\.start\(\); return true;/);
    expect(flight).toMatch(/if \(!maySalute\(\{ \.\.\.up\(\), tuned: world\.tune\.salute >= 0\.5, asked: quiet\.hail, rocking: quiet\.wagT >= 0 \|\| art\.wag !== 0 \}\)\) return false;\n\s+quiet\.hail = true; r\.start\(\); return true;/);
    // a cued move is a quiet lap's own: it waits for the same quiet, the same clear view and the same room, and only the rest between moves and the deck's choice are set aside
    expect(flight).toMatch(/&& !due && !ask\.back && quiet\.wagT < 0 && art\.wag === 0 && quiet\.calm >= seen && quiet\.still >= LAP_CALM\n\s+&& \(quiet\.want !== null \|\| \(\(quiet\.moveT < 0 \|\| t - quiet\.moveT >= world\.tune\.lapRest \* 1000\) && \(!dealt \|\| \(!quiet\.dealt && quiet\.seen <= seen \+ LAP_FRESH\)\)\)\) && lapMoveMay\(lull\.act\) && ob\.thrust === 0 && ob\.burn === 0/);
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

describe('an accepted cue and the long idle call (--rocket-ask-hold)', () => {
  it('holds the call while a cue is owed, no longer than the limit, and never with the limit off or nothing owed', () => {
    for (const late of [0, 12, 59.9]) expect(callWaits(false, 0, late, true, 60)).toBe(true);
    for (const late of [60, 500]) expect(callWaits(false, 0, late, true, 60)).toBe(false);
    for (const late of [0, 30]) { expect(callWaits(false, 0, late, false, 60)).toBe(false); expect(callWaits(false, 0, late, true, 0)).toBe(false); }
    // (beside the gear job's own wait, the longer of the two)
    expect(callWaits(true, 12, 30, true, 60)).toBe(true); expect(callWaits(true, 12, 5, false, 60)).toBe(true);
  });

  it('is asked by the idle call alone, with every cue the flight keeps', () => {
    const flight = src('flight/flight.ts'), sats = src('flight/sats.ts');
    expect(flight.match(/callWaits\(/g)?.length).toBe(1);
    expect(flight).toContain('!callWaits(act.job, world.tune.actHold, (t - callAt()) / 1000, owed(), world.tune.askHold)');
    expect(flight).toContain("const owed = () => ask.turn || ask.going || quiet.want !== null || (quiet.cued && (quiet.card === 'roll' || quiet.card === 'look')) || quiet.hail || (quiet.hosted && quiet.wagT >= 0) || act.owed();");
    expect(sats).toContain('r.flight.act.owed = () => !off && (satsOwed || rocksOwed || gearOwed);');
    // (a cued turn made unannounced is spent as its burn begins: it is owed until the burn is out)
    expect(flight).toContain('if (ob.turn === 3 && turnWas === 0) ask.going = ask.turn;');
    expect(flight).toContain('ask.going &&= ob.burn > 0;');
    expect(sats).toMatch(/const quiet = \(\) => \{[^}]*satsOwed = rocksOwed = gearOwed = false;/);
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

describe('the `./remote` entry: the mounted flight asked with no ref', () => {
  /** A page of its own with the entry fresh on it: its registry is a module's, so each test takes its own copy. */
  const page = async () => {
    const win = new Window();
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', win.document);
    vi.stubGlobal('Element', win.Element);
    vi.resetModules();
    const remote = await import('../src/remote');
    const added = vi.spyOn(win.document, 'addEventListener'), removed = vi.spyOn(win.document, 'removeEventListener');
    /** The click listeners that stand on the document. */
    const listening = () => added.mock.calls.filter(([n]) => n === 'click').length - removed.mock.calls.filter(([n]) => n === 'click').length;
    const click = (sel: string) => (win.document.querySelector(sel) as unknown as { click(): void }).click();
    return { win, remote, listening, click };
  };
  const flight = (yes = true) => ({ launch: vi.fn(() => yes), home: vi.fn(() => yes), cue: vi.fn((_: string) => yes) });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('with no flight mounted every command is false, there is no phase, and no listener is on the page', async () => {
    const { remote, listening } = await page();
    expect([remote.launch(), remote.home(), remote.cue('salute'), remote.phase()]).toEqual([false, false, false, null]);
    expect(listening()).toBe(0);
  });

  it('answers what the ref answers, and gives the phase of the mounted flight', async () => {
    const { remote } = await page();
    const no = flight(false);
    const leave = remote.register(no, () => 'orbit');
    expect([remote.launch(), remote.home(), remote.cue('rocks'), remote.phase()]).toEqual([false, false, false, 'orbit']);
    expect(no.cue).toHaveBeenCalledWith('rocks');
    leave();
    const leaveYes = remote.register(flight(), () => 'pad');
    expect([remote.launch(), remote.home(), remote.cue('rocks'), remote.phase()]).toEqual([true, true, true, 'pad']);
    leaveYes();
  });

  it('a Strict Mode double mount leaves one live handle and one listener', async () => {
    const { remote, listening, win, click } = await page();
    win.document.body.innerHTML = '<button data-rocket-ask="launch">Go</button>';
    const first = flight(), second = flight();
    remote.register(first, () => 'pad')(); // (mounted and taken down at once)
    const leave = remote.register(second, () => 'pad');
    expect(listening()).toBe(1);
    click('button');
    expect(first.launch).not.toHaveBeenCalled();
    expect(second.launch).toHaveBeenCalledTimes(1);
    leave();
    expect(listening()).toBe(0);
    click('button');
    expect(second.launch).toHaveBeenCalledTimes(1);
    expect(remote.launch()).toBe(false);
  });

  it('two mounts: the later one answers alone, and whichever goes, the one still up answers; one listener until the last is gone', async () => {
    const { remote, listening } = await page();
    const a = flight(), b = flight();
    let leaveA = remote.register(a, () => 'pad'), leaveB = remote.register(b, () => 'climb');
    expect(listening()).toBe(1);
    remote.home();
    expect([a.home.mock.calls.length, b.home.mock.calls.length, remote.phase()]).toEqual([0, 1, 'climb']);
    leaveA(); leaveA(); // (the older goes first, and twice does no more than once)
    expect([listening(), remote.phase()]).toEqual([1, 'climb']);
    leaveB();
    expect([listening(), remote.phase()]).toEqual([0, null]);
    leaveA = remote.register(a, () => 'pad'); leaveB = remote.register(b, () => 'climb');
    leaveB(); // (the newer goes first)
    expect([listening(), remote.phase(), remote.home()]).toEqual([1, 'pad', true]);
    expect(a.home).toHaveBeenCalledTimes(1);
    leaveA();
    expect(listening()).toBe(0);
  });

  it('a plain button asks by its attribute, wherever in it the press lands and whenever it was added; a disabled one asks for nothing', async () => {
    const { remote, win, click } = await page();
    const ship = flight();
    const leave = remote.register(ship, () => 'orbit');
    win.document.body.innerHTML = '<button data-rocket-ask="home"><span>Home</span></button><button id="cue" data-rocket-ask="satellites">S</button>'
      + '<button id="off" data-rocket-ask="launch" disabled>L</button><button id="other">no</button><p data-rocket-cue="rocks">words</p>';
    click('span');
    click('#cue');
    click('#off');
    click('#other');
    click('p');
    expect(ship.home).toHaveBeenCalledTimes(1);
    expect(ship.cue.mock.calls).toEqual([['satellites']]);
    expect(ship.launch).not.toHaveBeenCalled();
    leave();
  });

  it('`on` hears the moments of its own name, from before a flight is up, until it is ended', async () => {
    const { remote, win } = await page();
    const heard = vi.fn();
    const off = remote.on('liftoff', heard);
    const tell = (name: string) => win.dispatchEvent(new win.CustomEvent('rocket:event', { detail: { name, flight: 1, phase: 'climb', t: 5 } }));
    tell('liftoff'); tell('orbit');
    expect(heard.mock.calls).toEqual([[{ name: 'liftoff', flight: 1, phase: 'climb', t: 5 }]]);
    off();
    tell('liftoff');
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('the flight gives the entry the very handle of its ref, before the host is told it has mounted, and takes it back on unmount', () => {
    const rocket = src('Rocket.tsx');
    expect(rocket).toContain('useImperativeHandle(ref, () => handle, [handle]);');
    expect(rocket).toMatch(/const leave = register\(handle, \(\) => phase, waits\);[^\n]*\n\s+mounted\(\);/);
    // (what the flight gives the plan of an act it keeps waiting: the quiet since the other one, a turn taken or announced, and the ship held meanwhile)
    // (away from a chase, what these remember is stale until the next liftoff: a plan then waits its own seconds and no longer)
    expect(rocket).toMatch(/const waits = \(act: 'satellites' \| 'turn'\) => \{\n\s+if \(ship\.phase !== 'chase'\) return 0;/);
    expect(rocket).toMatch(/last = act === 'turn' \? ship\.apart\.satsT : ship\.apart\.turnT, quiet = last < 0 \? 0 : Math\.max\(0, last \+ QUIET_MS - t\);/);
    expect(rocket).toMatch(/coming = act === 'turn' && \(flight\.ask\.turn \|\| \(ship\.orbit\.on && orbitTurning\(ship\.orbit\)\)\);/);
    expect(rocket).toMatch(/if \(left > 0\) mind\.engT = t;/);
    expect(rocket).toMatch(/return \(\) => \{\n\s+leave\(\);/);
  });
});

describe('a flight plan: `fly` and `data-rocket-plan` (./remote), on a made-up flight', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  /**
   * A page with the entry fresh on it and a flight that takes what is not in `no`, says where it is, and tells its moments when the test does.
   * `said` is what the plan says; `asked` is every ask that reached the flight, taken or not.
   */
  const page = async (mount = true) => {
    vi.useFakeTimers();
    const win = new Window();
    for (const [k, v] of Object.entries({ window: win, document: win.document, Element: win.Element, CustomEvent: win.CustomEvent })) vi.stubGlobal(k, v);
    vi.stubGlobal('getComputedStyle', win.getComputedStyle.bind(win));
    let hidden = false, where: RocketPhase = 'pad';
    Object.defineProperty(win.document, 'hidden', { configurable: true, get: () => hidden });
    vi.resetModules();
    const remote = await import('../src/remote');
    const no = new Set<string>(), asked: string[] = [], said: string[] = [];
    const take = (a: string) => { asked.push(a); return !no.has(a); };
    const ship = { launch: () => take('launch'), home: () => take('home'), cue: (c: string) => take(c) };
    // (the flight's side of an act it keeps waiting: the ms it has yet to, and every act it was asked about)
    let quietTill = 0;
    const waited: string[] = [], quiet = (s: number) => { quietTill = Date.now() + s * 1000; };
    const waits = (act: 'satellites' | 'turn') => { waited.push(act); return Math.max(0, quietTill - Date.now()); };
    const mountIt = () => remote.register(ship, () => where, waits);
    const leave = mount ? mountIt() : () => {};
    remote.onPlan((n) => said.push(n.state === 'ended' ? `ended ${n.why}` : `${n.state} ${n.step}`));
    const secs = async (s: number) => { await vi.advanceTimersByTimeAsync(s * 1000); };
    const PHASE: Record<string, RocketPhase> = { liftoff: 'climb', orbit: 'orbit', 'heading-home': 'home', 'go-around': 'climb', landed: 'pad' };
    const tell = async (name: string, detail?: string) => {
      where = PHASE[name] ?? where;
      win.dispatchEvent(new win.CustomEvent('rocket:event', { detail: { name, detail, flight: 1, phase: where, t: 0 } }));
      await secs(0);
    };
    const set = (v: string) => win.document.documentElement.style.setProperty('--rocket-plan-wait', v);
    const hide = async () => { hidden = true; win.document.dispatchEvent(new win.Event('visibilitychange')); await secs(0); };
    return { win, remote, no, asked, said, secs, tell, set, hide, leave, mountIt, quiet, waited, at: (p: RocketPhase) => { where = p; } };
  };

  it('asks for each step when the one before has been told as done, lets an act be seen through before `home`, and leaves no timer', async () => {
    const { remote, no, asked, said, secs, tell } = await page();
    no.add('satellites');
    remote.fly(['launch', 'satellites', 'rocks', 'salute', 'home']);
    await secs(3);
    expect(asked).toEqual(['launch']); // (taken: not asked again while it counts down)
    await tell('liftoff');
    await secs(2.5);
    expect(asked).toEqual(['launch', 'satellites', 'satellites', 'satellites']); // (refused: again about once a second)
    no.clear();
    await secs(1);
    await tell('orbit');
    await tell('satellites');
    await tell('rocks');
    await tell('salute'); // (the flight's own, at the page's end: not the one asked for)
    expect(said.at(-1)).toBe('done rocks');
    await tell('salute', 'host');
    await secs(2.9);
    expect(asked).not.toContain('home');
    await secs(0.2);
    expect(asked.at(-1)).toBe('home');
    await tell('heading-home', 'host');
    await tell('landed', 'caught');
    expect(said).toEqual(['done launch', 'refused satellites', 'done satellites', 'done rocks', 'done salute', 'done home', 'ended flown']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('asks nothing of a flight already on its way home: `home` is done when it lands, with nothing refused', async () => {
    const { remote, asked, said, secs, tell, at } = await page();
    at('orbit');
    remote.fly(['salute', 'home']);
    await tell('salute', 'host');
    await tell('heading-home', 'idle'); // (the idle call, inside the salute's own time)
    await secs(5);
    await tell('landed', 'caught');
    expect([asked, said]).toEqual([['salute'], ['done salute', 'done home', 'ended flown']]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('skips a step that can never come at `--rocket-plan-wait`, having reported it refused once, and the rest still fly', async () => {
    const { remote, no, asked, said, secs, tell, set, at } = await page();
    set('5');
    no.add('rocks');
    at('orbit');
    remote.fly(['rocks', 'roll', 'gear', 'barge', 'turn']);
    await secs(4.9);
    expect(said).toEqual(['refused rocks']);
    await secs(0.2);
    expect(said).toEqual(['refused rocks', 'skipped rocks']);
    await tell('quiet-lap', 'rest');
    await tell('quiet-lap', 'look');
    expect(said.at(-1)).toBe('skipped rocks'); // (another move's lap)
    await tell('quiet-lap', 'roll');
    // (a turn of the gear and a barge are told by no moment: done once taken)
    expect(said.slice(2)).toEqual(['done roll', 'done gear', 'done barge']);
    await secs(5.1); // (taken, and its moment never came)
    expect(said.slice(5)).toEqual(['skipped turn', 'ended flown']);
    expect(asked.filter((a) => a === 'turn')).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a number is a wait in seconds; a button\'s `data-rocket-plan` is the same plan; `--rocket-plan-wait: 0` ignores plans', async () => {
    const { win, asked, said, secs, set } = await page();
    win.document.body.innerHTML = '<button data-rocket-plan=" 2  gear "><span>Plan</span></button>';
    const click = () => (win.document.querySelector('span') as unknown as { click(): void }).click();
    click();
    await secs(1.9);
    expect(asked).toEqual([]);
    await secs(0.2);
    expect([asked, said]).toEqual([['gear'], ['done 2', 'done gear', 'ended flown']]);
    set('0');
    click();
    await secs(3);
    expect([asked.length, said.length, vi.getTimerCount()]).toEqual([1, 3, 0]);
  });

  it.each([['satellites', 'turn', 'polar-turn'], ['turn', 'satellites', 'satellites']] as const)('flies %s and then %s: the second has its seconds from the end of the quiet between them', async (first, second, moment) => {
    const { remote, said, secs, tell, at, quiet, waited } = await page();
    at('orbit');
    remote.fly([first, second]);
    await tell(first === 'turn' ? 'polar-turn' : first);
    quiet(90); // (the first act is on: the quiet after it is still whole)
    await secs(20);
    quiet(90); // (a step aside, say: the quiet begins again)
    await secs(100); // (the quiet has run out, and the limit has not)
    expect(said).toEqual([`done ${first}`]);
    await tell(moment);
    expect(said).toEqual([`done ${first}`, `done ${second}`, 'ended flown']);
    expect(waited).toContain(second);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('skips a step the quiet has put off once its seconds from the end of it are up, and in 300 s whatever the quiet', async () => {
    const { remote, said, secs, at, quiet } = await page();
    at('orbit');
    remote.fly(['turn']);
    quiet(30);
    await secs(89);
    expect(said).toEqual([]);
    await secs(2);
    expect(said).toEqual(['skipped turn', 'ended flown']);
    remote.fly(['turn']);
    quiet(10000);
    await secs(299);
    expect(said).toHaveLength(2);
    await secs(2);
    expect(said.slice(2)).toEqual(['skipped turn', 'ended flown']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('waits for a turn the flight refuses because it has one of its own announced', async () => {
    const { remote, no, said, secs, tell, at, quiet } = await page();
    at('orbit');
    no.add('turn');
    remote.fly(['turn']);
    await secs(55);
    quiet(8); // (announced, and not yet made)
    await secs(11);
    expect(said).toEqual(['refused turn']);
    await tell('polar-turn');
    expect(said).toEqual(['refused turn', 'done turn', 'ended flown']);
  });

  it('asks the flight about no quiet for a second batch of satellites, which will not come, nor for another act', async () => {
    const { remote, said, secs, tell, at, quiet, waited } = await page();
    at('orbit');
    await tell('satellites');
    quiet(90);
    remote.fly(['satellites', 'rocks']);
    await secs(61);
    expect(said).toContain('skipped satellites');
    await secs(61);
    expect(said.at(-1)).toBe('ended flown');
    expect(waited).toEqual([]);
  });

  it('skips a step by no name there is at once, with a warning outside production, and goes on; a button may part its words with commas', async () => {
    const { win, remote, asked, said, secs, at } = await page();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    at('orbit');
    remote.fly(['satelites' as 'satellites', 'gear', 'launch,home' as 'home', 'toString' as 'home']);
    await secs(0);
    expect(said).toEqual(['skipped satelites', 'done gear', 'skipped launch,home', 'skipped toString', 'ended flown']);
    expect(asked).toEqual(['gear']);
    expect(warn.mock.calls.map((c) => c[0])).toEqual(['satelites', 'launch,home', 'toString'].map((w) => `scroll-rocket: a flight plan has no step "${w}"; skipped`));
    vi.stubEnv('NODE_ENV', 'production');
    remote.fly(['nonsense' as 'home']);
    await secs(0);
    expect(warn).toHaveBeenCalledTimes(3);
    vi.unstubAllEnvs();
    win.document.body.innerHTML = '<button data-rocket-plan="gear,barge, 1,gear">Plan</button>';
    (win.document.querySelector('button') as unknown as { click(): void }).click();
    await secs(1.1);
    expect(asked.slice(1)).toEqual(['gear', 'barge', 'gear']);
    expect(vi.getTimerCount()).toBe(0);
    warn.mockRestore();
  });

  it('asks for one batch of satellites a stay: a second is not asked, then skipped; a new lift off has its own', async () => {
    const { remote, asked, said, secs, tell, at } = await page();
    at('orbit');
    remote.fly(['satellites', 'rocks', 'satellites', 'home']);
    await tell('satellites');
    await tell('rocks');
    await secs(61);
    expect(asked.filter((a) => a === 'satellites')).toHaveLength(1);
    expect(said).toContain('skipped satellites');
    await tell('landed', 'caught');
    // (a batch that came before the plan, the flight's own too, counts all the same)
    await tell('liftoff');
    await tell('satellites');
    remote.fly(['satellites']);
    await secs(1);
    expect(asked.filter((a) => a === 'satellites')).toHaveLength(1);
    await tell('landed', 'caught');
    await tell('liftoff');
    await secs(1);
    expect(asked.filter((a) => a === 'satellites')).toHaveLength(2);
  });

  it('leaves a flight\'s acts behind once it is lost, never asks them of a later one, and does not take the lost ship for a lift off', async () => {
    const { remote, no, asked, said, secs, tell, at } = await page();
    at('orbit');
    remote.fly(['rocks', 'salute', 'roll', 'launch', 'look']);
    await tell('rocks');
    no.add('launch');
    await tell('ship-lost'); // (the phase stays the orbit's until the pad is clear, and no landing is told)
    expect(said).toEqual(['done rocks', 'skipped salute', 'skipped roll', 'refused launch']);
    expect(asked).toEqual(['rocks', 'salute', 'launch']);
    at('pad');
    no.clear();
    await secs(1);
    expect(asked).toEqual(['rocks', 'salute', 'launch', 'launch']);
    await tell('liftoff');
    expect([said.at(-1), asked.at(-1)]).toEqual(['done launch', 'look']);
  });

  it.each([
    ['its stop function', 'stopped', async (_: Awaited<ReturnType<typeof page>>, stop: () => void) => stop()],
    ['a new plan', 'replaced', async (p: Awaited<ReturnType<typeof page>>) => { p.remote.fly([]); }],
    ['the unmount', 'unmounted', async (p: Awaited<ReturnType<typeof page>>) => p.leave()],
    ['a hidden tab', 'hidden', async (p: Awaited<ReturnType<typeof page>>) => p.hide()],
    ['the panel opened on the pad', 'panel', async (p: Awaited<ReturnType<typeof page>>) => {
      p.win.document.body.innerHTML = '<button class="rocket-pill" data-open></button>';
      await p.secs(1);
    }],
    ['the ship brought home at once', 'snapped', async (p: Awaited<ReturnType<typeof page>>) => p.tell('landed', 'snapped')],
    ['a go-around', 'scrolled', async (p: Awaited<ReturnType<typeof page>>) => p.tell('go-around')],
    ['a scroll during the flight home', 'scrolled', async (p: Awaited<ReturnType<typeof page>>) => {
      p.at('home');
      p.win.dispatchEvent(new p.win.Event('scroll'));
    }],
  ] as const)('is over at %s, with no timer left', async (_, why, end) => {
    const p = await page();
    p.no.add('rocks');
    p.at('orbit');
    const stop = p.remote.fly(['rocks', 'salute']);
    p.win.dispatchEvent(new p.win.Event('scroll')); // (a scroll in orbit is the reader's page, and the plan goes on)
    await p.secs(1);
    expect(p.said).toEqual(['refused rocks']);
    await end(p, stop);
    await p.secs(0);
    expect(p.said.slice(1).filter((s) => s.startsWith('ended'))[0]).toBe(`ended ${why}`);
    const asks = p.asked.length;
    await p.tell('rocks');
    await p.secs(120);
    expect([p.asked.length, vi.getTimerCount()]).toEqual([asks, 0]);
  });

  it('may be given before the flight is up, and lives through a Strict Mode double mount', async () => {
    const { remote, asked, said, secs, mountIt } = await page(false);
    remote.fly(['launch']);
    await secs(2);
    mountIt()();
    mountIt();
    await secs(1);
    expect([asked, said]).toEqual([['launch'], ['refused launch']]); // (no `ended`)
  });
});

describe('a page that fits the window', () => {
  it('is flown on only where the host says so (`--rocket-short-page`); one that scrolls is flown on either way', () => {
    // (under 5 px of range there is no thumb to chase)
    expect([900, 904, 905].map((sh) => pageScrolls(sh, 900))).toEqual([false, false, true]);
    expect(pageFlies(900, 900, DEFAULTS.shortPage)).toBe(false);
    expect(pageFlies(900, 900, 1)).toBe(true);
    expect(pageFlies(5000, 900, 0)).toBe(true);
  });

  it('and the count, the queued count, `launch()`, the height the ship makes for and the planet all ask that one rule', () => {
    expect(src('Rocket.tsx')).toContain('!pageFlies(world.dims.sh, world.dims.vh, world.tune.shortPage) ||');
    expect(src('flight/countdown.ts')).toContain('const flies = () => pageFlies(world.dims.sh, world.dims.vh, world.tune.shortPage);');
    expect(src('flight/page.ts')).toContain('!pageFlies(sh, vh, world.tune.shortPage)');
    expect(src('ScrollTarget.tsx')).toContain('can = mq.matches && pageFlies(docEl.scrollHeight, innerHeight, cfg.short);');
    // no scroll range, no scrollbar: the planet takes no drag there, and its moons are still picked
    expect(src('ScrollTarget.tsx')).toContain("node.dataset.grab = scrollTarget.ready && scrolls ? '1' : '0';");
    expect(src('ScrollTarget.tsx')).toContain('scrollTarget.dragging || !scrollTarget.ready) return -1;');
  });
});

describe('a marked section\'s ask is kept (data-rocket-cue)', () => {
  /** An asker that takes what `takes` lists, and says what it was asked. */
  const flight = (takes: string[] = [...ROCKET_CUES]) => {
    const asked: string[] = [];
    return { asked, takes, ask: (cue: string) => { asked.push(cue); return takes.includes(cue); } };
  };

  it('is kept on the pad and in the climb, and passed on once the orbit has begun', () => {
    const kept = keptAsks(), f = flight();
    kept.reach(0, 'salute');
    kept.pass(f.ask);
    kept.told('liftoff', 'climb');
    kept.reach(1, 'look');
    kept.pass(f.ask);
    expect([f.asked, kept.waiting()]).toEqual([[], false]);
    kept.told('orbit', 'orbit');
    expect(kept.waiting()).toBe(true);
    kept.pass(f.ask);
    expect([f.asked, kept.kept()]).toEqual([['salute', 'look'], []]);
  });

  it('stays kept where the flight refuses it, and the barge does not wait for the orbit', () => {
    const kept = keptAsks(), f = flight(['barge']);
    kept.reach(0, 'barge');
    kept.pass(f.ask);
    kept.told('orbit', 'orbit');
    kept.reach(1, 'look');
    kept.pass(f.ask);
    kept.pass(f.ask);
    expect([f.asked, kept.kept()]).toEqual([['barge', 'look', 'look'], ['look']]);
    f.takes.push('look');
    kept.pass(f.ask);
    expect(kept.kept()).toEqual([]);
  });

  it('is dropped two marked sections further on, not one', () => {
    const kept = keptAsks();
    kept.reach(0, 'salute');
    kept.reach(1, null);
    expect(kept.kept()).toEqual(['salute']);
    kept.reach(2, 'look');
    expect(kept.kept()).toEqual(['look']);
    // (back up the page is not further on)
    kept.reach(0, null);
    expect(kept.kept()).toEqual(['look']);
  });

  it('is dropped when the flight goes home, lands or is lost; one left on the way home waits for the orbit, if the ship does not land first', () => {
    for (const [name, phase] of [['heading-home', 'home'], ['landed', 'pad'], ['ship-lost', 'orbit']] as const) {
      const kept = keptAsks();
      kept.told('liftoff', 'climb');
      kept.reach(0, 'salute');
      kept.told(name, phase);
      expect(kept.kept(), name).toEqual([]);
    }
    const kept = keptAsks(), f = flight();
    kept.told('heading-home', 'home');
    kept.reach(0, 'salute');
    kept.told('go-around', 'climb');
    kept.told('orbit', 'orbit');
    kept.pass(f.ask);
    expect(f.asked).toEqual(['salute']);
  });

  it('asks for one batch of satellites a flight: a second heading is refused though the first batch has gone, and the next flight has its own', () => {
    const kept = keptAsks(), f = flight();
    kept.told('liftoff', 'climb');
    kept.told('orbit', 'orbit');
    kept.reach(0, 'satellites');
    kept.pass(f.ask);
    kept.reach(1, 'satellites');
    kept.pass(f.ask);
    expect([f.asked, kept.kept()]).toEqual([['satellites'], []]);
    // (a go-around is the same flight)
    kept.told('heading-home', 'home');
    kept.told('go-around', 'climb');
    kept.reach(2, 'satellites');
    expect(kept.kept()).toEqual([]);
    kept.told('heading-home', 'home');
    kept.told('landed', 'pad');
    kept.reach(3, 'satellites');
    expect(kept.kept()).toEqual(['satellites']);
    // (the flight's own batch counts as the one)
    kept.told('liftoff', 'climb');
    kept.told('satellites', 'orbit');
    expect(kept.kept()).toEqual([]);
    kept.reach(4, 'satellites');
    expect(kept.kept()).toEqual([]);
  });
});

describe('what of a section\'s ask is made again by the clock', () => {
  const refuse = () => false;

  it('asks a refused barge once: there is no booster to send, and nothing ticks for it or asks it again', () => {
    for (const phase of ['pad', 'climb', 'orbit'] as const) {
      const kept = keptAsks(), asked: string[] = [];
      kept.told(null, phase);
      kept.reach(0, 'barge');
      kept.pass((c) => { asked.push(c); return false; });
      kept.told(null, phase);
      kept.pass((c) => { asked.push(c); return false; });
      expect([asked, kept.kept(), kept.waiting(), kept.again()], phase).toEqual([['barge'], [], false, false]);
    }
  });

  it('ticks only in orbit: not on the pad, in the climb or on the way home', () => {
    const kept = keptAsks();
    kept.reach(0, 'look');
    expect(kept.again()).toBe(false);
    kept.told('liftoff', 'climb');
    expect(kept.again()).toBe(false);
    kept.told('orbit', 'orbit');
    expect(kept.again()).toBe(true);
    kept.told('heading-home', 'home');
    kept.reach(1, 'look');
    expect([kept.kept(), kept.again()]).toEqual([['look'], false]);
  });

  it('stops the clock after AGAIN_MOST refusals, and keeps the ask for the moments of the flight', () => {
    const kept = keptAsks();
    kept.told('orbit', 'orbit');
    kept.reach(0, 'look');
    for (let i = 1; i < AGAIN_MOST; i++) kept.pass(refuse);
    expect(kept.again()).toBe(true);
    kept.pass(refuse);
    expect([kept.again(), kept.waiting(), kept.kept()]).toEqual([false, true, ['look']]);
    // (a later heading's ask has its own count)
    kept.reach(1, 'roll');
    expect(kept.again()).toBe(true);
    kept.pass(() => true);
    expect([kept.kept(), kept.again()]).toEqual([[], false]);
  });
});

describe('the marked sections on a page (flight/sections)', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); vi.resetModules(); });

  /** A page of `html` with the module over it, and observers that report what a test says is above the line. */
  const page = async (html: string) => {
    vi.resetModules();
    const win = new Window();
    win.document.body.innerHTML = html;
    const observers: { targets: Element[]; gone: boolean; root: string; above: (...ids: string[]) => void }[] = [];
    class Observer {
      targets: Element[] = [];
      gone = false;
      root: string;
      private hear: (e: { target: Element; isIntersecting: boolean }[]) => void;
      constructor(hear: Observer['hear'], options: { rootMargin: string }) { this.hear = hear; this.root = options.rootMargin; observers.push(this); }
      observe(el: Element) { this.targets.push(el); }
      disconnect() { this.gone = true; }
      above(...ids: string[]) { this.hear(this.targets.map((target) => ({ target, isIntersecting: ids.includes(target.id) }))); }
    }
    vi.stubGlobal('document', win.document);
    vi.stubGlobal('IntersectionObserver', Observer);
    vi.stubGlobal('MutationObserver', win.MutationObserver);
    vi.stubGlobal('matchMedia', (q: string) => win.matchMedia(q));
    const { createSections, AGAIN_MS } = await import('../src/flight/sections');
    const asked: string[] = [], told: string[] = [];
    const set = { off: false, switchedOff: false, page: '/', takes: true };
    const make = () => createSections({ off: () => set.off, switchedOff: () => set.switchedOff, page: () => set.page, ask: (c) => { asked.push(c); return set.takes; }, tell: (n) => told.push(n) });
    /** What the page watch queued has been heard. */
    const heard = async () => { for (let i = 0; i < 4; i++) await Promise.resolve(); };
    const put = async (words: string) => { win.document.body.innerHTML = words; await heard(); };
    /** The observer in use: the last made. */
    const now = () => observers[observers.length - 1];
    return { win, observers, asked, told, set, make, heard, put, now, AGAIN_MS };
  };
  const H = (id: string, cue: string | null, words = id) => `<h2 id="${id}"${cue === null ? '' : ` data-rocket-cue="${cue}"`}>${words}</h2>`;

  it('makes no observer on a page with no such element, nor where the attributes are ignored', async () => {
    const bare = await page(H('a', null));
    bare.make().look();
    expect(bare.observers.length).toBe(0);
    const off = await page(H('a', 'salute'));
    off.set.off = true;
    off.make().look();
    expect(off.observers.length).toBe(0);
  });

  it('tells the section the reader is in, by name, and asks for its act once in a page load', async () => {
    const p = await page(H('a', 'salute', ' Thank \n you ') + `<section id="b" data-rocket-cue="look"><h3>Where we work</h3><p>words</p></section>` + H('c', ''));
    const sections = p.make();
    sections.told('orbit', 'orbit');
    await Promise.resolve();
    expect(p.observers[0].root).toBe('1000000px 0px -25% 0px');
    p.observers[0].above('a');
    // (a jump: both are above the line now, and only the one the reader lands in is reached)
    p.observers[0].above('a', 'b', 'c');
    p.observers[0].above('a');
    expect(p.told).toEqual(['Thank you', 'c', 'Thank you']);
    p.observers[0].above('a', 'b');
    expect([p.told.at(-1), p.asked]).toEqual(['Where we work', ['salute', 'look']]);
    // (a rocket that mounts again asks for nothing it has asked for)
    sections.dispose();
    expect(p.observers[0].gone).toBe(true);
    const again = p.make();
    again.told('orbit', 'orbit');
    await Promise.resolve();
    p.observers[1].above('a');
    expect(p.asked).toEqual(['salute', 'look']);
  });

  it('asks a refused one again while it is kept, and stops when the flight goes home or the attributes are ignored', async () => {
    const p = await page(H('a', 'look'));
    vi.useFakeTimers();
    p.set.takes = false;
    const sections = p.make();
    sections.look();
    p.observers[0].above('a');
    expect(p.asked).toEqual([]);
    sections.told('orbit', 'orbit');
    await Promise.resolve();
    vi.advanceTimersByTime(p.AGAIN_MS * 2);
    expect(p.asked).toEqual(['look', 'look', 'look']);
    sections.told('heading-home', 'home');
    await Promise.resolve();
    vi.advanceTimersByTime(p.AGAIN_MS * 3);
    expect([p.asked.length, vi.getTimerCount()]).toEqual([3, 0]);
    p.set.off = true;
    sections.look();
    expect(p.observers[0].gone).toBe(true);
  });

  it('holds no timer for a refused barge, out of orbit, in a hidden tab, grounded, or past the bound', async () => {
    const p = await page(H('a', 'barge') + H('b', 'look'));
    vi.useFakeTimers();
    p.set.takes = false;
    let hidden = false;
    Object.defineProperty(p.win.document, 'hidden', { configurable: true, get: () => hidden });
    const see = (v: boolean) => { hidden = v; p.win.document.dispatchEvent(new p.win.Event('visibilitychange')); };
    const sections = p.make();
    const moment = async (name: 'orbit' | 'heading-home' | 'go-around', phase: 'orbit' | 'home' | 'climb') => { sections.told(name, phase); await Promise.resolve(); };
    sections.look();
    // on the pad, no booster to send
    p.observers[0].above('a');
    expect([p.asked, vi.getTimerCount()]).toEqual([['barge'], 0]);
    p.observers[0].above('a', 'b');
    expect([p.asked, vi.getTimerCount()]).toEqual([['barge'], 0]);
    await moment('orbit', 'orbit');
    expect([p.asked, vi.getTimerCount()]).toEqual([['barge', 'look'], 1]);
    // home: gone at that moment, not a second later; and the next climb asks nothing
    sections.told('heading-home', 'home');
    expect(vi.getTimerCount()).toBe(0);
    await moment('go-around', 'climb');
    expect(vi.getTimerCount()).toBe(0);
    // a fresh ask of the orbit's, with the tab hidden and shown
    await moment('orbit', 'orbit');
    p.observers[0].above('a');
    p.set.page = '/b';
    p.win.document.body.innerHTML = H('a', 'barge') + H('b', 'look');
    sections.look();
    p.observers[1].above('a', 'b');
    expect(vi.getTimerCount()).toBe(1);
    see(true);
    expect(vi.getTimerCount()).toBe(0);
    const before = p.asked.length;
    vi.advanceTimersByTime(p.AGAIN_MS * 5);
    expect(p.asked.length).toBe(before);
    see(false);
    expect([p.asked.length, vi.getTimerCount()]).toEqual([before + 1, 1]);
    // grounded
    p.set.off = true;
    sections.look();
    expect(vi.getTimerCount()).toBe(0);
    // and the bound
    p.set.off = false;
    p.set.page = '/c';
    p.win.document.body.innerHTML = H('a', 'barge') + H('b', 'look');
    sections.look();
    const from = p.asked.length;
    p.observers[2].above('a', 'b');
    vi.advanceTimersByTime(p.AGAIN_MS * (AGAIN_MOST + 20));
    expect([p.asked.length - from, vi.getTimerCount()]).toEqual([AGAIN_MOST, 0]);
    sections.dispose();
    see(false);
    expect(p.asked.length - from).toBe(AGAIN_MOST);
  });

  it('after a change of page whose words come late, asks the new page\'s headings and not the old page\'s again', async () => {
    const p = await page(H('a', 'salute', 'Old one') + H('b', 'look', 'Old two'));
    const sections = p.make();
    sections.told('orbit', 'orbit');
    await p.heard();
    p.now().above('a');
    expect([p.told, p.asked]).toEqual([['Old one'], ['salute']]);
    // the path first: the old words are still there
    p.set.page = '/b';
    sections.look();
    p.now().above('a');
    expect([p.observers.length, p.told, p.asked]).toEqual([1, ['Old one'], ['salute']]);
    // a fallback with no heading at all, and then the new words in new elements
    await p.put('<p>loading</p>');
    expect(p.observers[0].gone).toBe(true);
    await p.put(H('c', 'roll', 'New one') + H('d', 'turn', 'New two'));
    expect(p.now().targets.map((t) => t.id)).toEqual(['c', 'd']);
    p.now().above('c');
    p.now().above('c', 'd');
    expect([p.told, p.asked]).toEqual([['Old one', 'New one', 'New two'], ['salute', 'roll', 'turn']]);
    // and back: the first page's headings, in new elements, have been asked already
    p.set.page = '/';
    p.win.document.body.innerHTML = H('a', 'salute', 'Old one') + H('b', 'look', 'Old two');
    sections.look();
    p.now().above('a');
    expect([p.told.at(-1), p.asked.length]).toEqual(['Old one', 3]);
    sections.dispose();
  });

  it('takes an element the router reused as the new page\'s once its words change, however late', async () => {
    const p = await page(H('a', 'salute', 'Section 1') + H('b', 'look', 'Section 2'));
    const sections = p.make();
    sections.told('orbit', 'orbit');
    await p.heard();
    p.now().above('a');
    p.set.page = '/log';
    sections.look();
    const [a, b] = Array.from(p.win.document.querySelectorAll('h2'));
    // one text node rewritten, as a renderer does, and the other later
    (a.firstChild as unknown as Text).data = 'Entry 1';
    await p.heard();
    p.now().above('a');
    expect([p.observers.length, p.told, p.asked]).toEqual([2, ['Section 1', 'Entry 1'], ['salute', 'salute']]);
    (b.firstChild as unknown as Text).data = 'Entry 2';
    await p.heard();
    p.now().above('a', 'b');
    expect([p.observers.length, p.told.at(-1), p.asked]).toEqual([3, 'Entry 2', ['salute', 'salute', 'look']]);
    // (on its own page a heading that counts something is not told again each time the count changes)
    (b.firstChild as unknown as Text).data = 'Entry 2 (3)';
    await p.heard();
    expect([p.observers.length, p.told.length]).toEqual([3, 3]);
    sections.dispose();
  });

  it('watches the headings added and removed later, and drops what a removed one asked for', async () => {
    const p = await page('<p>nothing yet</p>');
    const sections = p.make();
    sections.look();
    expect(p.observers.length).toBe(0);
    await p.put(H('a', 'salute'));
    p.now().above('a');
    expect([p.told, p.asked]).toEqual([['a'], []]); // (on the pad: kept)
    const add = async (words: string) => { p.win.document.body.insertAdjacentHTML('afterbegin', words); await p.heard(); };
    // one put in above it keeps what it asked for, at its new place
    await add(H('x', 'gear'));
    expect(p.now().targets.map((t) => t.id)).toEqual(['x', 'a']);
    sections.told('orbit', 'orbit');
    await p.heard();
    expect(p.asked).toEqual(['salute']);
    // taken out of the page, it takes what was kept with it
    p.set.takes = false;
    await p.put(H('b', 'look'));
    p.now().above('b');
    expect(p.asked).toEqual(['salute', 'look']);
    await p.put(H('c', 'roll'));
    p.set.takes = true;
    sections.told('orbit', 'orbit');
    await p.heard();
    expect(p.asked).toEqual(['salute', 'look']);
    // words that name no marked element are not a change of them
    const made = p.observers.length;
    await add('<p>more words</p>');
    expect(p.observers.length).toBe(made);
    // nothing is watched once the attributes are ignored
    p.set.off = true;
    sections.look();
    await add(H('d', 'turn'));
    expect([p.observers.length, p.now().gone]).toEqual([made, true]);
    sections.dispose();
  });

  it('tells a heading again after a page with none, and does not ask it again', async () => {
    const p = await page(H('a', 'salute'));
    const sections = p.make();
    sections.told('orbit', 'orbit');
    await p.heard();
    p.now().above('a');
    p.set.page = '/plain';
    p.win.document.body.innerHTML = '<p>no heading of it</p>';
    sections.look();
    p.set.page = '/';
    p.win.document.body.innerHTML = H('a', 'salute');
    sections.look();
    p.now().above('a');
    expect([p.told, p.asked]).toEqual([['a', 'a'], ['salute']]);
    sections.dispose();
  });

  it('works again as soon as it is switched back on, at the heading the reader is at', async () => {
    const p = await page(H('a', 'salute') + H('b', 'look') + H('c', 'roll'));
    const sections = p.make();
    const turn = async (on: boolean) => { p.set.switchedOff = !on; p.win.document.documentElement.setAttribute('style', `--rocket-section-cues: ${on ? 1 : 0}`); await p.heard(); };
    // off from the start
    p.set.switchedOff = true;
    sections.told('orbit', 'orbit');
    await p.heard();
    p.now().above('a');
    expect([p.told, p.asked]).toEqual([[], []]);
    await turn(true);
    expect([p.told, p.asked]).toEqual([['a'], ['salute']]);
    // off, with the reader moving on meanwhile, and on again
    await turn(false);
    p.now().above('a', 'b');
    expect([p.told, p.asked]).toEqual([['a'], ['salute']]);
    await turn(true);
    expect([p.told, p.asked]).toEqual([['a', 'b'], ['salute', 'look']]);
    p.now().above('a', 'b', 'c');
    expect(p.asked).toEqual(['salute', 'look', 'roll']);
    // (what was asked before is not asked again)
    await turn(false);
    p.now().above('a');
    await turn(true);
    expect([p.told.at(-1), p.asked]).toEqual(['a', ['salute', 'look', 'roll']]);
    // switched on by a stylesheet, with no mark on the root: at the next moment of the flight
    await turn(false);
    p.now().above('a', 'b');
    p.set.switchedOff = false;
    sections.told('orbit', 'orbit');
    await p.heard();
    expect(p.told.at(-1)).toBe('b');
    sections.dispose();
  });

  it('runs nothing by the frame', () => {
    expect(src('flight/sections.ts')).not.toMatch(/requestAnimationFrame|setInterval|addEventListener\('scroll'/);
    expect(src('Rocket.tsx')).toMatch(/sections\.dispose\(\);/);
  });
});
