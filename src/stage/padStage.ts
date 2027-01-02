/// <reference path="../env.d.ts" />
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
import { type PadMode, type PadState, type PadWork, workSpeed } from '../core/pad';
import { clamp } from '../core/math';
import { DEFAULTS, flyMedia } from '../core/tune';
import { watchWear } from '../core/wear';
import { MAST_FULL, type Pose, REST, TOWER_KEYS, TYRES, UMBILICAL, WORK, countLeft, giveFor, hoseAt, restPose, towerTween, tyreSpread, workPose, workSpan } from '../core/scene';
import { orGrounded } from '../grounded';
import { type PadHost, createPadHost } from './padHost';

const FLY = '(min-width: 768px) and (hover: hover)', STILL = '(prefers-reduced-motion: reduce)';
/** 'fly' lifts off; 'static' (reduced motion, or the rocket grounded) shows the stack; 'compact' (the plain pill) the ship alone, as with no pad at all. */
const padMode = (fly: MediaQueryList): PadMode => (!fly.matches ? 'compact' : orGrounded(matchMedia(STILL)).matches ? 'static' : 'fly');

const TOWER_PARTS = ['mast', 'footing', 'carriage', 'beam', 'front', 'umbilical'] as const;
/** The truck's wheels, left to right: each widens under the load about its own middle (they are inside the truck's part and go where it goes). */
const TYRE_PARTS = ['tyre0', 'tyre1', 'tyre2', 'tyre3', 'tyre4'] as const;
const VEHICLE_PARTS = ['deck', 'mount', 'lintel', 'truck', 'bed', 'booster', 'halo', 'ship', ...TYRE_PARTS] as const;
type Part = (typeof TOWER_PARTS)[number] | (typeof VEHICLE_PARTS)[number];

/** Something under way: `clock` ms into it at `t0`, running `speed` times as fast as written. */
type Run = { ms: number; clock: number; t0: number; speed: number; at: (ms: number) => Partial<Pose>; anims: Animation[] };
const FRAME = 1000 / 60;
const progress = (r: Run) => Math.min(r.ms, r.clock + (performance.now() - r.t0) * r.speed);

export type { PadAnchors };

export function createPadStage(pill: HTMLElement, anchors: PadAnchors) {
  const root = document.documentElement;
  // (FLY with the page's own limit in the place of its 768 px, --rocket-minw; made first, so the mark the stylesheet asks for is there before the pad is drawn)
  const fly = flyMedia(FLY);
  const host: PadHost = createPadHost({ root, booster: true, mode: padMode(fly) });
  const glyph = pill.querySelector<HTMLElement>(anchors.glyph);
  const els = Object.fromEntries(Array.from(pill.querySelectorAll<SVGSVGElement>('[data-pad]'), (e) => [e.dataset.pad as string, e])) as Partial<Record<Part, SVGElement | HTMLElement>>;
  // The box round the icon, which has no transform of its own: every part's move then runs off the main thread, so the load's busy page never parts them.
  els.ship = pill.querySelector<HTMLElement>(anchors.ship) ?? undefined;

  // This layout's lengths: px per unit, how far right of the pad the truck is out of sight, and what the arms give under a caught booster.
  let u = 0.589, off = 100, give = giveFor(u, 1);
  /** How far the tyres spread under the booster (the --rocket-truck-load tune: 1 as shipped, 0 not at all; more than 1.2 and neighbours would touch). */
  let load: number = DEFAULTS.truckLoad;
  /** How unhurried the truck that brings a booster in under a caught ship is (the --rocket-truck-pace tune: 1 the short visit, 2 as shipped). */
  let pace: number = DEFAULTS.truckPace;
  const measure = () => {
    if (!glyph) return;
    const cs = getComputedStyle(pill), tuned = parseFloat(cs.getPropertyValue('--rocket-truck-load')), paced = parseFloat(cs.getPropertyValue('--rocket-truck-pace'));
    const scale = parseFloat(cs.getPropertyValue('--rocket-pad-scale')) || 0.86;
    load = clamp(Number.isFinite(tuned) ? tuned : DEFAULTS.truckLoad, 0, 1.2);
    pace = clamp(Number.isFinite(paced) ? paced : DEFAULTS.truckPace, 1, 3);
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
      // the hose turns and folds about its pin on the mast (the stylesheet puts the origin there)
      case 'umbilical': { const h = hoseAt(p.hose); return { transform: move(0, MAST_FULL - p.mast, ` rotate(${h.deg.toFixed(2)}deg) scale(${h.sx.toFixed(3)}, ${h.sy.toFixed(3)})`), opacity: up }; }
      case 'mount':
      case 'lintel': return { transform: move(0, 5.77 - p.mount), opacity: p.mount > 0 ? '1' : '0' };
      case 'truck':
      case 'bed': return { transform: move(p.truckX, 0), opacity: String(p.truckShown) };
      case 'booster':
      case 'halo': return { transform: move(p.boosterX, p.booster), opacity: String(p.boosterShown) };
      case 'ship': return { transform: `translate(${(p.shipX * u).toFixed(2)}px, ${((p.ship - REST) * u).toFixed(2)}px)` };
      // wider only: its height and its place on the road are kept
      default: return { transform: `scaleX(${(1 + TYRES.share[TYRE_PARTS.indexOf(part)]! * p.tyres * load).toFixed(3)})` };
    }
  };

  let veh: Run | null = null, tow: Run | null = null, timers: number[] = [], handed = false;
  /**
   * The hose lets go a moment before the engines light. The sequencer does not say when that is, so the stage times it from what it is told:
   * the pre-launch beat's own end, or the count's (core/scene countLeft). `letGo` holds from then until the launch has gone or is called off.
   */
  let letGo = false, hoseTimer = 0, preWall = 0;
  const rest = (s: PadState): Pose => { const p = restPose(s); return letGo ? { ...p, hose: 1 } : p; };
  /** Where the tower's channel is going (or stands). */
  let goal = restPose(host.s);
  let delivery: { delay: number; ms: number } = { delay: 0, ms: WORK.delivery.ms };

  /** The pose on screen now. */
  const pose = (): Pose => ({ ...restPose(host.s), ...pick(goal, TOWER_KEYS), ...veh?.at(progress(veh)), ...tow?.at(progress(tow)) });
  // (a piece of work written `slow` times as long as a waiting ship can afford is that much faster again once one waits: core/pad workSpeed)
  const speed = (base: number, slow = 1) => base * workSpeed(host.s.rate, slow) * host.timeScale;
  let workBase = 1, workPace = 1;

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
    const span = workSpan(work, workPace);
    if (!handed) timers.push(window.setTimeout(() => { handed = true; host.send({ type: 'handover' }); }, left(span.hand)));
    timers.push(window.setTimeout(() => host.send({ type: 'workDone' }), left(span.ms)));
  };

  const startWork = (work: PadWork) => {
    measure();
    // The delivery leaves the tower to its own channel; the other two are the arms' work as much as the truck's.
    const own = work === 'delivery';
    // Only the restack has a pace of its own: the delivery is timed by the page's load, and the truck that collects a caught booster works out of sight.
    workPace = work === 'restack' ? pace : 1;
    const at = (ms: number): Partial<Pose> => {
      const p = workPose(work, ms, off, give, workPace);
      return own ? omit(p, TOWER_KEYS) : p;
    };
    if (!own) tow = stop(tow);
    // A stack is on its way in where none stands: the hose is folded already, not seen letting go of nothing.
    if (own && goal.hose !== 1) { goal = { ...goal, hose: 1 }; paint(['umbilical'], pose()); }
    const delay = own ? delivery.delay : 0;
    workBase = own ? WORK.delivery.ms / delivery.ms : 1;
    handed = false;
    const rate = speed(workBase, workPace), ms = workSpan(work, workPace).ms, clock = -delay * workBase;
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

  /** The tower's channel goes to what the state (and the hose's own clock) now asks, unless a piece of work is driving it. */
  const retarget = (s: PadState) => {
    if (s.work && s.work !== 'delivery') return;
    const to = rest(s);
    if (TOWER_KEYS.some((k) => Math.abs(to[k] - goal[k]) > 0.01)) startTower(to);
  };
  const hoseOff = () => { if (hoseTimer) { clearTimeout(hoseTimer); hoseTimer = 0; } };
  const hoseGo = (inMs: number) => {
    hoseOff();
    if (letGo) return;
    const go = () => { hoseTimer = 0; letGo = true; retarget(host.s); };
    if (inMs <= 0) letGo = true; // (the caller retargets)
    else if (Number.isFinite(inMs)) hoseTimer = window.setTimeout(go, inMs);
  };
  const tuned = (name: string, d: number) => { const v = parseFloat(getComputedStyle(root).getPropertyValue(name)); return Number.isFinite(v) ? v : d; };
  /** A launch is on its way to a stack that stands whole: when must the hose let go? */
  const hoseWatch = (s: PadState, was: PadState) => {
    const due = s.ship === 'pad' && s.stacked && s.work === null && (!!s.pre || s.tower === 'ready');
    if (!due) { hoseOff(); letGo = false; return; }
    const now = performance.now(), k = host.timeScale;
    if (s.pre && s.pre !== was.pre) {
      // the beat: its end is known, and only ever comes sooner (fast scrolling)
      if (!was.pre) preWall = now;
      hoseGo(preWall + (s.pre.go - s.pre.t0 - UMBILICAL.lead) / k - now);
    } else if (!s.pre && was.tower === 'off') {
      // the count: this is the frame the tower was stood up under the numbers
      hoseGo((countLeft(Math.max(100, tuned('--rocket-count-t', DEFAULTS.countT)), tuned('--rocket-tower-dur', DEFAULTS.towerDur)) - UMBILICAL.lead - UMBILICAL.frame) / k);
    }
  };

  /** Everything where the state says, at once. */
  const settle = () => {
    stopTimers();
    hoseOff(); letGo = false;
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
    hoseWatch(s, was);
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
        veh.clock = progress(veh); veh.t0 = performance.now(); veh.speed = speed(workBase, workPace);
        for (const a of veh.anims) a.updatePlaybackRate(veh.speed);
        arm(s.work);
      }
      held(restPose(s));
    }
    if (tow && s.rate !== was.rate) {
      tow.clock = progress(tow); tow.t0 = performance.now(); tow.speed = speed(1);
      for (const a of tow.anims) a.updatePlaybackRate(tow.speed);
    }
    retarget(s);
    if (!s.work) vehicles(s);
  });

  const still = orGrounded(matchMedia(STILL));
  const onMode = () => host.send({ type: 'mode', mode: padMode(fly) });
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
  const stopWear = watchWear(host, root);
  settle();
  // Dev checks: let the hose go (or put it back) by hand, and read where it is.
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __umbilical?: unknown }).__umbilical = {
    go: () => { hoseOff(); letGo = true; retarget(host.s); }, back: () => { hoseOff(); letGo = false; retarget(host.s); }, at: () => pose().hose,
  };
  // Dev checks only: the truck stands at the pad for a moment and its tyres take the load again, `gain` times as far and `slow` times as long.
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __truck?: { load(gain?: number, slow?: number): void } }).__truck = {
    load: (gain = 1, slow = 1) => {
      measure();
      const ms = 700 * slow, n = Math.ceil(ms / FRAME), shown = { ...restPose(host.s), truckShown: 1, deck: 1 };
      for (const part of ['deck', 'truck', 'bed'] as const) els[part]?.animate([style(part, shown), style(part, shown)], { duration: ms });
      TYRE_PARTS.forEach((part, i) => els[part]?.animate(Array.from({ length: n + 1 }, (_, f) => ({ transform: `scaleX(${(1 + TYRES.share[i]! * tyreSpread((ms * f) / n / slow - 150) * gain * load).toFixed(3)})` })), { duration: ms }));
    },
  };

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
      hoseOff();
      stopWear();
      delete (window as unknown as { __umbilical?: unknown }).__umbilical;
      delete (window as unknown as { __truck?: unknown }).__truck;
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
