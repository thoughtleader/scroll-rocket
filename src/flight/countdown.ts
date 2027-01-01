/** The two waits before a launch: the hover countdown (rest on the pill and it launches itself) and the pre-launch beat of a scroll launch. */
import { clamp, easeOut, lerp, smooth } from '../core/math';
import { pageFlies } from '../core/tune';
import { mayLaunch, preDue } from '../core/pad';
import type { Rig } from './rig';

export function createCountdown(r: Rig) {
  const { ship, world, mind, cnt, docEl, at, openRef, blocked, seq, logEv, now } = r;
  const { pillDist } = r.geo;
  const { measure } = r.page;
  const { fueling } = r.vapor;
  const liftoff = (t: number, fromCount?: boolean) => r.flight.liftoff(t, fromCount);

  // ---- the countdown: rest the pointer on the pill long enough (rocket parked, page still) and it launches itself ----
  // Dwell (--rocket-hover-dwell) -> the pill's word fades out, keeping its box, and 3, 2, 1 scale in over it, each fading as the next arrives -> liftoff (the normal one:
  // roll, planet). Leaving the pill during the dwell cancels at once; during the count it starts the grace: back in time and it carries on, and a count that
  // would end inside the grace still launches. Otherwise the numbers fade and the word returns. All on the rocket's clock, so a frozen clock freezes it.
  const countEls = () => Array.from(document.querySelectorAll<HTMLElement>(at.current.count));
  /** Number k (0 = "3") scales in from 0.6 to 1 as it arrives; the next number's arrival fades it and swells it to 1.15, over the same beat. */
  const paintCount = (el: number) => {
    const D = world.tune.countT;
    countEls().forEach((n, k) => {
      const tt = el - k * D;
      let op = 0, sc = 0.6;
      if (tt > 0) {
        const e = easeOut(clamp(tt / (0.55 * D), 0, 1));
        op = e; sc = lerp(0.6, 1, e);
        const xt = el - (k + 1) * D;
        if (xt > 0) { const x = clamp(xt / (0.45 * D), 0, 1); op *= 1 - smooth(x); sc = lerp(sc, 1.15, easeOut(x)); }
      }
      n.style.opacity = op.toFixed(3);
      n.style.transform = `scale(${sc.toFixed(3)})`;
    });
  };
  const showCount = () => { cnt.cdUi = true; docEl.setAttribute('data-rocket-count', ''); };
  /** The word returns and the numbers fade (CSS transitions); the numbers' own scale and opacity are left where they were. */
  const endCountUi = () => { if (cnt.cdUi) { cnt.cdUi = false; docEl.removeAttribute('data-rocket-count'); } };
  const cdCancel = (why: string) => {
    if (cnt.cd !== 'idle') logEv(now(), `countdown cancelled (${why})`);
    cnt.cd = 'idle'; cnt.cdGraceEnd = -1; cnt.heat = 0;
    endCountUi();
    seq.send({ type: 'countCancel' }); // the tower that rose under the numbers folds away again
  };
  const flies = () => pageFlies(world.dims.sh, world.dims.vh, world.tune.shortPage); // a page that cannot scroll has no planet to fly round, unless the host says so
  const cdTick = (t: number) => {
    if (cnt.cd === 'idle' && cnt.cdUi) paintCount(t - cnt.cd0); // after the countdown's liftoff the "1" is still leaving
    if (cnt.cd === 'idle') {
      cnt.heat = 0;
      if (cnt.cdBlock || seq.s.pre || world.tune.dwell <= 0 || !mind.hoverPill || !fueling(t) || !flies()) { if (cnt.cdUi && t - cnt.cd0 > 3 * world.tune.countT + 4000) endCountUi(); return; }
      cnt.cd = 'dwell'; cnt.cdDwell0 = t;
    }
    const total = 3 * world.tune.countT;
    if (cnt.cd === 'dwell') {
      if (!(mind.hoverPill && fueling(t)) || !flies()) { cnt.cd = 'idle'; cnt.heat = 0; return; }
      cnt.heat = clamp((t - cnt.cdDwell0) / (world.tune.dwell + total), 0, 1);
      if (t - cnt.cdDwell0 < world.tune.dwell) return;
      cnt.cd = 'count'; cnt.cd0 = t; cnt.cdGraceEnd = -1; showCount(); logEv(t, 'countdown starts');
    }
    // counting
    if (ship.phase !== 'pad' || openRef.current || blocked() || document.hidden || !world.eligible) { cdCancel('not parked'); return; }
    const el = t - cnt.cd0;
    cnt.heat = clamp((t - cnt.cdDwell0) / (world.tune.dwell + total), 0, 1);
    paintCount(el);
    // The tower stands up under the numbers (mast, arms, beacon) and is whole by "1"; it holds the rocket until the liftoff.
    if (seq.s.tower === 'off' && seq.send({ type: 'countdown', el, countT: world.tune.countT, towerDur: world.tune.towerDur, shown: towerShown() })) logEv(t, 'countdown: tower rising');
    if (mind.hoverPill) { if (cnt.cdGraceEnd >= 0) logEv(t, 'back on Chat: countdown resumes'); cnt.cdGraceEnd = -1; } else if (cnt.cdGraceEnd < 0) { cnt.cdGraceEnd = t + world.tune.grace; logEv(t, 'left Chat: grace starts'); }
    if (el >= total && (cnt.cdGraceEnd < 0 || cnt.cd0 + total <= cnt.cdGraceEnd)) {
      measure(t);
      if (!world.eligible || ship.phase !== 'pad' || !flies()) { cdCancel('cannot launch'); return; }
      if (!seq.askLaunch()) {
        // The pad is still at work: the launch is queued on it (preTick takes it), and the count ends here.
        if (seq.s.launchQueued) { cnt.cd = 'idle'; cnt.cdGraceEnd = -1; cnt.cdBlock = true; endCountUi(); } else cdCancel('cannot launch');
        return;
      }
      cnt.cd = 'idle'; cnt.cdGraceEnd = -1; cnt.cdBlock = true;
      // The cursor is still at the pill: the cursor-heads-for-the-pill landing stays off until it has left the 150px zone once.
      mind.hoverHold = !!mind.mouse && pillDist(mind.mouse.x, mind.mouse.y) < world.tune.home;
      logEv(t, `liftoff (hover countdown${mind.hoverHold ? ', landing trigger held' : ''})`);
      liftoff(t, true);
    } else if (cnt.cdGraceEnd >= 0 && t >= cnt.cdGraceEnd) cdCancel('grace over');
  };

  // ---- the pre-launch beat: a scroll launch from the pad lets the tower stand up round the rocket first (the hover countdown raises it under its numbers) ----
  // The pill keeps the rocket where it is (the host's sheet shifts the pill's right edge, not the glyph), so the rocket does not move before ignition.
  const towerShown = () => { const e = document.querySelector(at.current.tower); return !!e && getComputedStyle(e).display !== 'none'; };
  const preCancel = (why: string) => {
    if (!seq.s.pre && !seq.s.launchQueued) return;
    logEv(now(), `pre-launch cancelled (${why})`);
    seq.send({ type: 'preCancel' });
    seq.send({ type: 'launchCancel' });
  };
  const away = () => ship.phase !== 'pad' || openRef.current || blocked() || document.hidden || !world.eligible;
  /** A launch asked for while the pad was at work: its beat runs alongside the hurried work, and ignition waits for whichever ends later (preTick, mayLaunch). */
  const queuedTick = (t: number) => {
    if (!r.arrivedRef.current) return; // the load has only just started in: the host has not said so yet
    if (away() || scrollY <= 0) { preCancel(scrollY <= 0 ? 'back at the top' : 'not parked'); return; }
    if (world.tune.towerPre > 0 && towerShown()) preStart(t);
    else if (mayLaunch(seq.s)) liftoff(t);
  };
  const preStart = (t: number) => {
    // A scroll during the dwell or the count is the launch: the countdown ends here, the tower (up already under the numbers, or not yet) does the rest.
    cnt.cd = 'idle'; cnt.cdGraceEnd = -1; cnt.heat = 0; endCountUi();
    seq.send({ type: 'preStart', t, beat: world.tune.towerPre, scrollY });
    logEv(t, `pre-launch: tower rising (${Math.round(world.tune.towerPre)}ms)`);
  };
  /** More scrolling during the beat: fast scrolling shortens it. */
  const preScroll = (t: number) => { seq.send({ type: 'preScroll', t, beat: world.tune.towerPre, scrollY }); };
  const preTick = (t: number) => {
    const pre = seq.s.pre;
    if (!pre) { if (seq.s.launchQueued) queuedTick(t); return; }
    if (away()) { preCancel('not parked'); return; }
    if (!preDue(seq.s, t) || !mayLaunch(seq.s)) return;
    measure(t);
    if (!world.eligible || scrollY <= 0) { preCancel(scrollY <= 0 ? 'back at the top' : 'cannot launch'); return; }
    logEv(t, `pre-launch over after ${Math.round(t - pre.t0)}ms: ignition`);
    liftoff(t);
  };
  return { endCountUi, cdCancel, cdTick, towerShown, preCancel, preStart, preScroll, preTick };
}
export type Countdown = ReturnType<typeof createCountdown>;
