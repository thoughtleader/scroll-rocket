/**
 * The pad crew: now and then, while the full stack stands parked, a tiny figure in a hard hat walks in from the window's right edge along
 * the truck's road, does one of three jobs, and walks off: it looks up at the booster and taps it; it stops a step short, turns to the reader
 * and waves; or it crouches at the booster's foot, checks it, steps back and points up at the ship. A reader back in the tab after a while away is greeted
 * with the wave. A countdown or a launch sends it running; nothing waits for it. Its own svg over the pad's box, moved by finite Web
 * Animations (no frame loop), made here so none of it is in the first load.
 */
import { PAD_BOX } from '../RocketArt';
import { createCrewDeck, createCrewPlan, createCrewReturn, type CrewJob } from '../core/extras';
import { mayLaunch } from '../core/pad';
import { orGrounded } from '../grounded';
import type { Rig } from './rig';

const SVG = 'http://www.w3.org/2000/svg';
/** The art's frame has the pad's axis at x 12 and the button's top at y 29.56; in PX one unit is a CSS px at the pad's default size. */
const PX_K = 1.697674, PX = `translate(12 29.56) scale(${PX_K})`;
/** Where it stops, PX units right of the axis: an arm's length from the booster's skirt. */
const STOP = 6.4;
/** Where it stops to wave, and steps back to for its point at the ship: short of the booster, out past the tower, against clear paper. */
const SHORT = 19;
/** px/s. */
const WALK = 16, RUN = 170;
const ROAD_MS = 220;
/** The wait after parking before it sets out, ms. */
const WAIT: readonly [number, number] = [3000, 6000];
/** The same, for the greeting of a reader just back: short, so that it is there while they look. */
const BACK_WAIT: readonly [number, number] = [700, 1400];
const HALO = 'drop-shadow(1px 0 0 var(--paper)) drop-shadow(-1px 0 0 var(--paper)) drop-shadow(0 -1px 0 var(--paper))';
/* The figure side on, as it walks (the hard hat's brim forward, one arm in view), and turned to the reader (a brim to each side, an arm at each). */
const HAT = 'M-2.3 -1.2H-1.3Q-1.3 -2.7 0 -2.7Q1.3 -2.7 1.3 -1.2L1.8 -0.7H-2.3Z';
const HAT_FRONT = 'M-1.9 -0.7L-1.3 -1.2Q-1.3 -2.7 0 -2.7Q1.3 -2.7 1.3 -1.2L1.9 -0.7Z';
const SHOULDER = 'translate(0.1 -3.9)', SHOULDER_FRONT = 'translate(1.5 -4)', SHOULDER_UP = 'translate(-0.6 -4)';
/** An arm held out to be seen: `deg` from hanging (positive: forward), `long` times the arm at rest and a little heavier. */
const held = (deg: number, long: number) => `rotate(${deg}deg) scale(1.25, ${long})`;
const slung = (deg: number) => `rotate(${deg}deg) scale(1, 1)`;
const EASE_IN = 'cubic-bezier(0.5, 0, 0.9, 0.5)', EASE_OUT = 'cubic-bezier(0.2, 0.7, 0.3, 1)', EASE = 'cubic-bezier(0.4, 0, 0.2, 1)';
/** The wave, turned to the reader: the arm up, three times over its head from side to side, and down. */
const WAVE_MS = 2200;
const WAVE: Keyframe[] = [
  { transform: slung(-8), offset: 0, easing: EASE_OUT },
  ...[-150, -122, -166, -122, -166, -122, -150].map((d, i) => ({ transform: held(d, 1.9), offset: 0.14 + i * 0.12, easing: i === 6 ? EASE_IN : EASE })),
  { transform: slung(-8), offset: 1 },
];
/*
 * The check at the booster's foot, as one timeline: down (the legs out, the back bent about the hip, the head to the work), two reaches at the
 * foot, and up again. Then a step back to where the ship is seen, and one arm held up to it (POINT).
 */
const CHECK_MS = 2000, POINT_MS = 1500;
const HIP = (drop: number, lean: number) => `translate(0px, ${(drop - 2.3).toFixed(2)}px) rotate(${lean}deg) translate(0px, 2.3px)`;
const leg = (drop: number, out: number) => `translate(0px, ${drop}px) rotate(${out}deg)`;
const dip = (up: string, down: string): Keyframe[] => [
  { transform: up, offset: 0, easing: EASE_OUT }, { transform: down, offset: 0.17 }, { transform: down, offset: 0.76, easing: EASE }, { transform: up, offset: 1 },
];
const CHECK = {
  body: dip(HIP(0, 0), HIP(1.8, -20)),
  legs: [dip(leg(0, 0), leg(1.7, 58)), dip(leg(0, 0), leg(1.7, -58))],
  head: dip('rotate(0deg)', 'rotate(-18deg)'),
  arm: [0, 40, 78, 44, 78, 44, 0].map((d, i) => ({ transform: slung(d), offset: [0, 0.17, 0.32, 0.47, 0.62, 0.76, 1][i], easing: EASE })),
};
/** One straight arm, long, up and forward: at the ship, over the booster. */
const POINT: Keyframe[] = [
  { transform: slung(0), offset: 0, easing: EASE_OUT }, { transform: held(150, 2.6), offset: 0.2 }, { transform: held(150, 2.6), offset: 0.83, easing: EASE_IN }, { transform: slung(0), offset: 1 },
];

export function createCrew(r: Rig, rand: () => number = Math.random) {
  const { ship, world, seq, cnt, docEl, at, openRef, pillRef, arrivedRef, blocked } = r;
  // A motion-trace harness replays the rocket's motion with its own stepped chance: nothing here may run or draw a number under it.
  const off = '__trace' in window;
  const plan = createCrewPlan(rand), jobs = createCrewDeck(rand), back = createCrewReturn();
  let timer = 0;
  type Figure = ReturnType<typeof build>;
  type Visit = Figure & { job: CrewJob; anims: Animation[]; road: Animation | null; roadEl: SVGSVGElement | null; offX: number; stopX: number; backX: number; roadOff: string; running: boolean };
  let visit: Visit | null = null;

  const standing = () => {
    const s = seq.s;
    return s.booster && s.mode === 'fly' && ship.phase === 'pad' && mayLaunch(s) && s.tower === 'off' && !s.pre && !s.launchQueued && pillRef.current && arrivedRef.current;
  };
  const quiet = () => !openRef.current && !blocked() && !document.hidden && cnt.cd !== 'count' && innerWidth >= world.tune.minW;

  const el = <K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>, parent: Element) => {
    const e = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    parent.appendChild(e);
    return e;
  };
  /** The figure, facing left, its feet on the road at x 0. */
  const build = () => {
    const box = document.createElement('span');
    box.className = 'pad';
    box.setAttribute('aria-hidden', 'true');
    box.dataset.crew = '';
    const man = el('svg', { class: 'pad__part', viewBox: `${PAD_BOX.x} ${PAD_BOX.y} ${PAD_BOX.w} ${PAD_BOX.h}`, focusable: 'false' }, box);
    man.style.filter = HALO;
    const face = el('g', {}, el('g', { transform: `translate(0 -0.2) scale(0.95)` }, el('g', { transform: PX }, man)));
    const hip = el('g', { transform: 'translate(0 -2.3)' }, face);
    const legs = [-0.55, 0.55].map((x) => {
      const leg = el('g', {}, el('g', { transform: `translate(${x} 0)` }, hip));
      el('rect', { class: 'pad__ink', x: -0.45, y: 0, width: 0.9, height: 2.4, transform: `rotate(${x < 0 ? 16 : -16})` }, leg); // standing, the feet a little apart
      return leg;
    });
    const body = el('g', {}, face); // all above the hips, so that it can bend there
    el('rect', { class: 'pad__ink', x: -1, y: -4.3, width: 2, height: 2.3, rx: 0.4 }, body);
    const head = el('g', {}, el('g', { transform: 'translate(0 -4.65)' }, body));
    const skull = el('circle', { class: 'pad__ink', cx: -0.1, cy: -0.85, r: 0.85 }, head);
    const hat = el('path', { class: 'pad__ink', d: HAT }, head); // the hard hat, brim forward
    const shoulder = el('g', { transform: SHOULDER }, body);
    const arm = el('g', {}, shoulder);
    el('rect', { class: 'pad__ink', x: -0.4, y: 0, width: 0.8, height: 2.4, rx: 0.3 }, arm);
    // the other arm, hanging: in view only from the front
    const other = el('rect', { class: 'pad__ink', x: -1.9, y: -4.1, width: 0.8, height: 2.4, rx: 0.3, display: 'none' }, body);
    return { box, man, face, body, head, skull, hat, shoulder, arm, other, legs };
  };
  /** Turned to the reader, or side on again as it was built (the shoulder too, wherever a job moved it). */
  const turn = (v: Visit, front: boolean) => {
    v.hat.setAttribute('d', front ? HAT_FRONT : HAT);
    v.skull.setAttribute('cx', front ? '0' : '-0.1');
    v.shoulder.setAttribute('transform', front ? SHOULDER_FRONT : SHOULDER);
    v.other.setAttribute('display', front ? 'inline' : 'none');
  };

  const stop = (v: Visit) => { for (const a of v.anims) a.cancel(); v.anims = []; };
  const remove = () => {
    if (!visit) return;
    stop(visit);
    visit.road?.cancel();
    visit.box.remove();
    visit = null;
  };
  const xAt = (x: number) => `translateX(${x.toFixed(2)}px)`;
  /** One step of the visit: `then` runs when it has played (never after a cancel). */
  const move = (v: Visit, target: Element, frames: Keyframe[], opts: KeyframeAnimationOptions, then?: () => void) => {
    const a = target.animate(frames, { fill: 'forwards', ...opts });
    v.anims.push(a);
    if (then) a.onfinish = () => { if (visit === v) then(); };
    return a;
  };
  /** Legs swinging for `ms`, at `cycle` ms a stride pair. */
  const stride = (v: Visit, ms: number, cycle: number, swing: number) => v.legs.forEach((leg, k) => {
    const s = k ? -swing : swing;
    move(v, leg, [{ transform: `rotate(${s}deg)` }, { transform: `rotate(${-s}deg)` }, { transform: `rotate(${s}deg)` }], { duration: cycle, iterations: Math.max(1, ms / cycle), fill: 'none' });
  });
  const faceRight = (v: Visit) => v.face.setAttribute('transform', 'scale(-1 1)');
  const road = (v: Visit, out: boolean, ms: number, then?: () => void) => {
    if (!v.roadEl) { then?.(); return; }
    const hidden = { transform: v.roadOff, opacity: 1 }, there = { transform: 'translate(0%, 0%)', opacity: 1 };
    const was = v.road;
    v.road = v.roadEl.animate(out ? [hidden, there] : [there, hidden], { duration: ms, fill: 'forwards', easing: 'cubic-bezier(0.3, 0, 0.2, 1)' });
    was?.cancel();
    if (then) v.road.onfinish = () => { if (visit === v) then(); };
  };

  const walkOut = (v: Visit) => {
    faceRight(v);
    const ms = ((v.offX - v.stopX) / WALK) * 1000;
    stride(v, ms, 420, 28);
    move(v, v.man, [{ transform: xAt(v.stopX) }, { transform: xAt(v.offX) }], { duration: ms, easing: 'linear' }, () => road(v, false, ROAD_MS, remove));
  };
  const wave = (v: Visit) => {
    // A beat, round to the reader, the wave, and side on again to go.
    move(v, v.head, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(0deg)' }], { duration: 220, fill: 'none' }, () => {
      turn(v, true);
      move(v, v.arm, WAVE, { duration: WAVE_MS, fill: 'none' }, () => { turn(v, false); walkOut(v); });
    });
  };
  const point = (v: Visit) => {
    v.shoulder.setAttribute('transform', SHOULDER_UP);
    move(v, v.arm, POINT, { duration: POINT_MS, fill: 'none' }, () => { turn(v, false); walkOut(v); });
  };
  const check = (v: Visit) => {
    const opts = { duration: CHECK_MS, fill: 'none' } as const;
    v.man.style.filter = `${HALO} ${HALO}`; // twice the paper round it while it is at the booster's foot, where the tower is behind it
    move(v, v.body, CHECK.body, opts);
    v.legs.forEach((g, k) => move(v, g, CHECK.legs[k]!, opts));
    move(v, v.arm, CHECK.arm, opts);
    move(v, v.head, CHECK.head, opts, () => {
      // Up, and back out to where the ship can be seen (still facing it), where there is road for that.
      v.man.style.filter = HALO;
      if (v.backX <= v.stopX) { point(v); return; }
      const from = v.stopX, ms = ((v.backX - from) / WALK) * 1000;
      v.stopX = v.backX;
      stride(v, ms, 420, 28);
      move(v, v.man, [{ transform: xAt(from) }, { transform: xAt(v.stopX) }], { duration: ms, easing: 'linear' }, () => point(v));
    });
  };
  const inspect = (v: Visit) => {
    // Up goes the head, two taps on the hull, one more look, and off.
    move(v, v.head, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(32deg)', offset: 0.1 }, { transform: 'rotate(32deg)', offset: 0.9 }, { transform: 'rotate(0deg)' }], { duration: 2400, fill: 'none' }, () => walkOut(v));
    move(v, v.arm, [0, 92, 62, 92, 62, 92, 0].map((d, i) => ({ transform: `rotate(${d}deg)`, offset: [0, 0.22, 0.38, 0.52, 0.68, 0.82, 1][i] })), { duration: 1000, delay: 700, fill: 'none' });
  };

  /** Set out now, on the job given or the next from the deck (the taps alone where the jobs are off); false where there is no pad to walk on. */
  const start = (given?: CrewJob) => {
    const glyph = document.querySelector<HTMLElement>(at.current.glyph), pill = document.querySelector(at.current.pill);
    const deck = pill?.querySelector<SVGSVGElement>('[data-pad="deck"]') ?? null;
    if (visit || !glyph || !deck || !glyph.animate) return false;
    const box = glyph.getBoundingClientRect();
    const scale = world.tune.padScale, u = ((glyph.offsetHeight || 20) / 29.2) * scale, k = u * PX_K;
    const room = docEl.clientWidth - (box.left + box.width / 2);
    const offX = room + 4;
    if (offX <= STOP * k + 4) return false;
    const job = given ?? (world.tune.crewJobs ? jobs.next() : 'taps');
    // Where it stops short or steps back to; a button so near the edge that there is no road past the tower has it all at the booster.
    const backX = (offX > SHORT * k + 4 ? SHORT : STOP) * k, stopX = job === 'wave' ? backX : STOP * k;
    const parts = build();
    glyph.appendChild(parts.box);
    const v: Visit = { ...parts, job, anims: [], road: null, roadEl: deck, offX, stopX, backX, roadOff: `translate(${((((room + 18) / u) / PAD_BOX.w) * 100).toFixed(3)}%, 0%)`, running: false };
    visit = v;
    road(v, true, ROAD_MS);
    const ms = ((offX - stopX) / WALK) * 1000;
    stride(v, ms, 420, 28);
    move(v, v.man, [{ transform: xAt(offX) }, { transform: xAt(stopX) }], { duration: ms, easing: 'linear' }, () => (job === 'wave' ? wave : job === 'check' ? check : inspect)(v));
    return true;
  };

  /** Something is starting: from wherever it is, out of the way, fast. */
  const flee = () => {
    const v = visit;
    if (!v || v.running) return;
    v.running = true;
    const x = new DOMMatrix(getComputedStyle(v.man).transform).m41;
    stop(v);
    turn(v, false);
    v.man.style.filter = HALO;
    faceRight(v);
    const ms = (Math.max(0, v.offX - x) / RUN) * 1000;
    stride(v, ms, 170, 48);
    move(v, v.arm, [{ transform: 'rotate(-130deg)' }, { transform: 'rotate(-60deg)' }, { transform: 'rotate(-130deg)' }], { duration: 170, iterations: Math.max(1, ms / 170), fill: 'none' });
    move(v, v.man, [{ transform: xAt(x) }, { transform: xAt(v.offX) }], { duration: ms, easing: 'linear' }, () => road(v, false, 160, remove));
  };

  const arm = () => {
    if (timer || (plan.spent && !back.owed) || document.hidden) return;
    const [least, most] = back.owed ? BACK_WAIT : WAIT;
    timer = window.setTimeout(() => {
      timer = 0;
      if (!standing()) return;
      // (not now: asked again later, but not in a hidden tab or where motion is off: nothing ticks there, and `seen` asks again when that ends)
      if (!quiet()) { if (!document.hidden && !blocked()) arm(); return; }
      r.page.readTune(); // the loop may have been still since the slider moved
      // A reader just back is greeted for certain, whether or not this spell has had its visit; the greeting then counts as that visit.
      if (back.owed) {
        back.spend();
        const greeting = world.tune.crewJobs ? 'wave' : 'taps';
        if (world.tune.crew > 0 && world.tune.crewBack && start(greeting)) { jobs.saw(greeting); plan.took(); return; }
      }
      if (plan.take(world.tune.crew)) start();
    }, least + rand() * (most - least));
  };
  /** After anything that may have parked the ship or called it away. */
  const sync = () => {
    if (off) return;
    const s = seq.s;
    if (s.ship !== 'pad' || !s.stacked) plan.leave();
    if (s.ship !== 'pad') back.spend(); // off again before the greeting set out: its moment has gone
    // The truck needs its road, and a changed mode redraws the pad: gone at once.
    if (s.work || s.mode !== 'fly') remove();
    if (!standing()) { clearTimeout(timer); timer = 0; flee(); return; }
    if (!visit) arm();
  };
  /** Each frame the flight does run: the countdown starts without a word from the pad. */
  const frame = () => { if (visit && cnt.cd === 'count') flee(); };

  const unwatch = off ? () => {} : seq.watch(sync);
  /** The tab is seen again, or motion is allowed again: the wait for the next visit starts over. In a hidden tab the visit goes and no timer is kept. */
  const seen = () => { if (!off && !visit && !document.hidden && !blocked() && standing()) arm(); };
  const hidden = () => {
    // (no timer measures the absence: the clock is read as the tab goes and as it comes back)
    if (document.hidden) { back.hide(Date.now()); remove(); clearTimeout(timer); timer = 0; return; }
    if (off) return;
    r.page.readTune();
    back.show(Date.now(), !blocked() && world.tune.crew > 0 && !!world.tune.crewBack);
    // (a wait already under way is the longer, ordinary one)
    if (back.owed) { clearTimeout(timer); timer = 0; }
    seen();
  };
  const reduced = orGrounded(matchMedia('(prefers-reduced-motion: reduce)'));
  const still = () => { remove(); if (reduced.matches) back.spend(); seen(); };
  document.addEventListener('visibilitychange', hidden);
  reduced.addEventListener('change', still);
  addEventListener('resize', remove);
  // Debug hook for checks: `next dev` only. `go()` sends one out now, whatever the slider and the spell say; `go('wave')` on that job.
  const dbg = window as unknown as { __crew?: unknown };
  if (process.env.NODE_ENV !== 'production') dbg.__crew = { go: (job?: CrewJob) => standing() && start(job), out: () => !!visit };

  const dispose = () => {
    unwatch();
    clearTimeout(timer);
    remove();
    document.removeEventListener('visibilitychange', hidden);
    reduced.removeEventListener('change', still);
    removeEventListener('resize', remove);
    delete dbg.__crew;
  };
  return { sync, frame, reset: remove, dispose };
}
