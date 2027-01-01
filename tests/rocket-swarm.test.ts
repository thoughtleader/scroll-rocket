import { describe, expect, it } from 'vitest';
import { ASIDE, HIT_WAIT, HUNT, NEAR, PIECES, QUIET, SALVAGE, SATS, SHIP, STRUCK, ahead, blow, cardBack, createFates, createSwarm, dealFate, hunt, launch, letGo, putBack, returnFate, stepSwarm, strikeLead, swarmBusy, throwRock, type Fate, type Fates, type Swarm, salvageDraw } from '../src/core/swarm';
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

  it('puts a card nobody saw back for the next cloud (--rocket-card-keep), never one that came to pass, and the ship\'s end as it always did', () => {
    for (const card of [NEAR, SALVAGE, ASIDE]) expect([cardBack(card, false, false, true), cardBack(card, true, false, true), cardBack(card, false, false, false)]).toEqual([true, false, false]);
    for (const keep of [true, false]) expect([cardBack(STRUCK, true, false, keep), cardBack(STRUCK, false, true, keep), cardBack(QUIET, false, false, keep), cardBack(-1, false, false, keep)]).toEqual([true, false, false, false]);
  });

  it('keeps the ship\'s end the second or third card dealt however many clouds of a first deck end unseen', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const d = createFates(), rnd = seeded(seed), seen = seeded(seed + 1000), played: number[] = [];
      for (let cloud = 0; cloud < 100; cloud++) {
        const card = dealFate(d, rnd, 50, 50, 60, 50);
        if (card === STRUCK) break;
        played.push(card);
        if (cardBack(card, seen() < 0.5, false, true)) putBack(d, card);
      }
      expect([1, 2]).toContain(new Set(played).size);
    }
  });

  it('puts one unseen card a deck back and never moves the ship\'s end past the third cloud: loss by cloud 3 at the latest', () => {
    // (a first deck after another, all drawn from one run of numbers; the four weights as shipped and with one or two kinds taken out, and from none of the
    // other cards ever seen to every one)
    const rnd = seeded(12345), seen = seeded(54321), clouds = new Map<number, number>();
    for (const [near, salvage, aside] of [[50, 50, 60], [0, 50, 60], [50, 0, 60], [50, 50, 0], [0, 50, 0], [0, 0, 0], [5, 100, 5]]) {
      for (const share of [0, 0.25, 0.5, 1]) for (const keep of [true, false]) for (let n = 0; n < 500; n++) {
        const d = createFates();
        let cloud = 1;
        for (; cloud < 20; cloud++) {
          const card = dealFate(d, rnd, near, salvage, aside, 50);
          if (card === STRUCK) break;
          if (cardBack(card, seen() < share, false, keep)) putBack(d, card);
        }
        clouds.set(cloud, (clouds.get(cloud) ?? 0) + 1);
      }
    }
    expect([...clouds.keys()].sort()).toEqual([2, 3]);
    expect([...clouds.values()].reduce((a, b) => a + b)).toBe(28000);
  });

  it('puts an unseen card back where the ship\'s end still comes by the third cloud, once a deck, and the ship\'s own card as often as it is asked', () => {
    const rnd = seeded(5), deck = (...cards: Fate[]): Fates => ({ cards, n: cards.length, at: 0, decks: 1, back: 0 });
    const deal = (d: Fates) => dealFate(d, rnd, 50, 50, 60, 50);
    const unseen = (d: Fates) => { const card = deal(d); putBack(d, card); return card; };
    // the end second in the deck: the card before it comes again, once
    let d = deck(NEAR, STRUCK, SALVAGE, ASIDE);
    expect([unseen(d), unseen(d), deal(d)]).toEqual([NEAR, NEAR, STRUCK]);
    // the end third: nothing before it goes back
    d = deck(NEAR, SALVAGE, STRUCK, ASIDE);
    expect([unseen(d), unseen(d), deal(d)]).toEqual([NEAR, SALVAGE, STRUCK]);
    // the end already dealt: a card of what is left goes back once, and the ship's own still does as often as it is asked
    d = deck(STRUCK, NEAR, SALVAGE, ASIDE);
    expect([unseen(d), unseen(d), unseen(d), deal(d), deal(d), deal(d)]).toEqual([STRUCK, STRUCK, STRUCK, STRUCK, NEAR, SALVAGE]);
    d = deck(STRUCK, NEAR, SALVAGE, ASIDE);
    deal(d);
    expect([unseen(d), unseen(d), deal(d)]).toEqual([NEAR, NEAR, SALVAGE]);
    // and the next deck may again
    Object.assign(d, { cards: [ASIDE, STRUCK, NEAR, SALVAGE], at: 0, decks: 2 });
    expect([unseen(d), unseen(d), deal(d)]).toEqual([ASIDE, ASIDE, STRUCK]);
  });
});


describe('a second batch on a long stay', () => {
  it('goes out into an orbit the first has left empty, is one batch and no more, and its cloud takes the deck\'s next card', () => {
    let ends = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const sw = train(4, seed), deck = createFates(), rnd = seeded(seed);
      // the first batch and its cloud: the first card of a page load, never the ship's end
      for (let i = 0; i < SATS; i++) blow(sw, i);
      const first = dealFate(deck, rnd, 50, 50, 60, 50);
      expect(first).not.toBe(STRUCK);
      // nothing is let out while any of it is still round the planet (core/orbit mayEncore is asked with what is out); it is all gone within a minute
      expect(swarmBusy(sw)).toBe(true);
      run(sw, 61);
      expect(swarmBusy(sw)).toBe(false);
      // the second batch: as many as were let out, and none of the first among them
      for (let i = 0; i < 3; i++) { expect(launch(sw, { ...LIE, th: LIE.th + i * 0.2 }, FROM, R)).toBeGreaterThanOrEqual(0); run(sw, 0.5); }
      expect(live(sw.sats)).toBe(3); expect(live(sw.pieces)).toBe(0);
      // its cloud: the next card of the same deck, not the first one's again, and it may be the one that ends the ship
      for (let i = 0; i < SATS; i++) blow(sw, i);
      const second = dealFate(deck, rnd, 50, 50, 60, 50);
      expect(second).not.toBe(first); expect([NEAR, SALVAGE, ASIDE, STRUCK]).toContain(second);
      if (second === STRUCK) ends++;
    }
    expect(ends).toBeGreaterThan(5);
  });
});

describe('the piece that ends the ship is seen coming', () => {
  const RAD = 9.8, LEAD = 2.5;
  /** A satellite blown apart `secs` ago: its pieces going round, with no ship for them to strike yet. */
  const cloud = (seed: number, secs = 3) => {
    const sw = createSwarm(seeded(seed));
    launch(sw, { far: 3.2, inc: 0, ax: 0, th: 0 }, { x: 150, y: -60, z: 0 }, R);
    run(sw, 1);
    blow(sw, 0);
    run(sw, secs);
    return sw;
  };
  const gap = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

  it('as it was, with no time to be seen in: a piece inside the ship\'s reach when one is sent strikes in that very step', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const sw = cloud(seed), stray = sw.pieces.find((b) => b.live)!, mark = { x: stray.x + 3, y: stray.y, z: stray.z, r: RAD };
      // (while the piece that is to end it waits for the view the ship is one that nothing strikes, so pieces drift into it)
      expect(stepSwarm(sw, H, R, [], [], { ...mark, r: 0 }) & SHIP).toBe(0);
      expect(hunt(sw, mark)).toBe(true);
      // the nearest piece is the one inside the reach: it is sent, and strikes with no way flown at all
      expect(sw.pieces[sw.hunter]).toBe(stray);
      expect(stepSwarm(sw, H, R, [], [], mark) & SHIP).toBe(SHIP);
      expect(sw.hunt).toBeLessThan(2 * H);
    }
    // and where the piece inside the reach cannot be the one sent (it will not last the way), another is sent and the stray strikes all the same
    const sw = cloud(3), stray = sw.pieces.find((b) => b.live)!, mark = { x: stray.x + 3, y: stray.y, z: stray.z, r: RAD };
    stray.life = stray.age + 2;
    expect(hunt(sw, mark)).toBe(true);
    const sent = sw.pieces[sw.hunter];
    expect(sent).not.toBe(stray);
    expect(gap(sent, mark)).toBeGreaterThan(RAD);
    expect(stepSwarm(sw, H, R, [], [], mark) & SHIP).toBe(SHIP);
    expect(sent.live).toBe(true);
    expect(stray.live).toBe(false);
  });

  it('with a time to be seen in: taken from far off, it flies in for the whole of that time and strikes then, and no stray strikes before it', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const sw = cloud(seed, 6), stray = sw.pieces.find((b) => b.live)!, mark = { x: stray.x + 3, y: stray.y, z: stray.z, r: RAD };
      expect(hunt(sw, mark, LEAD, RAD)).toBe(true);
      const sent = sw.pieces[sw.hunter], from = gap(sent, mark);
      expect(sent).not.toBe(stray);
      expect(from).toBeGreaterThanOrEqual(40);
      expect(from).toBeLessThanOrEqual((170 * LEAD) / 1.4);
      // the ship goes on with the stray inside its reach all the while
      let t = 0, struck = 0, last = from, fastest = 0;
      for (; t < 6 && !(struck & SHIP); t += H) {
        if (stray.live) { mark.x = stray.x + 3; mark.y = stray.y; mark.z = stray.z; }
        struck = stepSwarm(sw, H, R, [], [], mark);
        if (struck & SHIP) break;
        expect(stray.live).toBe(true);
        const d = gap(sent, mark);
        fastest = Math.max(fastest, (last - d) / H);
        last = d;
      }
      // (the step it was sent in does not count: `t` is the time since)
      expect(t).toBeGreaterThanOrEqual(LEAD - 1e-9);
      expect(t).toBeLessThan(LEAD + 2 * H);
      expect(sent.live).toBe(false);
      expect(stray.live).toBe(true);
      // it ends on the hull, on the side it came in on, and never went faster than a rock does (the ship's own pace under it aside)
      expect(Math.hypot(sw.hx, sw.hy)).toBeLessThanOrEqual(RAD);
      expect(last).toBeLessThan(RAD + 3);
      expect(fastest).toBeLessThan(230);
      expect(sw.hunter).toBe(-1);
      expect(sw.eta).toBe(0);
    }
  });

  it('is only a piece that is far enough off, in view and will last the way; with none, none is sent', () => {
    const sw = cloud(5, 6), stray = sw.pieces.find((b) => b.live)!, mark = { x: stray.x + 3, y: stray.y, z: stray.z, r: RAD };
    expect(hunt(sw, mark, LEAD, RAD, () => false)).toBe(false);
    expect(sw.hunter).toBe(-1);
    expect(sw.eta).toBe(0);
    expect(hunt(sw, mark, LEAD, RAD)).toBe(true);
    const first = sw.pieces[sw.hunter];
    expect(hunt(sw, mark, LEAD, RAD, (at) => at !== first)).toBe(true);
    expect(sw.pieces[sw.hunter]).not.toBe(first);
    expect(gap(sw.pieces[sw.hunter], mark)).toBeGreaterThanOrEqual(gap(first, mark));
    // none lasts the way: none is sent
    for (const b of sw.pieces) if (b.live) b.life = b.age + LEAD + 0.5;
    expect(hunt(sw, mark, LEAD, RAD)).toBe(false);
    // and a ship that nothing strikes is not struck by it either, though its time is up
    const sw2 = cloud(5, 6), ghost = { x: mark.x, y: mark.y, z: mark.z, r: 0 };
    expect(hunt(sw2, ghost, LEAD, RAD)).toBe(true);
    let struck = 0;
    for (let t = 0; t < LEAD + 1; t += H) struck |= stepSwarm(sw2, H, R, [], [], ghost);
    expect(struck & SHIP).toBe(0);
  });

  it('let go of on its way in, it keeps its place and falls back with no jump; and the ship is still ended, the old way, once that has been waited for long enough', () => {
    const sw = cloud(7, 6), stray = sw.pieces.find((b) => b.live)!, mark = { x: stray.x + 3, y: stray.y, z: stray.z, r: RAD };
    expect(hunt(sw, mark, LEAD, RAD)).toBe(true);
    const sent = sw.pieces[sw.hunter];
    let struck = 0;
    for (let t = 0; t < 1.5; t += H) struck |= stepSwarm(sw, H, R, [], [], mark);
    expect(struck & SHIP).toBe(0);
    // the ship goes out of sight: no ship is given, and the piece is let go of where it is
    const x = sent.x, y = sent.y, z = sent.z;
    expect(stepSwarm(sw, H, R) & SHIP).toBe(0);
    expect(sw.hunter).toBe(-1);
    expect(sw.eta).toBe(0);
    expect(sent.live).toBe(true);
    expect(gap(sent, { x, y, z })).toBeLessThan(3);
    // (and let go of by hand it is the same)
    expect(hunt(sw, mark, LEAD, RAD)).toBe(true);
    stepSwarm(sw, H, R, [], [], mark);
    letGo(sw);
    expect(sw.hunter).toBe(-1);
    // how long it is to be seen coming: as asked, until the wait is up; then not at all, and the nearest piece strikes as it always did
    expect(strikeLead(LEAD, 0)).toBe(LEAD);
    expect(strikeLead(LEAD, HIT_WAIT - 0.01)).toBe(LEAD);
    expect(strikeLead(LEAD, HIT_WAIT)).toBe(0);
    expect(strikeLead(0, 0)).toBe(0);
    expect(strikeLead(-1, 0)).toBe(0);
    expect(hunt(sw, mark, strikeLead(LEAD, HIT_WAIT), RAD)).toBe(true);
    expect(sw.eta).toBe(0);
    let t = 0;
    for (struck = 0; t < HUNT + 1 && !(struck & SHIP); t += H) struck = stepSwarm(sw, H, R, [], [], mark);
    expect(struck & SHIP).toBe(SHIP);
    expect(t).toBeLessThan(HUNT);
  });
});

describe('which clouds have a salvage', () => {
  // (a draw that counts its calls: at --rocket-salvage-late 0 no number may be taken that was not taken before)
  const draws = (v: number) => { let n = 0; return { rnd: () => { n++; return v; }, n: () => n }; };
  it('at --rocket-salvage-late 0 only the salvage card has one, answered at the first look, with no draw', () => {
    for (const card of [QUIET, NEAR, SALVAGE, ASIDE, STRUCK]) for (const doomed of [false, true]) {
      const d = draws(0);
      expect(salvageDraw(card, doomed, false, 50, 0, d.rnd)).toBe(card === SALVAGE && !doomed);
      expect(d.n()).toBe(0);
    }
  });
  it('above 0 a cloud whose piece goes by answers once that piece has gone, and then by its chance', () => {
    for (const card of [NEAR, ASIDE]) {
      expect(salvageDraw(card, true, false, 50, 45, () => 0)).toBe(null);
      expect(salvageDraw(card, false, false, 50, 45, () => 0.44)).toBe(true);
      expect(salvageDraw(card, false, false, 50, 45, () => 0.46)).toBe(false);
    }
  });
  it('never a second on a flight, never with the ship to be ended, never with --rocket-salvage at 0', () => {
    for (const card of [QUIET, NEAR, SALVAGE, ASIDE, STRUCK]) expect(salvageDraw(card, false, true, 50, 100, () => 0)).toBe(false);
    expect(salvageDraw(STRUCK, true, false, 50, 100, () => 0)).toBe(false);
    expect(salvageDraw(STRUCK, false, false, 50, 100, () => 0)).toBe(false);
    for (const card of [NEAR, ASIDE]) expect(salvageDraw(card, false, false, 0, 100, () => 0)).toBe(false);
    expect(salvageDraw(QUIET, false, false, 50, 100, () => 0)).toBe(false);
  });
  it('with no deck (--rocket-loss at 100) it is --rocket-salvage\'s chance, as it was', () => {
    expect(salvageDraw(-1, false, false, 50, 45, () => 0.49)).toBe(true);
    expect(salvageDraw(-1, false, false, 50, 45, () => 0.51)).toBe(false);
    expect(salvageDraw(-1, true, false, 50, 45, () => 0)).toBe(false);
  });
});
