import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { eventFlight, heldHome, mayRocks, maySats, satsCalm } from '../src/core/asks';
import { momentOf } from '../src/flight/rig';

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
    const ok = { inOrbit: true, whole: true, homeward: false, live: 3 };
    expect(mayRocks(ok)).toBe(true);
    expect(mayRocks({ ...ok, inOrbit: false })).toBe(false); // (phase `land`, 35 ms after heading-home: it answered true and no rocks came)
    expect(mayRocks({ ...ok, homeward: true })).toBe(false);
    expect(mayRocks({ ...ok, whole: false })).toBe(false);
    expect(mayRocks({ ...ok, live: 0 })).toBe(false);
    expect(src('flight/sats.ts')).toMatch(/r\.cues\.rocks = \(\) => \{\n\s+if \(off \|\| !mayRocks\(\{ inOrbit: ship\.phase === 'chase' && ship\.orbit\.on,/);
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
    expect(rocket).toMatch(/home: \(\) => \{\n\s+if \(ship\.phase !== 'chase' \|\| ship\.lostT >= 0\) return false;\n[^\n]*\n\s+if \(!ship\.landWanted\) \{ if \(mayLand\(seq\.s\)\) wantHome\(\); else homeHeld = now\(\); \}/);
    expect(rocket).toMatch(/const how = heldHome\(homeHeld, ship\.phase === 'chase', ship\.lostT < 0, ship\.landWanted, Math\.max\(mind\.lastScroll, mind\.engageT\), mayLand\(seq\.s\)\);/);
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
