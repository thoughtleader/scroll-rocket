/**
 * The pad's stage: it makes the pad sequencer (core/pad.ts, the only source of truth) and draws what it says on the art
 * (RocketArt PadBack and friends, found by data-pad) with Web Animations of transform and opacity, finite, no frame loop. The
 * choreography is core/scene.ts's. It is in the host's static code, with no three.js, so the pad is up before the flight's chunk;
 * the flight is handed `host` and takes the state it finds.
 *
 * Two channels, as the parts divide: the vehicles (road, mount, truck, booster, the pad's ship) move only as a piece of pad work
 * does; the tower (mast, carriage, arms) tweens from wherever it is to what the state now asks, except in the works that drive it.
 * The work's two events (the load changes hands, the work is done) come from timers: the animations only draw.
 */
import { PAD_BOX } from '../RocketArt';
import type { PadAnchors } from '../anchors';
import type { PadMode, PadState, PadWork } from '../core/pad';
import { watchWear } from '../core/wear';
import { MAST_FULL, type Pose, REST, TOWER_KEYS, WORK, giveFor, restPose, towerTween, workPose } from '../core/scene';
import { type PadHost, createPadHost } from './padHost';

const FLY = '(min-width: 768px) and (hover: hover)', STILL = '(prefers-reduced-motion: reduce)';
/** 'fly' lifts off; 'static' shows the stack; 'compact' (the plain pill) the ship alone, as with no pad at all. */
const padMode = (): PadMode => (!matchMedia(FLY).matches ? 'compact' : matchMedia(STILL).matches ? 'static' : 'fly');

const TOWER_PARTS = ['mast', 'footing', 'carriage', 'beam', 'front'] as const;
const VEHICLE_PARTS = ['deck', 'mount', 'lintel', 'truck', 'bed', 'booster', 'halo', 'ship'] as const;
type Part = (typeof TOWER_PARTS)[number] | (typeof VEHICLE_PARTS)[number];

/** Something under way: `clock` ms into it at `t0`, running `speed` times as fast as written. */
type Run = { ms: number; clock: number; t0: number; speed: number; at: (ms: number) => Partial<Pose>; anims: Animation[] };
const FRAME = 1000 / 60;
const progress = (r: Run) => Math.min(r.ms, r.clock + (performance.now() - r.t0) * r.speed);

export type { PadAnchors };

export function createPadStage(pill: HTMLElement, anchors: PadAnchors) {
  const root = document.documentElement;
  const host: PadHost = createPadHost({ root, booster: true, mode: padMode() });
  const glyph = pill.querySelector<HTMLElement>(anchors.glyph);
  const els = Object.fromEntries(Array.from(pill.querySelectorAll<SVGSVGElement>('[data-pad]'), (e) => [e.dataset.pad as string, e])) as Partial<Record<Part, SVGElement | HTMLElement>>;
  // The box round the icon, which has no transform of its own: every part's move then runs off the main thread, so the load's busy page never parts them.
  els.ship = pill.querySelector<HTMLElement>(anchors.ship) ?? undefined;

  // This layout's lengths: px per unit, how far right of the pad the truck is out of sight, and what the arms give under a caught booster.
  let u = 0.589, off = 100, give = giveFor(u, 1);
  const measure = () => {
    if (!glyph) return;
    const scale = parseFloat(getComputedStyle(pill).getPropertyValue('--rocket-pad-scale')) || 0.86;
    u = ((glyph.offsetHeight || 20) / 29.2) * scale;
    const r = glyph.getBoundingClientRect();
    // seen from high up the whole pad is smaller, so the window's edge is more of its units away
    const far = parseFloat(pill.querySelector<HTMLElement>('.pad')?.style.scale || '1') || 1;
    off = (root.clientWidth - (r.left + r.width / 2) + 18) / (u * far);
    give = giveFor(u, far);
  };

  const move = (dx: number, dy: number, more = '') => `translate(${((dx / PAD_BOX.w) * 100).toFixed(3)}%, ${((dy / PAD_BOX.h) * 100).toFixed(3)}%)${more}`;
  const style = (part: Part, p: Pose): Record<string, string> => {
    const up = p.mast > 0.5 ? '1' : '0';
    switch (part) {
      case 'deck': return { transform: move((1 - p.deck) * off, 0), opacity: p.deck > 0 ? '1' : '0' };
      case 'mast': return { transform: move(0, MAST_FULL - p.mast), opacity: up };
      case 'footing': return { opacity: up };
      // the carriage rides the top of a mast that is still rising
      case 'carriage': return { transform: move(0, Math.max(p.arms, -1.02 - p.mast)), opacity: up };
      case 'beam': return { transform: move(0, p.arms, ` scaleX(${p.swing.toFixed(3)})`), opacity: p.mast > 0.5 && p.swing > 0.01 ? '1' : '0' };
      case 'front': return { transform: move(0, p.arms, ` scaleX(${p.swing.toFixed(3)})`), opacity: p.boosterHeld.toFixed(3) };
      case 'mount':
      case 'lintel': return { transform: move(0, 5.77 - p.mount), opacity: p.mount > 0 ? '1' : '0' };
      case 'truck':
      case 'bed': return { transform: move(p.truckX, 0), opacity: String(p.truckShown) };
      case 'booster':
      case 'halo': return { transform: move(p.boosterX, p.booster), opacity: String(p.boosterShown) };
      case 'ship': return { transform: `translate(${(p.shipX * u).toFixed(2)}px, ${((p.ship - REST) * u).toFixed(2)}px)` };
    }
  };

  let veh: Run | null = null, tow: Run | null = null, timers: number[] = [], handed = false;
  /** Where the tower's channel is going (or stands). */
  let goal = restPose(host.s);
  let delivery: { delay: number; ms: number } = { delay: 0, ms: WORK.delivery.ms };

  /** The pose on screen now. */
  const pose = (): Pose => ({ ...restPose(host.s), ...pick(goal, TOWER_KEYS), ...veh?.at(progress(veh)), ...tow?.at(progress(tow)) });
  const speed = (base: number) => base * host.s.rate * host.timeScale;
  let workBase = 1;

  const stopTimers = () => { for (const t of timers) clearTimeout(t); timers = []; };
  const stop = (r: Run | null) => { for (const a of r?.anims ?? []) a.cancel(); return null; };

  /** Draw the parts through `at`: the last frame is written as their style, the animation lies over it until it ends. */
  const play = (parts: readonly Part[], at: (ms: number) => Partial<Pose>, ms: number, clock: number, rate: number): Animation[] => {
    const n = Math.max(1, Math.ceil(ms / FRAME));
    const base = pose();
    const poses = Array.from({ length: n + 1 }, (_, i) => ({ ...base, ...at((ms * i) / n) }));
    const out: Animation[] = [];
    for (const part of parts) {
      const el = els[part];
      if (!el) continue;
      const frames = poses.map((p) => style(part, p));
      Object.assign(el.style, frames[n]);
      const first = JSON.stringify(frames[0]);
      if (!el.animate || frames.every((f) => JSON.stringify(f) === first)) continue;
      const a = el.animate(frames, { duration: ms, fill: 'backwards' });
      a.playbackRate = rate;
      a.currentTime = clock;
      out.push(a);
    }
    return out;
  };

  const paint = (parts: readonly Part[], p: Pose) => {
    for (const part of parts) {
      const el = els[part];
      if (el) Object.assign(el.style, style(part, p));
    }
  };
  const vehicles = (s: PadState) => paint(VEHICLE_PARTS, restPose(s));
  const held = (p: Pose) => pill.toggleAttribute('data-pad-held', p.shipHeld > 0);

  const arm = (work: PadWork) => {
    stopTimers();
    if (!veh) return;
    const run = veh, left = (to: number) => Math.max(0, (to - progress(run)) / run.speed);
    if (!handed) timers.push(window.setTimeout(() => { handed = true; host.send({ type: 'handover' }); }, left(WORK[work].hand)));
    timers.push(window.setTimeout(() => host.send({ type: 'workDone' }), left(WORK[work].ms)));
  };

  const startWork = (work: PadWork) => {
    measure();
    // The delivery leaves the tower to its own channel; the other two are the arms' work as much as the truck's.
    const own = work === 'delivery';
    const at = (ms: number): Partial<Pose> => {
      const p = workPose(work, ms, off, give);
      return own ? omit(p, TOWER_KEYS) : p;
    };
    if (!own) tow = stop(tow);
    const delay = own ? delivery.delay : 0;
    workBase = own ? WORK.delivery.ms / delivery.ms : 1;
    handed = false;
    const rate = speed(workBase), ms = WORK[work].ms, clock = -delay * workBase;
    veh = { ms, clock, t0: performance.now(), speed: rate, at, anims: play(own ? VEHICLE_PARTS : [...VEHICLE_PARTS, ...TOWER_PARTS], at, ms, clock, rate) };
    if (!own) held(workPose(work, 0, off));
    arm(work);
  };

  const startTower = (to: Pose) => {
    const from = pose(), tw = towerTween(from, to);
    tow = stop(tow);
    goal = to;
    held(to);
    if (!tw.ms) { paint(TOWER_PARTS, to); return; }
    const rate = speed(1);
    const at = (ms: number): Partial<Pose> => tw.at(ms);
    const run: Run = { ms: tw.ms, clock: 0, t0: performance.now(), speed: rate, at, anims: [] };
    run.anims = play(TOWER_PARTS, at, tw.ms, 0, rate);
    tow = run;
  };

  /** Everything where the state says, at once. */
  const settle = () => {
    stopTimers();
    veh = stop(veh);
    tow = stop(tow);
    const s = host.s, p = restPose(s);
    goal = p;
    if (s.mode === 'compact') {
      for (const el of Object.values(els)) el?.removeAttribute('style');
      pill.removeAttribute('data-pad-held');
      return;
    }
    measure();
    held(p);
    paint([...VEHICLE_PARTS, ...TOWER_PARTS], p);
  };

  const unwatch = host.watch((s, was) => {
    if (s.mode === 'compact' || s.snaps !== was.snaps || s.mode !== was.mode) { settle(); return; }
    if (s.work !== was.work) {
      if (s.work) startWork(s.work);
      else {
        const from = pose();
        stopTimers();
        veh = stop(veh);
        // (the tower starts from where the work left it)
        goal = from;
        vehicles(s);
      }
    } else if (veh && s.work) {
      if (s.rate !== was.rate) {
        veh.clock = progress(veh); veh.t0 = performance.now(); veh.speed = speed(workBase);
        for (const a of veh.anims) a.updatePlaybackRate(veh.speed);
        arm(s.work);
      }
      held(restPose(s));
    }
    if (tow && s.rate !== was.rate) {
      tow.clock = progress(tow); tow.t0 = performance.now(); tow.speed = speed(1);
      for (const a of tow.anims) a.updatePlaybackRate(tow.speed);
    }
    if (!s.work || s.work === 'delivery') {
      const to = restPose(s);
      if (TOWER_KEYS.some((k) => Math.abs(to[k] - goal[k]) > 0.01)) startTower(to);
    }
    if (!s.work) vehicles(s);
  });

  const fly = matchMedia(FLY), still = matchMedia(STILL);
  const onMode = () => host.send({ type: 'mode', mode: padMode() });
  fly.addEventListener('change', onMode);
  still.addEventListener('change', onMode);
  // Before the flight is up nothing else brings the pad home: the pill pressed, the tab hidden.
  const onClick = () => { if (host.s.work === 'delivery') host.send({ type: 'snap' }); };
  const onHidden = () => { if (document.hidden && host.s.ship !== 'flight' && host.s.ship !== 'landing') host.send({ type: 'snap' }); };
  pill.addEventListener('click', onClick);
  // A scroll while the load is still coming in, perhaps before the flight is up: the delivery hurries and the launch waits its turn.
  const onScroll = () => { if (scrollY > 0 && host.s.work === 'delivery') host.send({ type: 'launchWanted' }); };
  addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', onHidden);
  watchWear(host, root);
  settle();

  return {
    host,
    /** The load: the truck brings the stack in, `delay` ms from now, the whole of it in `ms`. False where nothing is driven in. */
    deliver(timing: { delay: number; ms: number }) {
      if (host.s.mode !== 'fly') return false;
      delivery = timing;
      host.send({ type: 'work', work: 'delivery' });
      return true;
    },
    dispose() {
      unwatch();
      fly.removeEventListener('change', onMode);
      still.removeEventListener('change', onMode);
      pill.removeEventListener('click', onClick);
      removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onHidden);
      stopTimers();
      veh = stop(veh);
      tow = stop(tow);
      for (const el of Object.values(els)) el?.removeAttribute('style');
      pill.removeAttribute('data-pad-held');
      host.dispose();
    },
  };
}
export type PadStage = ReturnType<typeof createPadStage>;

function pick<K extends keyof Pose>(p: Pose, keys: readonly K[]): Pick<Pose, K> {
  return Object.fromEntries(keys.map((k) => [k, p[k]])) as Pick<Pose, K>;
}
function omit(p: Pose, keys: readonly (keyof Pose)[]): Partial<Pose> {
  return Object.fromEntries(Object.entries(p).filter(([k]) => !keys.includes(k as keyof Pose)));
}
