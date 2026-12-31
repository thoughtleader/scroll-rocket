// The gear's jobs run frame by frame on a ship standing beside a planet, with a real swarm: what each job does from the hatch opening to its closing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Group, Quaternion, Vector3 } from 'three';
import { createRocketParts, type PartsCtx } from '../src/rocketParts3d';
import { createSwarm, launch, stepSwarm } from '../src/core/swarm';
import { gear } from '../src/core/state';

type St = { reduced: boolean; kind: number; stage: number; hatchK: number; depK: number; workT: number; job: number; look: boolean; lookK: number; dishSat: number; slewT: number; goneT: number; homeK: number; relayJob: boolean; relayT0: number; relayA: number; relayB: number; lampWhite: number; pulse: number;
  tripOn: boolean; tripSeek: boolean; tripMoon: number; tripMs: number; tripWait: number; armMode: string; armSat: number; scar: number; probe: string; p: number[]; salvage: { side: number; miss: boolean; t: number; quit: number; held: number; head: number; at: number[]; speed: number }; did: number; panel: number };

/** A ship standing in clear view beside a planet with two moons, its gear free to come out, and a swarm for it to work on. Time is the test's. `grow`: how much larger it is drawn each second (it comes nearer the eye). */
function rig(a = -20, grow = 0) {
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const u = () => ({ value: new Vector3(-1, 0.3, 0.5).normalize() });
  const parts = createRocketParts({ common: '', U: { uL: u() }, RU: {}, pal: { ink: [0, 0, 0], paper: [1, 1, 1], muted: [0.5, 0.5, 0.5], accent: [1, 0, 0.4] } as never, pivotY: 14.6 });
  const rocket = new Group(), spin = new Group(); spin.add(parts.spinParts); rocket.add(spin, parts.attached);
  const camD = 1300, left = 0, cw = 900, ch = 600, R = 46, rz = 30, fz = camD / (camD - rz), Z = new Vector3(0, 0, 1), w = new Vector3();
  const pf = { cx: 620, cy: 300, Rw: R, zp: 0, camD, moons: [{ x: -200, y: -70, z: 25, r: 6 }, { x: 120, y: 110, z: -30, r: 5 }], moonsOn: true, gather: 0 };
  const rf = { x: 480, y: 300, a, park: true, show: true, wear: 0, vx: 0, vy: 0, fo: 0, zf: 1, shade: 1, tilt: 0, roll: 0, u: 1.5, t: 0 };
  const sw = createSwarm(() => 0.5); sw.r = R;
  const quat = new Quaternion();
  const c = { rf, pf, quat, spinRoll: 0, X: 0, Y: 0, rz, fz, scale: 1.5 / fz, left, cw, ch, camD, rocket, sats: sw, cargo: 0, stowReq: false,
    toWorld: (px: number, py: number, z: number) => { const f = camD / (camD - z); return w.set((px - pf.cx) / f, -(py - pf.cy) / f, z); }, toScreen: () => ({ x: 0, y: 0 }) } as unknown as PartsCtx & { stowReq: boolean; cargo: number };
  const place = () => { c.scale *= 1 + grow / 60; quat.setFromAxisAngle(Z, (-rf.a * Math.PI) / 180); c.X = (rf.x - pf.cx) / fz; c.Y = -(rf.y - pf.cy) / fz; rocket.position.set(0, 0, rz); rocket.scale.setScalar(c.scale); rocket.quaternion.copy(quat); };
  const st = () => parts.debug.state() as unknown as St;
  /** Frames of 1/60 s for `ms`, the swarm going round meanwhile; `each` after every one; stops early when it says so. */
  const step = (ms: number, each?: (s: St) => boolean | void) => { for (let i = 0; i < ms / (1000 / 60); i++) { now += 1000 / 60; stepSwarm(sw, 1 / 60, R); place(); parts.update(c); if (each && each(st())) return true; } return false; };
  Object.assign(gear, { ask: 0, did: 0, jobs: 1, miss: 30, force: 0, staged: false, fate: 0, lit: -1, white: 0 }); gear.panel.on = 0; gear.panel.i = -1;
  parts.debug.forcePark = true; parts.debug.force = -1;
  place(); parts.update(c); step(3000);
  return { parts, c, rf, pf, sw, st, step, R };
}
/** Satellites out on one orbit, a few seconds apart, and well out of the hatch. */
const train = (r: ReturnType<typeof rig>, n = 3, lie = { far: 3.2, inc: 20, ax: 10, th: 2.6 }) => {
  for (let i = 0; i < n; i++) { launch(r.sw, { ...lie }, { x: r.rf.x - r.pf.cx, y: r.rf.y - r.pf.cy, z: 30 }, r.R, 0); r.step(1900); }
  r.step(2500);
};

const over = (s: St) => s.stage === 0 && (s.workT > 0 || s.salvage.t > 0);

describe('the gear at its jobs, frame by frame', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('the dish takes up a satellite passing in view, follows it, lets it go and comes home; with the jobs off it looks at none', () => {
    const r = rig(); train(r);
    gear.force = 1; r.parts.debug.force = 0;
    let took = -1, let_go = -1;
    expect(r.step(40000, (s) => { if (s.dishSat >= 0 && took < 0) took = s.workT; if (s.goneT >= 0 && let_go < 0) let_go = s.workT; return over(s); })).toBe(true);
    expect(took).toBeGreaterThanOrEqual(0); expect(took).toBeLessThan(5.1);
    expect(let_go).toBeGreaterThan(took + 1);
    const off = rig(); train(off);
    gear.jobs = 0; gear.force = 1; off.parts.debug.force = 0;
    let any = false;
    expect(off.step(40000, (s) => { any ||= s.dishSat >= 0; return over(s); })).toBe(true);
    expect(any).toBe(false);
  });

  it('with motion reduced the gear has no jobs: the dish takes up no satellite and a relay that is asked for is not begun', () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }) });
    const r = rig(); train(r);
    gear.ask = 1; gear.force = 1; r.parts.debug.force = 0;
    let any = false;
    r.step(30000, (s) => { any ||= s.dishSat >= 0 || s.relayJob || s.lampWhite > 0 || s.pulse > 0 || gear.white > 0; return over(s); });
    expect(any).toBe(false); expect(gear.ask).toBe(1); expect(r.st().reduced).toBe(true);
  });

  it('a relay goes horn, first satellite, second satellite, porthole, one light at a time, and the dish stays out until the last is dark', () => {
    const r = rig(); train(r);
    gear.ask = 1; r.parts.debug.force = 0;
    const order: string[] = [];
    let two = false, cut = false;
    expect(r.step(60000, (s) => {
      const on = [s.lampWhite > 0.3 ? 'horn' : '', gear.white > 0.3 ? (gear.lit === s.relayA ? 'first' : gear.lit === s.relayB ? 'second' : 'other') : '', s.pulse > 0.3 ? 'porthole' : ''].filter(Boolean);
      two ||= on.length > 1;
      if (on.length && order[order.length - 1] !== on[0]) order.push(on[0]);
      cut ||= s.stage > 3 && (s.lampWhite > 0 || gear.white > 0 || s.pulse > 0);
      return over(s);
    })).toBe(true);
    expect(order).toEqual(['horn', 'first', 'second', 'porthole']);
    expect(two).toBe(false); expect(cut).toBe(false);
    expect(gear.did).toBe(1); expect(gear.lit).toBe(-1);
  });

  it('a relay is not begun with one satellite out', () => {
    const r = rig(); train(r, 1);
    gear.ask = 1; r.parts.debug.force = 0;
    r.step(8000);
    // (the ship's own turn with its gear may come meanwhile; what was asked is not taken up)
    expect(r.st().relayJob).toBe(false); expect(r.st().job).toBe(0); expect(gear.ask).toBe(1);
  });

  it('the arm looks over a wear mark on a worn hull, and reaches as it always did on a clean one', () => {
    const worn = rig(); worn.rf.wear = 3;
    gear.force = 3; worn.parts.debug.force = 0;
    let mode = '', mark = -1;
    expect(worn.step(40000, (s) => { if (s.stage === 3) { mode = s.armMode; mark = s.scar; } return over(s); })).toBe(true);
    expect(mode).toBe('look'); expect(mark).toBeGreaterThanOrEqual(0);
    const clean = rig();
    gear.force = 3; clean.parts.debug.force = 0;
    clean.step(6000);
    expect(clean.st().armMode).not.toBe('look'); expect(clean.st().scar).toBe(-1);
  });

  it('the probe goes to a moon within its reach, stands beside it and docks again; with none near it roams as it always did', () => {
    const r = rig();
    gear.force = 2; r.parts.debug.force = 0;
    const cradle = [0, 0];
    let far = 0, moon = -1, docked = false;
    expect(r.step(60000, (s) => {
      if (s.tripOn) { if (moon < 0) { moon = s.tripMoon; cradle[0] = s.p[0]; cradle[1] = s.p[1]; } far = Math.max(far, Math.hypot(s.p[0] - cradle[0], s.p[1] - cradle[1])); }
      else if (moon >= 0 && s.stage === 3) docked ||= s.probe === 'cradle';
      return over(s);
    })).toBe(true);
    expect(moon).toBe(0); expect(far).toBeGreaterThan(20); expect(far).toBeLessThan(110); expect(docked).toBe(true);
    const lone = rig(); lone.pf.moons[0].x = -520; lone.pf.moons[1].x = 520;
    gear.force = 2; lone.parts.debug.force = 0;
    lone.step(6000);
    expect(lone.st().tripOn).toBe(false);
  });

  it('a moon that goes round: the probe waits in its raised cradle for one that will stay in view, and goes its own round when none comes; to one that stays, it goes', () => {
    // (one moon, 100 px out, round the planet's middle in the plane of the eye's line: `at` is its angle past the planet's left limb, going behind, when the probe is ready)
    const run = (w: number, at: number) => {
      const r = rig(); r.pf.moons.length = 1;
      const m = r.pf.moons[0];
      gear.force = 2; r.parts.debug.force = 0;
      let t = -1, waited = 0, went = false, roamed = false, docked = false, back = false;
      r.step(60000, (s) => {
        if (s.stage >= 2 && t < 0) t = 0; else if (t >= 0) t += 1 / 60;
        const th = at + w * (Math.max(t, 0) - 2.2);
        m.x = -100 * Math.cos(th); m.y = 0; m.z = -100 * Math.sin(th);
        if (s.tripSeek) { waited += 1 / 60; expect(s.probe).toBe('cradle'); }
        went ||= s.tripOn; roamed ||= s.probe === 'free' && !s.tripOn && !went;
        back ||= went && s.probe === 'recall'; docked ||= went && !s.tripOn && s.probe === 'cradle';
        return roamed || docked || back || over(s);
      });
      return { waited, went, roamed, docked, back };
    };
    // (two seconds from being hidden behind the planet, and then on the far side, out of reach: never one to set out for)
    const none = run(0.5, 0);
    expect(none.went).toBe(false); expect(none.roamed).toBe(true); expect(none.waited).toBeGreaterThan(5.5); expect(none.waited).toBeLessThan(6.5);
    // (coming round the front, in view for five seconds yet: it is gone to as it goes, stood beside, and left for the cradle)
    const one = run(0.4, -1.1);
    expect(one.went).toBe(true); expect(one.back).toBe(false); expect(one.docked).toBe(true); expect(one.waited).toBeLessThan(3);
  });

  /** A staged panel and the gear asked to go after it, as the flight asks. What became of it. */
  const salvageRun = (fate: 1 | 2, stowAt = -1, grow = 0) => {
    const r = rig(-20, grow);
    Object.assign(gear.panel, { on: 1, i: 0, turn: 0.6, rate: 1.1, size: 1, roll: 0 }); gear.staged = true; gear.fate = fate; gear.ask = 2; r.parts.debug.force = 0;
    const got = { held: [] as number[], back: null as null | { v: number }, end: 0, quitAt: -1, most: 0 };
    let t = 0;
    const ok = r.step(40000, (s) => {
      const v = s.salvage, gp = gear.panel;
      t += 1 / 60;
      if (stowAt >= 0 && v.t >= stowAt) { r.c.stowReq = true; if (got.quitAt < 0) got.quitAt = t; }
      if (got.held[got.held.length - 1] !== v.held) got.held.push(v.held);
      if (v.held === 1 || v.held === 3) got.most = Math.max(got.most, v.speed);
      if (gp.on === 3) { got.back = { v: Math.hypot(gp.vx, gp.vy, gp.vz) }; gp.on = 0; }
      return over(s);
    });
    got.end = t;
    return { ok, got, did: gear.did, panel: gear.panel.on, head: r.st().salvage.head };
  };

  it('a panel that comes by is caught, carried in over the hatch and let go into the bay, and the ship is straight again', () => {
    const { ok, got, did, panel, head } = salvageRun(1);
    expect(ok).toBe(true);
    expect(got.held).toEqual([0, 1, 3]);
    expect(did).toBe(1); expect(panel).toBe(0); expect(got.back).toBeNull(); expect(head).toBe(0);
    // (nothing zips: the carried panel never goes faster than a few of its own lengths a second)
    expect(got.most).toBeLessThan(45);
  });

  it('a panel just out of reach is closed on and missed: it goes on its way, a piece of the swarm again', () => {
    const { ok, got, did, panel } = salvageRun(2);
    expect(ok).toBe(true);
    expect(got.held).toEqual([0, 2]);
    expect(did).toBe(2); expect(panel).toBe(0);
    expect(got.back).not.toBeNull(); expect(got.back!.v).toBeGreaterThan(1); expect(got.back!.v).toBeLessThan(20);
  });

  it('a ship that is drawn a quarter larger by the time the claw closes (it has come nearer the eye) still catches the one and misses the other', () => {
    expect(salvageRun(1, -1, 0.05).got.held).toEqual([0, 1, 3]);
    expect(salvageRun(2, -1, 0.05).got.held).toEqual([0, 2]);
  });

  it('a panel of a wreck that the flight offers, drifting slowly near the ship, is followed a moment and then brought to the claw on a slow curve', () => {
    const r = rig();
    // (the ship's own turn with its gear comes first in a park, and is over)
    gear.force = 1; r.parts.debug.force = 0;
    expect(r.step(40000, over)).toBe(true);
    // (30 px or so behind the place the claw will close, going the ship's way at a few px a second: the flight writes its place each frame while it is offered)
    Object.assign(gear.panel, { on: 1, i: 0, x: -193, y: 30, z: 35, turn: 0.6, rate: 1.1, size: 1, roll: 0 }); gear.fate = 1; gear.ask = 2;
    r.step(100);
    const held: number[] = [];
    let most = 0, jump = 0, was: number[] | null = null, began = false;
    expect(r.step(40000, (s) => {
      const gp = gear.panel, v = s.salvage;
      if (gp.on === 1) { gp.x -= 1.4 / 60; gp.y -= 3.8 / 60; }
      began ||= s.stage > 0 && s.armMode === 'salvage';
      if (!began) return false;
      if (held[held.length - 1] !== v.held) held.push(v.held);
      if (gp.on === 2 && v.held === 0) { most = Math.max(most, v.speed); if (was) jump = Math.max(jump, Math.hypot(v.at[0] - was[0], v.at[1] - was[1], v.at[2] - was[2])); was = [...v.at]; }
      return over(s);
    })).toBe(true);
    expect(held).toEqual([0, 1, 3]); expect(gear.did).toBe(1);
    // (it is never hurried and never jumps: under 20 px a second, and no frame moves it a px)
    expect(most).toBeLessThan(20); expect(jump).toBeLessThan(1);
  });

  it('a ship called home gives the salvage up at once: the panel is let go where it is, also out of the claw, and all is put away quickly', () => {
    for (const at of [3.2, 4.8]) {
      const { ok, got, did, panel } = salvageRun(1, at);
      expect(ok).toBe(true);
      expect(got.back).not.toBeNull(); expect(did).toBe(2); expect(panel).toBe(0);
      expect(got.end - got.quitAt).toBeLessThan(1.6);
    }
  });
});
