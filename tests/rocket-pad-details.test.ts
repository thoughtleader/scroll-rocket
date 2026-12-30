// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PAD_BOX } from '@thoughtleader/scroll-rocket/art';
import { createPadStage } from '@thoughtleader/scroll-rocket/pad';
import { fallY, frost, umbilical } from '../src/assets/pad-details';
import { type PadEvent, type PadState, initialPad, padStep } from '../src/core/pad';
import { PLUME, UMBILICAL, countLeft, hoseAt, restPose, towerTween } from '../src/core/scene';
import { DEFAULTS, type Tuned, readTune } from '../src/core/tune';

/** The pad's two small details: the service hose that lets go of the ship just before the engines light, and the frost the stack sheds as it leaves. */
const run = (s: PadState, ...events: PadEvent[]) => events.reduce(padStep, s);
const on = () => initialPad({ booster: true });
const beat = { type: 'preStart', t: 0, beat: DEFAULTS.towerPre, scrollY: 40 } as const;

describe('the hose at rest', () => {
  it('is in while a whole stack stands, moving or not, and through the beat before a launch', () => {
    expect(restPose(on()).hose).toBe(0);
    expect(restPose(initialPad({ booster: true, mode: 'static' })).hose).toBe(0);
    expect(restPose(run(on(), beat)).hose).toBe(0); // (the stage times the letting go inside the beat)
  });

  it('is folded once the stack has gone, through pad work, and for a launch that waits on that work', () => {
    const flown = run(on(), { type: 'ignition' });
    expect(restPose(flown).hose).toBe(1);
    const restack = run(flown, { type: 'staged' }, { type: 'boosterCaught' }, { type: 'handover' }, { type: 'workDone' }, { type: 'landBegin' }, { type: 'touchdown' }, { type: 'home', stowMs: 600 });
    expect(restPose(restack).hose).toBe(1);
    const queued = run(restack, { type: 'launchWanted' }, { type: 'handover' }, { type: 'workDone' });
    expect([queued.work, queued.launchQueued, restPose(queued).hose]).toEqual([null, true, 1]);
    // the new stack stands with nothing wanted of it: the hose goes back in
    expect(restPose(run(restack, { type: 'handover' }, { type: 'workDone' })).hose).toBe(0);
    expect(restPose(run(on(), { type: 'work', work: 'delivery' })).hose).toBe(1);
  });
});

describe('the hose letting go', () => {
  it('runs through the drawing’s poses from plugged in to folded, never reaching further than its seat', () => {
    const first = umbilical.release[0], last = umbilical.release[umbilical.release.length - 1];
    expect(hoseAt(0)).toEqual({ deg: first[1], sx: first[2], sy: first[3] });
    expect(hoseAt(1)).toEqual({ deg: last[1], sx: last[2], sy: last[3] });
    expect(hoseAt(0)).toEqual({ deg: 0, sx: 1, sy: 1 });
    let was = hoseAt(0);
    for (let k = 0.02; k <= 1; k += 0.02) {
      const p = hoseAt(k);
      expect(p.sx, `reach ${k}`).toBeLessThanOrEqual(1);
      expect(Math.abs(p.deg - was.deg), `turn ${k}`).toBeLessThan(12);
      was = p;
    }
  });

  it('fits in every beat there is: the shortest scroll beat, and after the water has come on', () => {
    expect(UMBILICAL.lead).toBeLessThanOrEqual(0.4 * DEFAULTS.towerPre);
    expect(UMBILICAL.lead).toBeLessThan(PLUME.lead);
  });

  it('lets go at one pace, goes back in more slowly, and waits for arms coming down past it', () => {
    const inn = restPose(on()), out = { ...inn, hose: 1 };
    const go = towerTween(inn, out);
    expect(go.ms).toBe(UMBILICAL.lead);
    expect(go.at(UMBILICAL.lead / 2).hose).toBeCloseTo(0.5, 6);
    // begun again half way (the engines lit early): what is left takes half as long
    expect(towerTween({ ...inn, hose: 0.5 }, out).ms).toBe(UMBILICAL.lead / 2);
    const back = towerTween(out, inn);
    expect(back.ms).toBe(UMBILICAL.back);
    expect(back.at(back.ms).hose).toBe(0);
    const under = towerTween({ ...out, arms: inn.arms - 20 }, inn);
    expect(under.at(UMBILICAL.clear).hose).toBe(1);
    expect(under.at(under.ms).hose).toBe(0);
    // nothing to do: no tween, and no pose that is not a number
    expect(towerTween(inn, inn).ms).toBe(0);
    expect(towerTween(inn, inn).at(0).hose).toBe(0);
  });

  it('the count’s wait is the sequencer’s own: from the frame the tower stands up under the numbers to the end of the third', () => {
    for (const [countT, towerDur] of [[DEFAULTS.countT, DEFAULTS.towerDur], [400, 520], [1200, 300]]) {
      let el = 0;
      while (padStep(on(), { type: 'countdown', el, countT, towerDur, shown: true }).tower === 'off') el++;
      expect(countLeft(countT, towerDur)).toBe(3 * countT - el);
    }
  });
});

describe('the stage times the hose', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const stand = () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: !q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
    document.body.innerHTML = '<button class="pill"><span class="glyph"><span class="ship"></span><svg data-pad="umbilical"></svg></span></button>';
    // No Web Animations here: the stage writes each part's last frame as its style, and that is what is read.
    for (const el of document.querySelectorAll('.pill *')) (el as unknown as { animate?: unknown }).animate = undefined;
    const stage = createPadStage(document.querySelector<HTMLElement>('.pill')!, { glyph: '.glyph', ship: '.ship' });
    const turn = () => document.querySelector<SVGElement>('[data-pad="umbilical"]')!.style.transform;
    return { stage, turn };
  };
  const IN = 'rotate(0.00deg)', FOLDED = `rotate(${umbilical.release[umbilical.release.length - 1][1].toFixed(2)}deg)`;

  it('in the last moments of the beat, not before, and puts it back if the launch is called off', () => {
    const { stage, turn } = stand();
    expect(turn()).toContain(IN);
    stage.host.send(beat);
    vi.advanceTimersByTime(DEFAULTS.towerPre - UMBILICAL.lead - 5);
    expect(turn()).toContain(IN);
    vi.advanceTimersByTime(10);
    expect(turn()).toContain(FOLDED);
    stage.host.send({ type: 'preCancel' });
    expect(turn()).toContain(IN);
    stage.dispose();
  });

  it('under the count’s numbers, the same moment before the engines light', () => {
    const { stage, turn } = stand();
    const left = countLeft(DEFAULTS.countT, DEFAULTS.towerDur);
    stage.host.send({ type: 'countdown', el: 3 * DEFAULTS.countT - left, countT: DEFAULTS.countT, towerDur: DEFAULTS.towerDur, shown: true });
    vi.advanceTimersByTime(left - UMBILICAL.lead - 40);
    expect(turn()).toContain(IN);
    vi.advanceTimersByTime(40);
    expect(turn()).toContain(FOLDED);
    stage.host.send({ type: 'countCancel' });
    expect(turn()).toContain(IN);
    stage.dispose();
  });

  it('a launch with no beat at all still leaves it folded, and holds nothing up', () => {
    const { stage, turn } = stand();
    stage.host.send({ type: 'ignition' });
    expect(turn()).toContain(FOLDED);
    expect(vi.getTimerCount()).toBe(0);
    stage.dispose();
  });
});

describe('the hose’s drawing', () => {
  it('turns about its pin: the stylesheet’s origin is the pin in the pad’s box', () => {
    const css = readFileSync(join(process.cwd(), 'styles.css'), 'utf8');
    const m = /\.pad__umbilical \{ transform-origin: ([\d.]+)% ([\d.]+)%; \}/.exec(css);
    expect(m).not.toBeNull();
    expect(Number(m?.[1])).toBeCloseTo(((umbilical.pin[0] - PAD_BOX.x) / PAD_BOX.w) * 100, 2);
    expect(Number(m?.[2])).toBeCloseTo(((umbilical.pin[1] - PAD_BOX.y) / PAD_BOX.h) * 100, 2);
  });
});

describe('the frost', () => {
  it('is a few flakes, let go in order over the first half second, each of which falls', () => {
    expect(frost.drops.length).toBeLessThan(12);
    let was = -1;
    for (const d of frost.drops) {
      expect(d[0]).toBeGreaterThanOrEqual(was);
      was = d[0];
      expect(fallY(d[6], d[5])).toBeGreaterThan(8);
    }
    expect(was).toBeLessThan(500);
  });

  it('--rocket-frost: 1 as shipped, 0 for none, never past 2', () => {
    const read = (v?: number) => {
      const world = {} as Tuned;
      readTune((name, d) => (name === '--rocket-frost' && v !== undefined ? v : d), world);
      return world.tune.frost;
    };
    expect(DEFAULTS.frost).toBe(1);
    expect([read(), read(0), read(9)]).toEqual([1, 0, 2]);
  });
});
