import { describe, expect, it } from 'vitest';
import { PIECES, SATS, SHIP, ahead, blow, createSwarm, hunt, launch, stepSwarm, swarmBusy, throwRock, type Swarm } from '../src/core/swarm';
import { orbitPoint } from '../src/core/orbit';

const R = 46, H = 1 / 60, LIE = { far: 3, inc: 24, ax: 17, th: 3.4 }, FROM = { x: -110, y: -20, z: 30 };
const seeded = (s = 1) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
const run = (sw: Swarm, secs: number, each?: () => void) => { for (let t = 0; t < secs; t += H) { stepSwarm(sw, H, R); each?.(); } };
const live = (list: { live: boolean }[]) => list.filter((b) => b.live).length;
/** `n` let out half a second apart, as the ship does it. */
function train(n: number, seed = 1) {
  const sw = createSwarm(seeded(seed));
  for (let i = 0; i < n; i++) { launch(sw, { ...LIE, th: LIE.th + i * 0.2 }, FROM, R); run(sw, 0.5); }
  return sw;
}

describe('the satellites round the planet', () => {
  it('leave from where they are let out, settle onto the orbit, and no more than ten', () => {
    const sw = createSwarm(seeded());
    for (let i = 0; i < SATS; i++) expect(launch(sw, LIE, FROM, R, i * 0.9)).toBe(i);
    expect(launch(sw, LIE, FROM, R)).toBe(-1);
    expect(sw.sats[0]).toMatchObject(FROM);
    run(sw, 20);
    expect(Math.hypot(sw.sats[0].x - sw.sats[1].x, sw.sats[0].y - sw.sats[1].y, sw.sats[0].z - sw.sats[1].z)).toBeGreaterThan(5);
    for (const b of sw.sats) expect(Math.hypot(b.x, b.y, b.z)).toBeLessThan(4 * R);
  });

  it('come apart into pieces that stay in orbit, set off others, and are gone within a minute', () => {
    let chains = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const sw = train(8, seed);
      expect(blow(sw, 3)).toBe(true);
      expect(blow(sw, 3)).toBe(false);
      expect(live(sw.sats)).toBe(7);
      let most = 0;
      run(sw, 30, () => { most = Math.max(most, live(sw.pieces)); });
      expect(most).toBeLessThanOrEqual(PIECES);
      if (live(sw.sats) < 7) chains++;
      else expect(live(sw.pieces)).toBeGreaterThan(0);
      run(sw, 31);
      for (let i = 0; i < SATS; i++) blow(sw, i);
      run(sw, 61);
      expect(swarmBusy(sw)).toBe(false);
    }
    expect(chains).toBeGreaterThan(6);
  });

  it('say which moon a piece has run into, and are taken apart by its cloud', () => {
    const sw = train(2);
    blow(sw, 0);
    run(sw, 0.6);
    const p = sw.pieces.find((b) => b.live)!;
    expect(stepSwarm(sw, 0, R, [{ x: 0, y: 0, z: 0, r: 0 }, { x: p.x, y: p.y, z: p.z, r: 5 }])).toBe(2);
    const s = sw.sats[1];
    stepSwarm(sw, 0, R, [], [{ x: s.x, y: s.y, z: s.z, r: 10 }]);
    expect(s.live).toBe(false);
  });

  it('settle into a train with each the same time behind the next', () => {
    const sw = createSwarm(seeded()), lie = { ...LIE };
    for (let i = 0; i < 6; i++) {
      launch(sw, lie, FROM, R, (6 - i) * 0.9);
      // the ship goes on round while the next comes to the hatch
      run(sw, 0.65, () => { lie.th += orbitPoint(lie, R).w * H; });
    }
    run(sw, 20, () => { lie.th += orbitPoint(lie, R).w * H; });
    // how long each would take to come up to where the ship is
    const behind = sw.sats.slice(0, 6).map((b) => { let th = b.th, t = 0; while ((lie.th - th + 4 * Math.PI) % (2 * Math.PI) > 0.01 && t < 60) { th += orbitPoint({ ...b, th }, R).w * 0.005; t += 0.005; } return t; });
    for (let i = 1; i < 6; i++) expect(behind[i - 1] - behind[i]).toBeCloseTo(0.9, 0);
  });

  it('are struck by a rock that comes in from the page, which breaks up with them', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const sw = train(6, seed);
      expect(throwRock(sw, { x: -240, y: seed % 2 ? -100 : 100, z: 40 }, seed % 6, 4)).toBe(true);
      run(sw, 6);
      expect(live(sw.sats)).toBeLessThan(6);
      expect(sw.rocks[0].live).toBe(false);
      expect(sw.pieces.some((p) => p.live && p.kind === 1)).toBe(true);
    }
  });

  it('send a piece into a ship that is given, and pass one that is not', () => {
    const sw = train(4);
    blow(sw, 0);
    run(sw, 1);
    const ship = { x: -90, y: 30, z: 50, r: 7 };
    expect(ahead(sw, 1, 2, { x: 0, y: 0, z: 0 }).x).not.toBe(sw.sats[1].x);
    expect(hunt(sw, ship)).toBe(true);
    let met = false;
    for (let t = 0; t < 4 && !met; t += H) met = !!(stepSwarm(sw, H, R, [], [], ship) & SHIP);
    expect(met).toBe(true);
    hunt(sw, ship);
    for (let t = 0; t < 4; t += H) expect(stepSwarm(sw, H, R) & SHIP).toBe(0);
  });
});
