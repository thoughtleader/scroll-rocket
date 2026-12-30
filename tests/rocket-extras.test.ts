import { describe, expect, it } from 'vitest';
import { createAlienPlan, createCrewPlan } from '../src/core/extras';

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
