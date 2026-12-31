import { describe, expect, it } from 'vitest';
import { ASIDE, NEAR, PIECES, QUIET, SALVAGE, SATS, SHIP, STRUCK, ahead, blow, createFates, createSwarm, dealFate, hunt, launch, returnFate, stepSwarm, swarmBusy, throwRock, type Swarm } from '../src/core/swarm';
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

describe('the deck a cloud of wreckage is dealt from', () => {
  /** `n` cards from a new deck, with the weights of a near pass, a salvage, a step aside and the ship's end. */
  const hand = (seed: number, n: number, w = [50, 50, 60, 50]) => { const d = createFates(), rnd = seeded(seed); return Array.from({ length: n }, () => dealFate(d, rnd, w[0], w[1], w[2], w[3])); };

  it('holds each card once: none twice in a deck, the ship\'s end in every deck, and no card twice running from one deck to the next', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const cards = hand(seed, 16);
      for (let k = 0; k < 16; k += 4) {
        const deck = cards.slice(k, k + 4);
        expect([...deck].sort()).toEqual([NEAR, SALVAGE, ASIDE, STRUCK]);
      }
      for (let k = 1; k < 16; k++) expect(cards[k]).not.toBe(cards[k - 1]);
    }
  });

  it('never ends the ship with the first cloud of a page load: in the first deck it is the second or the third card', () => {
    const at = [0, 0, 0, 0];
    for (let seed = 1; seed <= 600; seed++) at[hand(seed, 4).indexOf(STRUCK)]++;
    expect(at[0]).toBe(0);
    expect(at[3]).toBe(0);
    expect(at[1]).toBeGreaterThan(150);
    expect(at[2]).toBeGreaterThan(150);
    // whatever its weight: a heavy one comes second more often than a light one, and neither comes first
    const second = (loss: number) => { let n = 0; for (let seed = 1; seed <= 400; seed++) { const i = hand(seed, 4, [50, 50, 60, loss]).indexOf(STRUCK); expect(i === 1 || i === 2).toBe(true); if (i === 1) n++; } return n; };
    expect(second(99)).toBeGreaterThan(second(5) + 100);
    // in the decks after the first it may come anywhere, the heavier the sooner
    const place = (loss: number) => { let sum = 0; for (let seed = 1; seed <= 400; seed++) sum += hand(seed, 8, [50, 50, 60, loss]).indexOf(STRUCK, 4) - 4; return sum / 400; };
    expect(place(99)).toBeLessThan(place(5) - 0.8);
  });

  it('leaves out a card of no weight, sends a quiet cloud first where the ship\'s end is the only card, and deals nothing with no weights at all', () => {
    for (let seed = 1; seed <= 40; seed++) {
      // no near pass and no salvage: two cards to a deck, and the first deck cannot open with the ship's end
      expect(hand(seed, 6, [0, 0, 60, 50])).toEqual([ASIDE, STRUCK, ASIDE, STRUCK, ASIDE, STRUCK]);
      expect(hand(seed, 5, [0, 0, 0, 50])).toEqual([QUIET, STRUCK, STRUCK, STRUCK, STRUCK]);
      // no weight on the ship's end: it never comes
      expect(hand(seed, 30, [50, 50, 60, 0])).not.toContain(STRUCK);
    }
    let drawn = 0;
    const d = createFates(), count = () => { drawn++; return 0.5; };
    for (let i = 0; i < 5; i++) expect(dealFate(d, count, 0, 0, 0, 0)).toBe(QUIET);
    expect(drawn).toBe(0);
    // one number for each card of a new deck but its last, none for a deal out of it; and after quiet clouds the deck that comes is still the first
    const cards = Array.from({ length: 4 }, () => dealFate(d, count, 50, 50, 60, 50));
    expect(drawn).toBe(3);
    expect(cards[0]).not.toBe(STRUCK);
    expect(cards.indexOf(STRUCK)).toBeLessThan(3);
  });

  it('deals the ship\'s end again when it was not played', () => {
    const d = createFates(), rnd = seeded(5), deal = () => dealFate(d, rnd, 50, 50, 60, 50);
    let n = 0;
    while (deal() !== STRUCK) n++;
    expect(n).toBeGreaterThan(0);
    returnFate(d);
    expect(deal()).toBe(STRUCK);
    returnFate(d); returnFate(d);
    // (put back, the cards before it come again in their order: nothing is shuffled)
    const again = [deal(), deal()];
    expect(again[1]).toBe(STRUCK);
    expect(again[0]).not.toBe(STRUCK);
  });
});

