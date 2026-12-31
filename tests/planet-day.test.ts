import { describe, expect, it } from 'vitest';
import { DAY_DAWN, DAY_FLOOR, dayAngle, dayEase, dayKeys, dayLift, dayLight, dayPale, dayShade, dayValue, lightDir, moonCast, moonShadow } from '../src/assets/planet-day';
import { readSky, SKY } from '../src/core/tune';

describe('the planet\'s day', () => {
  it('passes through the table at its five places and moves smoothly between them', () => {
    for (const k of dayKeys) { expect(dayLight(k[0], 35, 1)).toBeCloseTo(k[0] === 0 ? DAY_DAWN : Math.max(DAY_FLOOR, k[1]), 6); expect(dayShade(k[0], 1)).toBeCloseTo(k[2], 6); }
    // no pop anywhere: a step of a thousandth of the page never turns the light more than half a degree
    for (let p = 0; p < 1; p += 0.001) { expect(Math.abs(dayValue(p + 0.001, 1) - dayValue(p, 1))).toBeLessThan(0.5); expect(Math.abs(dayAngle(p + 0.001) - dayAngle(p))).toBeLessThan(0.5); }
  });

  it('starts broadly lit at the top of the page and rises from there to the first third', () => {
    expect(dayAngle(0)).toBe(DAY_DAWN);
    for (let p = 0; p < 1 / 3; p += 0.005) expect(dayAngle(p + 0.005)).toBeGreaterThan(dayAngle(p) - 0.05);   // (it settles onto the table within a twentieth of a degree)
    for (const p of [1 / 3, 0.5, 0.8, 1]) expect(dayAngle(p)).toBeCloseTo(dayValue(p, 1), 9);   // the rest of the page is the table's
    for (const p of [0, 0.1, 0.25]) expect(dayAngle(p, dayKeys[0][1])).toBeCloseTo(dayValue(p, 1), 9);   // (no raise: the table as delivered)
  });

  it('is today\'s fixed light at strength 0, whatever the progress', () => {
    for (const p of [0, 0.2, 0.5, 0.9, 1]) {
      expect(dayLight(p, 35, 0)).toBe(35);
      expect(dayShade(p, 0)).toBe(1);
      expect(dayPale(p, 0)).toBe(0);
      expect(dayLift(dayLight(p, 35, 0), 0)).toBe(0);
    }
  });

  it('goes straight to the new place on a jump: from the end of the page to its top the light never passes through noon', () => {
    const top = dayLight(0, 35, 1);
    let v = dayLight(1, 35, 1);
    for (let i = 0; i < 240; i++) { v = dayEase(v, top, 1 / 60); expect(v).toBeGreaterThanOrEqual(DAY_FLOOR); expect(v).toBeLessThanOrEqual(top); }
    expect(v).toBeCloseTo(top, 3);
    expect(dayEase(12, top, Infinity)).toBe(top);   // (nothing to ease from: it starts at its place)
    expect(dayEase(12, top, 0)).toBe(12);
  });

  it('never lets the light go further behind the planet than the floor, and lightens the night only when the light is behind', () => {
    for (let p = 0; p <= 1; p += 0.01) { expect(dayLight(p, 35, 1)).toBeGreaterThanOrEqual(DAY_FLOOR); expect(dayLight(p, 35, 1, -10)).toBeGreaterThanOrEqual(-10); }
    expect(dayLight(1, 35, 1)).toBe(DAY_FLOOR);   // the table's end (-30) is under the floor
    expect(dayLift(70, 1)).toBe(0);
    expect(dayLift(DAY_FLOOR, 1)).toBe(1);
    expect(dayPale(0, 1)).toBe(1);
    expect(dayPale(1 / 3, 1)).toBe(0);
  });
});

describe('a moon\'s shadow', () => {
  const L = lightDir(0, { x: 0, y: 0, z: 0 });   // the light from the left, a little above
  const at = (k: number) => ({ x: L.x * k, y: L.y * k, z: L.z * k });

  it('falls on the point straight behind the moon, and fades out past the moon\'s edge', () => {
    const moon = { ...at(1.6), r: 0.12 };
    expect(moonCast(at(1), moon, L)).toBeCloseTo(moonShadow.strength, 6);
    // a point of the surface off the line by more than the soft edge is clear
    const off = { x: at(1).x, y: at(1).y + 0.12 * moonShadow.edge * 1.2, z: at(1).z };
    expect(moonCast(off, moon, L)).toBe(0);
  });

  it('is nothing when the moon is behind the point as the light sees it, or has no size', () => {
    expect(moonCast(at(1), { ...at(-1.6), r: 0.12 }, L)).toBe(0);
    expect(moonCast(at(1), { ...at(1.6), r: 0 }, L)).toBe(0);
  });
});

describe('the sky\'s tuning', () => {
  it('reads each property, and 0 turns each off', () => {
    const got = readSky((n, d) => (n === '--stars-meteor' ? 250 : n === '--target-day' ? 0 : d), { ...SKY });
    expect(got).toEqual({ ...SKY, day: 0, meteor: 100 });
    expect(readSky(() => 0, { ...SKY })).toEqual({ day: 0, moonShadow: 0, echo: 0, starPass: 0, meteor: 0 });
  });
});
