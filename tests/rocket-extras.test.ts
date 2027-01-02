import { describe, expect, it } from 'vitest';
import { CREW_AWAY, CREW_JOBS, createAlienPlan, createCrewDeck, createCrewPlan, createCrewReturn } from '../src/core/extras';

describe('pad crew', () => {
  it('visits once per parked spell: always the first, then by chance', () => {
    let n = 0.9;
    const plan = createCrewPlan(() => n);
    expect(plan.take(50)).toBe(true);
    expect(plan.take(100)).toBe(false); // same spell
    plan.leave();
    expect(plan.take(50)).toBe(false); // 90 is not under 50
    plan.leave();
    n = 0.1;
    expect(plan.take(50)).toBe(true);
  });

  it('never comes with the slider at 0', () => {
    expect(createCrewPlan(() => 0).take(0)).toBe(false);
  });

  it('counts a greeting as the spell\'s visit, and as the page\'s first', () => {
    const plan = createCrewPlan(() => 0.9);
    plan.took();
    expect(plan.take(100)).toBe(false);
    plan.leave();
    expect(plan.take(50)).toBe(false); // no longer the first: 90 is not under 50
  });

  it('deals all three jobs before one comes back, and never the same twice running', () => {
    let seed = 1;
    const deck = createCrewDeck(() => (seed = (seed * 16807) % 2147483647) / 2147483647);
    const dealt = Array.from({ length: 300 }, () => deck.next());
    for (let i = 0; i < 300; i += 3) expect(new Set(dealt.slice(i, i + 3)).size).toBe(CREW_JOBS.length);
    expect(dealt.filter((job, i) => job === dealt[i - 1])).toEqual([]);
  });

  it('does not deal the wave straight after a greeting has waved, wherever the deck stands', () => {
    for (const r of [0, 0.2, 0.4, 0.6, 0.8, 0.999]) {
      const deck = createCrewDeck(() => r);
      for (let i = 0; i < 9; i++) {
        deck.saw('wave');
        expect(deck.next()).not.toBe('wave');
      }
    }
  });

  it('owes a greeting once for an absence of 20 s or more, and none for a shorter one', () => {
    const back = createCrewReturn();
    back.show(CREW_AWAY * 2, true); // seen without having gone
    expect(back.owed).toBe(false);
    back.hide(1000);
    back.show(1000 + CREW_AWAY - 1, true);
    expect(back.owed).toBe(false);
    back.hide(5000);
    back.show(5000 + CREW_AWAY, true);
    expect(back.owed).toBe(true);
    back.spend();
    back.show(9e6, true); // the same return is not owed twice
    expect(back.owed).toBe(false);
  });

  it('owes none where the greeting is off', () => {
    const back = createCrewReturn();
    back.hide(0);
    back.show(CREW_AWAY * 3, false);
    expect(back.owed).toBe(false);
  });
});

describe('saucer', () => {
  it('is never due on the first flight, and once spent is not due again that flight', () => {
    const plan = createAlienPlan(() => 0);
    plan.liftoff(100);
    expect(plan.due).toBe(false);
    plan.liftoff(100);
    expect(plan.due).toBe(true);
    plan.spend();
    expect(plan.due).toBe(false);
  });

  it('comes on any flight, the first too, once the ship has been round the planet enough, and still only once', () => {
    const plan = createAlienPlan(() => 0.99);
    plan.liftoff(25);
    plan.orbits(3, 25);
    expect(plan.due).toBe(false);
    plan.orbits(4, 25);
    expect(plan.due).toBe(true);
    plan.spend();
    plan.orbits(9, 25);
    expect(plan.due).toBe(false);
    plan.liftoff(25);
    plan.orbits(4, 0);
    expect(plan.due).toBe(false);
  });

  it('keeps away with the slider at 0', () => {
    const plan = createAlienPlan(() => 0);
    plan.liftoff(0);
    plan.liftoff(0);
    expect(plan.due).toBe(false);
  });
});
