import { describe, expect, it } from 'vitest';
import { callsHome, createGeometry, drawnUnder } from '../src/core/geometry';
import { HURRY, type PadEvent, type PadState, goAround, initialPad, mayLaunch, padStep } from '../src/core/pad';
import { createShip, createWorld } from '../src/core/state';

/** What a visitor does in the middle of something: a scroll as the ship is caught, a press on a satellite, the pointer coming to the button. */
const run = (s: PadState, ...events: PadEvent[]) => events.reduce(padStep, s);

describe('a scroll once the arms have the ship', () => {
  const down = () => run(initialPad({ booster: true }), { type: 'ignition' }, { type: 'staged', to: 'barge' }, { type: 'boosterLanded' }, { type: 'landBegin' }, { type: 'armsReach' }, { type: 'touchdown' });

  it('is remembered, and sends the stack off on the booster brought in', () => {
    const held = run(down(), { type: 'launchWanted' });
    // nothing is queued while it is still coming down, nor by the event that parks it (the flight sends that one from inside a frame)
    expect(held).toMatchObject({ launchHeld: true, launchQueued: false });
    const parked = run(held, { type: 'home', stowMs: 600 });
    expect(parked).toMatchObject({ work: 'restack', stacked: false, rate: HURRY, launchQueued: false });
    expect(mayLaunch(parked)).toBe(false);
    const restacked = run(parked, { type: 'handover' });
    expect(restacked).toMatchObject({ launchQueued: true, launchHeld: false, stacked: true });
    expect(mayLaunch(run(restacked, { type: 'workDone' }))).toBe(true);
  });

  it('is kept through the touchdown that follows the catch', () => {
    const caught = run(initialPad({ booster: true }), { type: 'ignition' }, { type: 'staged', to: 'barge' }, { type: 'boosterLanded' }, { type: 'landBegin' }, { type: 'armsReach' });
    expect(caught.tower).toBe('caught');
    expect(run(caught, { type: 'launchWanted' }, { type: 'touchdown' }, { type: 'home', stowMs: 600 })).toMatchObject({ work: 'restack', rate: HURRY, launchHeld: true });
  });

  it('is forgotten when the pad is snapped home', () => {
    expect(run(down(), { type: 'launchWanted' }, { type: 'snap' })).toMatchObject({ launchHeld: false, launchQueued: false });
  });

  it('never lifts a ship off a booster-equipped pad without its booster', () => {
    const booster = initialPad({ booster: true }), bare = initialPad();
    expect(goAround(booster, 0, true)).toBe('wait');
    expect(goAround(booster, 200, false)).toBe('climb');
    // without a booster nothing changes
    expect(goAround(bare, 0, true)).toBe('liftoff');
    expect(goAround(bare, 200, true)).toBe('climb');
  });
});

describe('a press on a satellite', () => {
  const seen = [{ x: 100, y: 100, on: true }, { x: 108, y: 100, on: true }, { x: 300, y: 300, on: false }];

  it('takes the nearest one drawn within reach', () => {
    expect(drawnUnder(seen, 106, 100, 11, () => true)).toBe(1);
    expect(drawnUnder(seen, 106, 100, 11, (i) => i !== 1)).toBe(0);
  });

  it('takes nothing that is not drawn there, or out of reach', () => {
    expect(drawnUnder(seen, 300, 300, 11, () => true)).toBe(-1);
    expect(drawnUnder(seen, 140, 100, 11, () => true)).toBe(-1);
  });
});

describe('the pointer coming to the button', () => {
  it('measures to the button as it is, its bottom too', () => {
    const world = createWorld(800, 1280, 4000), sky = { on: false, left: 1280, moonN: 0, stow: { busy: false, req: false } } as unknown as Parameters<typeof createGeometry>[0]['sky'];
    // the rocket's glyph sits high in the button, so the bottom cannot be had by reflecting the top about it
    world.dims.pad = { x: 1210, y: 752, g: 20, ok: true };
    world.dims.pill = { l: 1190, t: 743, r: 1260, b: 779, ok: true };
    const { pillDist } = createGeometry({ ship: createShip(), world, sky });
    expect(pillDist(1240, 763)).toBe(0);
    expect(pillDist(1240, 790)).toBe(11);
  });

  it('calls the ship home on coming onto the button, whatever is near', () => {
    expect(callsHome(0, 30, 150, true, false)).toBe(true);
    expect(callsHome(0, 30, 150, false, true)).toBe(true);
    // resting on it is not coming onto it
    expect(callsHome(0, 0, 150, false, false)).toBe(false);
  });

  it('short of the button keeps clear of the planet', () => {
    expect(callsHome(40, 60, 150, false, false)).toBe(true);
    expect(callsHome(40, 60, 150, true, false)).toBe(false);
  });
});
