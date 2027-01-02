/** The visitor: scroll, pointer, keys, links, blur and the tab, the engagement clocks they re-arm, and what each asks of the flight. */
import { scrollTarget } from '../ScrollTarget';
import { callsHome } from '../core/geometry';
import { wrap } from '../core/math';
import { goAround } from '../core/pad';
import { swayAt } from '../core/physics';
import { type Man, NO_FX } from '../core/state';
import type { Rig } from './rig';

/** A pointermove counts as engagement (re-arms the idle landing) only after moving this far from the last one that counted. */
const MOVE_ENGAGE_PX = 6;
/** After the window loses focus the rocket lands about this long after, whatever re-armed the idle clock before. */
const BLUR_LAND_MS = 8000;

export function createInput(r: Rig) {
  const { ship, world, mind, vap, cnt, loop, docEl, at, openRef, pillRef, blocked, seq, logEv, now, start } = r;
  const { rocketEl, splashEl, layerEl } = r.els;
  const { pillDist, headVec, nozzle, catchY, padCentreY } = r.geo;
  const { puffs, rcsPuff, burst } = r.fx;
  const { startFuel, killVapor } = r.vapor;
  const { measure, thumb } = r.page;
  const { cdCancel, towerShown, preStart, preScroll } = r.count;
  const { liftoff, finishLand } = r.flight;

  const markEng = (src: string, t: number) => {
    mind.lastEng = { src, t };
    // For a look from the console in a dev build, which is the only one with this object on the window (planet3d): nothing reads it, and in production it is not there.
    const p = (window as unknown as { __planet3d?: { lastEng?: unknown } }).__planet3d;
    if (p) p.lastEng = mind.lastEng;
  };
  const onScroll = () => {
    if (blocked() || openRef.current) return;
    const t = now();
    mind.lastScroll = t; mind.engT = t; markEng('scroll', t);
    if (scrollTarget.stow.busy) ship.scrolledOutT = t;
    if (ship.phase !== 'pad') mind.maxScroll = Math.max(mind.maxScroll, scrollY);
    // A jump of half a screen or more in one step is the page resetting itself (navigation, scroll restoration), not the visitor, unless they are dragging the bar or pressed Home/End.
    if (Math.abs(scrollY - mind.prevScrollY) > Math.max(500, world.dims.vh * 0.6) && !mind.pointerHeld && t - mind.jumpOkT > 600) { mind.navT = t; if (scrollY < 80) mind.maxScroll = scrollY; }
    mind.prevScrollY = scrollY;
    if (ship.phase === 'pad') {
      if (seq.s.pre) { preScroll(t); start(); return; }
      if (scrollY <= 0) return;
      measure(t);
      if (!world.eligible) return;
      // The cursor is at the pill: leave it whole. Unless it is fueling there (the pointer resting on the pill, vapor boiling off): then
      // a scroll is the launch, and the vapor already out carries on round it.
      const fueled = (mind.hoverPill || cnt.cd === 'count') && vap.fuelLvl > 0.2;
      if (mind.mouse && pillDist(mind.mouse.x, mind.mouse.y) < world.tune.home && !scrollTarget.dragging && !fueled) return;
      // Queued on the pad's work already: it goes by its own beat once the ship stands on its booster (countdown.ts), not on a later scroll event.
      if (seq.s.launchQueued) { start(); return; }
      if (fueled) logEv(t, 'launch out of fueling');
      // Tower not up yet (a scroll launch, not the countdown's): it stands up first, then ignition. Up already (the countdown raised it) or hidden: straight away.
      if (!seq.askLaunch()) { start(); return; }
      if (seq.s.tower === 'off' && world.tune.towerPre > 0 && towerShown()) preStart(t); else liftoff(t);
    } else if (ship.phase === 'land') {
      // Once the arms have it (they close just before it touches down) a booster-equipped pad is committed, homing or not (core/pad goAround).
      const down = seq.s.tower === 'caught', committed = down && seq.s.booster;
      if ((ship.homing && !committed) || (mind.mouse && pillDist(mind.mouse.x, mind.mouse.y) < world.tune.home && !scrollTarget.dragging)) return; // heading home for the button: a scroll does not turn it round
      // A new scroll mid-landing aborts it: the engine relights and it climbs back out (from the pad, as a fresh liftoff). Once committed
      // the scroll is only remembered: it settles, the booster is brought in, and the queued launch sends the stack off.
      measure(t);
      if (!world.eligible) return;
      const q = nozzle(10), how = goAround(seq.s, Math.hypot(ship.x - world.dims.pad.x, ship.y - catchY()), down);
      if (how === 'wait') {
        if (!seq.s.launchHeld) logEv(t, 'scrolled after touchdown: launches once restacked');
        seq.askLaunch();
      } else if (how === 'liftoff') { ship.phase = 'pad'; liftoff(t); } else {
        ship.goAround = ship.stage === 'flip'; ship.bAy.m = 0;
        // (the sway it fell with is where its nose is seen: the nose goes on from there)
        ship.ang = wrap(ship.ang + swayAt(ship, world.tune.deorbit, t));
        ship.phase = 'chase'; ship.rising = true; ship.inLane = false; ship.launchT = -1e9; ship.touched = false; ship.tThumbPrev = thumb(); if (!(world.tune.goAim > 0)) ship.acc = 0; ship.plasmaCur = 0; mind.engageT = t; mind.stayFrom = t; mind.maxScroll = scrollY;
        logEv(t, 'relight (scrolled mid-landing)');
        seq.send({ type: 'relight' });
        burst(t, q.x, q.y, 6, 80, 30);
      }
    }
    if (!ship.homing) ship.landWanted = false;
    start();
  };
  const onResize = () => { measure(now()); if (ship.phase !== 'pad') start(); };
  // The pointer: mouse only. In flight it is shy (RCS jinks); on the pad it only flinches, once, as the cursor comes within the radius.
  const flinch = (awayFrom: number) => {
    const icon = document.querySelector(at.current.icon);
    if (!icon || blocked() || !icon.animate || !pillRef.current) return; // before the pill the rocket is inert
    const lean = awayFrom < 0 ? 9 : -9, sx = awayFrom < 0 ? 1 : -1;
    icon.animate([
      { transform: 'none' },
      { transform: `rotate(${lean}deg) translateX(${sx * 1.2}px)`, offset: 0.16 },
      { transform: `rotate(${lean * 0.8}deg) translateX(${-sx * 0.6}px)`, offset: 0.3 },
      { transform: `rotate(${lean}deg) translateX(${sx * 0.8}px)`, offset: 0.42 },
      { transform: `rotate(${lean * 0.7}deg) translateX(${-sx * 0.5}px)`, offset: 0.54 },
      { transform: `rotate(${lean * 0.45}deg)`, offset: 0.75 },
      { transform: 'none' },
    ], { duration: 480, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
  };
  // Input the visitor makes themselves (wheel, keys, dragging the scrollbar): only a scroll that follows it can be a "back to top".
  const SCROLL_KEYS = new Set(['Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', ' ', 'Spacebar']);
  const internalLink = (e: Event) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || (a.target && a.target !== '_self') || a.origin !== location.origin) return false;
    return a.pathname !== location.pathname || a.search !== location.search;
  };
  const onUser = (e: Event) => {
    const t = now();
    mind.engT = t; markEng(e.type, t);
    // A press (or Enter/Space) on the pill opens its panel as always, and calls off the dwell or count; no new one until the pointer has left it.
    if ((e.type === 'pointerdown' || (e.type === 'keydown' && ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' '))) && (e.target as Element | null)?.closest?.(at.current.pill)) {
      if (pillRef.current) { cdCancel('pressed'); cnt.cdBlock = true; }
    }
    if (e.type === 'pointerdown') {
      const pe = e as PointerEvent;
      // The scrollbar is the only pointer input that scrolls; a press on a link (it comes before the click, so before the site resets the scroll) is a page change.
      // Where the scrollbar is hidden, the target is the thumb: a press on it is the same.
      const onTarget = !!(e.target as Element | null)?.closest?.('.scroll-target');
      if (onTarget || (pe.clientX >= docEl.clientWidth && docEl.scrollHeight > innerHeight)) { mind.pointerHeld = true; mind.userT = t; } else if (internalLink(e)) mind.navT = t;
      return;
    }
    if (e.type === 'keydown') {
      const ke = e as KeyboardEvent;
      if (ke.key === 'Enter' && internalLink(e)) { mind.navT = t; return; }
      if (!SCROLL_KEYS.has(ke.key)) return;
      if (ke.key === 'Home' || ke.key === 'End') mind.jumpOkT = t;
    }
    mind.userT = t;
  };
  const onRelease = () => { if (mind.pointerHeld) mind.userT = now(); mind.pointerHeld = false; };
  const navigated = (why: string) => {
    const t = now();
    mind.navT = t; mind.engT = t; markEng('nav', t); mind.maxScroll = scrollY; world.lastMeasure = -1e9; mind.pointerHeld = false; mind.prevScrollY = scrollY;
    if (ship.phase !== 'pad') logEv(t, `route change (${why}), keeps flying`);
    if (ship.phase === 'chase') start();
  };
  const onLinkClick = (e: MouseEvent) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!a || (a.target && a.target !== '_self') || a.origin !== location.origin) return;
    if (a.pathname !== location.pathname || a.search !== location.search) navigated('link');
  };
  const onPop = () => navigated('back/forward');
  const onEngage = () => { mind.engT = now(); markEng('selectionchange', mind.engT); };
  // A window that lost focus lands within about 8 s whatever re-armed the clock before.
  const onBlur = () => {
    const cap = now() - world.tune.idle + BLUR_LAND_MS;
    mind.lastScroll = Math.min(mind.lastScroll, cap); mind.engageT = Math.min(mind.engageT, cap); mind.engT = Math.min(mind.engT, cap);
  };
  const onVis = () => {
    if (!document.hidden) return;
    // The tab went away: snap it home without a frame of animation, so it is on the pad when they return.
    const t = now();
    ship.landWanted = false;
    if (ship.phase !== 'pad') {
      logEv(t, 'tab hidden: snap home');
      finishLand('tab hidden');
      for (const p of puffs) { p.live = false; p.el.style.opacity = '0'; }
      splashEl.style.opacity = '0';
      layerEl.dataset.show = '0';
    } else { logEv(t, 'tab hidden (already home)'); seq.send({ type: 'snap' }); }
    mind.hoverPill = false; killVapor(); cdCancel('tab hidden'); cnt.cdBlock = false;
  };
  const onMove = (e: PointerEvent) => {
    // Only a real move by a focused window counts as engagement: a resting hand, a synthesized hover move or a stray pointer over an unfocused window must not re-arm the 30 s.
    if (document.hasFocus() && (!mind.lastMv || Math.hypot(e.clientX - mind.lastMv.x, e.clientY - mind.lastMv.y) >= MOVE_ENGAGE_PX)) {
      mind.lastMv = { x: e.clientX, y: e.clientY };
      mind.engT = now(); markEng('move', mind.engT);
    }
    if (e.pointerType !== 'mouse') return;
    mind.mouse = { x: e.clientX, y: e.clientY };
    const overPill = pillRef.current && !!(e.target as Element | null)?.closest?.(at.current.pill);
    if (overPill !== mind.hoverPill) { mind.hoverPill = overPill; if (!overPill) cnt.cdBlock = false; if (overPill && ship.phase === 'pad') startFuel(); else if (ship.phase === 'pad') start(); }
    else if (overPill && ship.phase === 'pad' && !loop.raf && !cnt.cdBlock && now() - world.lastMeasure > 150) startFuel(); // the loop had stopped under a resting pointer (the panel just closed)
    // c) The cursor heads for the pill and comes within reach: it hurries home so the button is whole when they get there.
    const pd = pillDist(mind.mouse.x, mind.mouse.y);
    if (mind.hoverHold && pd >= world.tune.home) mind.hoverHold = false;
    // (on the button itself always; short of it, not when the pointer is on the planet or among its moons: it is there for them, to drag or to press, and has not come for the button)
    const orbiting = scrollTarget.shown && scrollTarget.pos.r > 1 && Math.hypot(mind.mouse.x - scrollTarget.pos.cx, mind.mouse.y - scrollTarget.pos.cy) < 2.3 * scrollTarget.pos.r + 12;
    if (ship.phase === 'chase' && world.tune.home > 0 && !scrollTarget.dragging && callsHome(pd, mind.prevPillD, world.tune.home, orbiting, mind.hoverHold)) {
      ship.landWhy = 'cursor to Chat'; ship.landQuick = true; ship.homing = true; ship.landWanted = true; ship.man = null; ship.fxNow = NO_FX;
      start();
    }
    mind.prevPillD = pd;
    if (world.tune.shy <= 0) { mind.padInside = false; return; }
    if (ship.phase === 'pad') {
      if (!world.dims.pad.ok) measure(now());
      const inside = Math.hypot(mind.mouse.x - world.dims.pad.x, mind.mouse.y - padCentreY()) < world.tune.shy;
      if (inside && !mind.padInside && !openRef.current && !mind.hoverPill) flinch(mind.mouse.x - world.dims.pad.x); // on the pill itself it fuels instead
      mind.padInside = inside;
    } else {
      mind.padInside = true;
      if (ship.phase === 'chase') start();
    }
  };
  const onLeave = () => { if (mind.prevPillD <= 0) mind.prevPillD = 1; /* off the window from the button itself: coming back onto it is entering it again */ mind.mouse = null; ship.near = 0; mind.hoverHold = false; if (mind.hoverPill) { mind.hoverPill = false; cnt.cdBlock = false; start(); } };
  // Clicking the rocket in flight: a manoeuvre, rotating through the set.
  const onRocketClick = () => {
    if (ship.man || ship.arc.s < 1 || seq.s.stacked && ship.phase !== 'pad' || (ship.phase !== 'chase' && !(ship.phase === 'land' && ship.stage === 'flop'))) return;
    const t = now();
    const kinds: Man['kind'][] = ship.phase === 'chase' ? ['tumble', 'side', 'flip'] : ['tumble', 'side'];
    const kind = kinds[ship.manCount++ % kinds.length];
    const dir = Math.random() < 0.5 ? -1 : 1;
    ship.man = { kind: kind!, t0: t, dur: kind === 'tumble' ? 2000 : kind === 'side' ? 1300 : 1700, dir, n: 0, acc: t };
    mind.engageT = t; markEng('manoeuvre', t); ship.landWanted = false;
    r.tell('manoeuvre'); // (it writes no line in the log, so the host is told by name)
    if (kind === 'tumble') { const h = headVec(); rcsPuff(t, 1, dir, dir * h.rx, dir * h.ry, 0); rcsPuff(t, -1, -dir, -dir * h.rx, -dir * h.ry, 0); }
    start();
  };

  // A press near the falling booster (flight/booster `press`). Not one meant for a link, a control, the scroll planet, the pill or the ship.
  const onBoosterPress = (e: PointerEvent) => {
    if (e.button !== 0 || blocked() || openRef.current) return;
    if ((e.target as Element | null)?.closest?.(`a, button, input, select, textarea, summary, label, [role="button"], [contenteditable], .scroll-target, .rocket, ${at.current.pill}`)) return;
    r.booster.press(e.clientX, e.clientY);
  };

  /** Start listening; returns what stops it. */
  const listen = () => {
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', onResize);
    addEventListener('pointermove', onMove, { passive: true });
    addEventListener('blur', onBlur);
    for (const ev of ['wheel', 'keydown', 'pointerdown', 'touchmove']) addEventListener(ev, onUser, { passive: true, capture: true });
    addEventListener('pointerup', onRelease, { passive: true, capture: true });
    addEventListener('pointercancel', onRelease, { passive: true, capture: true });
    document.addEventListener('click', onLinkClick, true);
    addEventListener('popstate', onPop);
    document.addEventListener('selectionchange', onEngage);
    document.addEventListener('visibilitychange', onVis);
    docEl.addEventListener('pointerleave', onLeave);
    rocketEl.addEventListener('click', onRocketClick);
    addEventListener('pointerdown', onBoosterPress, { passive: true });
    return () => {
      removeEventListener('pointerdown', onBoosterPress);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
      removeEventListener('pointermove', onMove);
      removeEventListener('blur', onBlur);
      for (const ev of ['wheel', 'keydown', 'pointerdown', 'touchmove']) removeEventListener(ev, onUser, { capture: true });
      removeEventListener('pointerup', onRelease, { capture: true });
      removeEventListener('pointercancel', onRelease, { capture: true });
      document.removeEventListener('click', onLinkClick, true);
      removeEventListener('popstate', onPop);
      document.removeEventListener('selectionchange', onEngage);
      document.removeEventListener('visibilitychange', onVis);
      docEl.removeEventListener('pointerleave', onLeave);
      rocketEl.removeEventListener('click', onRocketClick);
    };
  };
  return { listen, navigated };
}
export type Input = ReturnType<typeof createInput>;
