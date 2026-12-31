import { afterEach, describe, expect, it, vi } from 'vitest';
import { Group, Quaternion, Vector3 } from 'three';
import { cooling, declarations, glow, heatStart, scarMask, smallSurface, spread, sun, surface } from '../src/assets/hull-light';
import { COOLED, createHullLight, createSun, heatStep, passAt, passUp, sunStep } from '../src/core/wear';
import { createRocketParts, type PartsCtx } from '../src/rocketParts3d';

/** A flight home at 60 frames a second: `fall` ms belly first with the heat `plasma`, then the flip, the wear going from `from` to `to` in the fall. */
function fly(h = createHullLight(), from = 0, to = 1, fall = 3400, plasma = 1) {
  const rows: { ms: number; flop: boolean; fore: number; aft: number; belly: number; fins: number; rim: number; scar: number; wear: number }[] = [];
  heatStep(h, false, 0, from, true, 16);
  for (let ms = 0; ms <= fall + 2200; ms += 1000 / 60) {
    const flop = ms < fall, scorch = from + (to - from) * Math.min(1, ms / 1400);
    heatStep(h, flop, flop ? plasma : 0, scorch, false, 1000 / 60);
    rows.push({ ms, flop, fore: h.fore, aft: h.aft, belly: h.belly, fins: h.fins, rim: h.rim, scar: h.scar, wear: h.wear });
  }
  return rows;
}
const at = (rows: ReturnType<typeof fly>, ms: number) => rows.find((r) => r.ms >= ms)!;

describe('the heat of a flight home', () => {
  it('starts at the leading shoulder, spreads along the belly, and reaches the fins’ edges last', () => {
    const rows = fly();
    const first = rows[0], early = at(rows, 200), mid = at(rows, 600), full = at(rows, 1300);
    expect(first.aft - first.fore).toBeLessThan(1); expect(first.fore).toBeCloseTo(5, 0);
    expect(early.belly).toBeGreaterThan(0.8); expect(early.fins).toBe(0); expect(early.aft).toBeLessThan(10);
    expect(mid.aft).toBeGreaterThan(early.aft); expect(mid.fore).toBeLessThan(early.fore); expect(mid.fins).toBeLessThan(0.1);
    expect(full.fore).toBeCloseTo(1, 1); expect(full.aft).toBeCloseTo(29, 1); expect(full.belly).toBe(1); expect(full.fins).toBe(1);
    for (let i = 1; i < rows.length && rows[i].flop; i++) { expect(rows[i].aft).toBeGreaterThanOrEqual(rows[i - 1].aft); expect(rows[i].fore).toBeLessThanOrEqual(rows[i - 1].fore); }
  });

  it('holds the new mark back through the fall, then goes from the nose to the tail and leaves the mark where its last edge was', () => {
    const rows = fly(createHullLight(), 1, 2), flip = rows.findIndex((r) => !r.flop), t0 = rows[flip].ms;
    // the wear was earned in the fall, and none of it shows until the ship has turned
    for (const r of rows.slice(0, flip)) expect(r.wear).toBe(1);
    const cool = rows.slice(flip).filter((r) => r.ms < t0 + COOLED);
    for (let i = 1; i < cool.length; i++) { expect(cool[i].fore).toBeGreaterThanOrEqual(cool[i - 1].fore); expect(cool[i].wear).toBeGreaterThanOrEqual(cool[i - 1].wear); }
    expect(at(rows, t0 + 310).fore).toBeGreaterThan(15); expect(at(rows, t0 + 310).belly).toBeGreaterThan(0.5);
    // the glow has gone while the edge round the new mark (the second flight's first: the fifth of the list) is at its brightest
    const edge = at(rows, t0 + 735);
    expect(edge.belly).toBeLessThan(0.02); expect(edge.fins).toBeLessThan(0.02); expect(edge.rim).toBeGreaterThan(0.8); expect(edge.scar).toBe(4);
    expect(edge.wear).toBeGreaterThan(1.2); expect(edge.wear).toBeLessThan(1.6);
    // cooled: nothing hot is left, and the mark is whole
    const end = at(rows, t0 + COOLED + 40);
    expect([end.belly, end.fins, end.rim, end.fore, end.aft]).toEqual([0, 0, 0, 0, 0]); expect(end.scar).toBe(-1); expect(end.wear).toBe(2);
  });

  it('is fainter after a slow fall but never nothing, and a fall that never got hot shows none: its wear comes in as it is earned', () => {
    expect(at(fly(createHullLight(), 0, 1, 3400, 0.3), 1300).belly).toBeGreaterThan(0.5);
    expect(at(fly(createHullLight(), 0, 1, 3400, 0.3), 1300).belly).toBeLessThan(0.7);
    const cold = fly(createHullLight(), 0, 1, 3400, heatStart * 0.9);
    for (const r of cold) expect([r.belly, r.fins, r.rim]).toEqual([0, 0, 0]);
    expect(at(cold, 700).wear).toBeCloseTo(0.5, 1);
  });

  it('leaves no fresh edge on a ship that has all its marks, and none of it when tuned off', () => {
    const worn = fly(createHullLight(), 3, 3);
    expect(Math.max(...worn.map((r) => r.rim))).toBe(0); expect(Math.max(...worn.map((r) => r.belly))).toBe(1);
    for (const r of worn) expect(r.wear).toBe(3);
    const off = createHullLight(); off.gain = 0;
    for (const r of fly(off, 0, 1)) { expect([r.belly, r.fins, r.rim]).toEqual([0, 0, 0]); expect(r.wear).toBe(Math.min(1, r.ms / 1400)); }
  });

  it('cools quickly once the ship is home, starts over if it falls again, and is dropped for a new ship', () => {
    const h = createHullLight();
    for (let ms = 0; ms < 2000; ms += 16) heatStep(h, true, 1, Math.min(1, ms / 1400), false, 16);
    heatStep(h, false, 0, 1, false, 16); heatStep(h, false, 0, 1, false, 200);
    expect(h.belly).toBeGreaterThan(0.9);
    for (let ms = 0; ms < 320; ms += 16) heatStep(h, false, 0, 1, true, 16);
    expect(h.spread).toBe(-1); expect(h.wear).toBe(1); expect(h.belly).toBe(0);
    for (let ms = 0; ms < 2000; ms += 16) heatStep(h, true, 1, 1 + Math.min(1, ms / 1400), false, 16);
    heatStep(h, false, 0, 2, false, 16); heatStep(h, false, 0, 2, false, 400);
    heatStep(h, true, 1, 2, false, 16);
    expect(h.spread).toBe(0); expect(h.cool).toBe(-1); expect(h.wear).toBe(2);
    heatStep(h, true, 1, 2, false, 300); heatStep(h, false, 0, 0, false, 16);
    expect(h.spread).toBe(-1); expect(h.wear).toBe(0); expect(h.belly).toBe(0);
  });

  it('ends there and then on the pad: a landing cut short while hot stands with its whole new mark, where one caught in the arms still cools', () => {
    const hot = () => { const h = createHullLight(); heatStep(h, false, 0, 1, true, 16); for (let ms = 0; ms < 2000; ms += 16) heatStep(h, true, 1, 1 + Math.min(1, ms / 1400), false, 16); return h; };
    const snapped = hot(), caught = hot();
    expect(snapped.wear).toBe(1); expect(snapped.belly).toBeGreaterThan(0.9);
    // snapped to the pad (the panel opened, the tab was hidden): nothing writes the mark again while it is parked, so this frame's is the whole of it
    heatStep(snapped, false, 0, 2, true, 16, true);
    expect(snapped.wear).toBe(2); expect(snapped.spread).toBe(-1); expect([snapped.belly, snapped.fins, snapped.rim]).toEqual([0, 0, 0]);
    // caught and still above the pad, it cools as it did: the mark is not whole in its first frame
    heatStep(caught, false, 0, 2, true, 16);
    expect(caught.wear).toBeLessThan(1.1); expect(caught.spread).toBeGreaterThan(0);
  });

  it('keeps to the tables the design gave: each stretch in order, the times rising', () => {
    for (const t of [spread, cooling, sun]) for (let i = 1; i < t.length; i++) expect(t[i][0]).toBeGreaterThan(t[i - 1][0]);
    expect(COOLED).toBe(1410); expect(sun[sun.length - 1][0]).toBeGreaterThanOrEqual(250); expect(sun[sun.length - 1][0]).toBeLessThanOrEqual(400);
  });
});

describe('coming out of the planet’s shadow', () => {
  /** A pass behind the planet: into the shade over 300 ms, `deep` held, out over 280 ms. */
  const pass = (s = createSun(), deep = 1, staged = true) => {
    const rows: { ms: number; raw: number; dim: number; fin: number; steel: number; glass: number; tiles: number; on: boolean }[] = [];
    for (let ms = 0; ms <= 1600; ms += 10) {
      const raw = deep * (ms < 300 ? ms / 300 : ms < 700 ? 1 : Math.max(0, 1 - (ms - 700) / 280));
      sunStep(s, raw, 10, staged);
      rows.push({ ms, raw, dim: s.dim, fin: s.fin, steel: s.steel, glass: s.glass, tiles: s.tiles, on: s.ms >= 0 });
    }
    return rows;
  };

  it('goes in as a whole, and comes out a fin’s edge first, then the steel, the porthole and the tiles last, in 250 to 400 ms', () => {
    const rows = pass(), start = rows.findIndex((r) => r.on), t0 = rows[start].ms;
    for (const r of rows.slice(0, start)) { expect(r.dim).toBe(r.raw); expect([r.fin, r.steel, r.glass, r.tiles]).toEqual([0, 0, 0, 0]); }
    // it starts a tenth of the way out, and the darkness it had there is held for the surfaces still in it
    expect(rows[start].raw).toBeLessThan(0.9); expect(rows[start].raw).toBeGreaterThan(0.8);
    const first = (k: 'fin' | 'steel' | 'glass' | 'tiles', v: number) => rows.find((r) => r.on && r[k] >= v)!.ms - t0;
    expect(first('fin', 0.99)).toBeLessThan(first('steel', 0.5)); expect(first('steel', 0.99)).toBeLessThan(first('glass', 0.5)); expect(first('glass', 0.99)).toBeLessThan(first('tiles', 0.4));
    expect(first('tiles', 0.95)).toBeGreaterThanOrEqual(250); expect(first('tiles', 0.95)).toBeLessThanOrEqual(400);
    const took = rows.filter((r) => r.on).length * 10;
    expect(took).toBeGreaterThanOrEqual(250); expect(took).toBeLessThanOrEqual(400);
    const mid = rows.find((r) => r.ms >= t0 + 130)!;
    expect(mid.dim).toBeGreaterThan(0.8); expect(mid.fin).toBe(1); expect(mid.tiles).toBe(0);
    // quite out: plain again, and the next pass is staged the same
    const end = rows[rows.length - 1];
    expect(end.on).toBe(false); expect(end.dim).toBe(0);
  });

  it('leaves a shallow dip, reduced motion and a ship tuned off with the plain dimming', () => {
    const s = createSun();
    for (const r of pass(s, 0.25)) { expect(r.on).toBe(false); expect(r.dim).toBe(r.raw); }
    for (const r of pass(createSun(), 1, false)) { expect(r.on).toBe(false); expect(r.dim).toBe(r.raw); expect(r.fin).toBe(0); }
    // and the same ship is staged on the next deep pass
    expect(pass(s).some((r) => r.on)).toBe(true);
  });

  it('goes back the way it came if the ship turns into the shadow again part way out', () => {
    const s = createSun();
    for (let ms = 0; ms < 400; ms += 10) sunStep(s, 1, 10);
    for (let ms = 0; ms < 150; ms += 10) sunStep(s, 0.8 - ms / 500, 10);
    expect(s.ms).toBeGreaterThan(100); expect(s.fin).toBe(1); expect(s.steel).toBeGreaterThan(0.7);
    let last = s.steel;
    for (let ms = 0; ms < 400; ms += 10) { sunStep(s, Math.min(1, 0.65 + ms / 300), 10); expect(s.steel).toBeLessThanOrEqual(last); last = s.steel; }
    expect(s.ms).toBe(-1); expect(s.dim).toBe(1); expect([s.fin, s.steel, s.glass, s.tiles]).toEqual([0, 0, 0, 0]);
  });
});

describe('a light or a shadow passing along the hull', () => {
  it('comes on at the tail, is half way along at its strongest and leaves by the nose', () => {
    let up = true, was = 0;
    const seen: number[] = [];
    for (const v of [0, 0.2, 0.6, 1, 1, 0.7, 0.3, 0, 0, 0.4]) { up = passUp(v, was, up); was = v; seen.push(passAt(v, up)); }
    expect(seen.slice(0, 9)).toEqual([0, 0.1, 0.3, 0.5, 0.5, 0.65, 0.85, 0, 0]);
    // (gone, it is ready at the tail for the next)
    expect(seen[9]).toBe(0.2);
  });
});

describe('the hull’s shader pieces', () => {
  it('draw nothing of this on a hull that is steel all round (the booster borrows the ship’s shaders), and put no warm colour on the hull', () => {
    // every heat and passing-light branch asks for the ship's two-tone skin
    expect(surface.match(/uSkin < 0\.5/g)?.length).toBe(2); expect(smallSurface.match(/uSkin < 0\.5/g)?.length).toBe(2);
    // the glow is the page's own grey and paper (no tiles turn orange): no colour is written in, and the accent and the plasma's orange are not asked for
    expect(surface).not.toMatch(/vec3\(/); expect(surface).not.toMatch(/uAcc|ORANGE/i);
    const heat = surface.slice(surface.indexOf('if (fire > 0.0)'), surface.indexOf('col = mix(col, mix(uInk'));
    expect(heat).toMatch(/mix\(mix\(uMuted, uPaper, 0\.60\), uPaper,/); expect(heat.match(/u[A-Z]\w+/g)?.every((u) => u === 'uMuted' || u === 'uPaper')).toBe(true);
    // at its core it stops short of the paper, so the hull keeps its shape against the page
    expect(glow.most).toBeLessThan(0.9); expect(glow.most).toBeGreaterThan(0.5);
    expect(smallSurface).not.toMatch(/vec3\(/); expect(declarations).toMatch(/uHot, uSun, uSmall/);
    // the last hot edge goes round the whole set of marks a flight leaves, and round none when no mark is being left (index -1)
    expect(scarMask(4)).toMatch(/nth < 4\.0 - 0\.5/); expect(scarMask(4)).toMatch(/uScarIndex > -0\.5/);
  });
});

describe('the hatch', () => {
  afterEach(() => vi.restoreAllMocks());

  it('stands open over the empty bay for about a third of a second before the first of the gear comes out, and a ship that leaves stows it at once', () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const u = () => ({ value: new Vector3(-1, 0.3, 0.5).normalize() });
    const parts = createRocketParts({ common: '', U: { uL: u() }, RU: {}, pal: { ink: [0, 0, 0], paper: [1, 1, 1], muted: [0.5, 0.5, 0.5], accent: [1, 0, 0.4] } as never, pivotY: 14.6 });
    const rocket = new Group(); rocket.add(parts.spinParts, parts.attached);
    const c = { rf: null, pf: null, quat: new Quaternion(), spinRoll: 0, X: 0, Y: 0, rz: 0, fz: 1, scale: 1, toWorld: () => new Vector3(), toScreen: () => ({ x: 0, y: 0 }), left: 0, cw: 800, ch: 600, camD: 1000, rocket } as PartsCtx;
    parts.debug.forcePark = true; parts.debug.force = 1;
    const st = () => parts.debug.state() as { stage: number; hatchK: number; depK: number; holdT: number };
    const step = (ms: number) => { for (let i = 0; i < ms / 20; i++) { now += 20; parts.update(c); } };
    parts.update(c); step(40); parts.debug.rearm(); step(20);
    expect(st().stage).toBe(1);
    step(1320);
    // fully open, and nothing has moved yet
    expect(st().hatchK).toBe(1); expect(st().stage).toBe(1); expect(st().depK).toBe(0);
    step(200);
    expect(st().stage).toBe(1); expect(st().depK).toBe(0);
    step(160);
    expect(st().stage).toBe(2); expect(st().depK).toBeGreaterThan(0); expect(st().depK).toBeLessThan(0.05);
    // the same wait again, cut short: the ship is leaving
    step(8000); now += 20; parts.update({ ...c, stowReq: true });
    expect(st().stage).toBeGreaterThanOrEqual(4);
  });
});
