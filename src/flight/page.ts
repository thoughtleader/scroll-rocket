/** What is read from the page: the tune, the window, the pad and the pill, the scrollbar's thumb. */
import { scrollTarget } from '../ScrollTarget';
import { stageFits } from '../core/boosterPath';
import { clamp } from '../core/math';
import { ARMS_CATCH_Y } from '../core/scene';
import { markRoom, NARROW, pageFlies, pageScrolls, readTune as readTuneInto, SHORT_AT } from '../core/tune';
import type { Rig } from './rig';

const MEASURE_MS = 500;

export function createPage(r: Rig) {
  const { ship, world, docEl, at, openRef, pillRef, arrivedRef, blocked } = r;
  const { rocketEl, clipEl } = r.els;

  const readTune = () => {
    const cs = getComputedStyle(docEl);
    readTuneInto((name, d) => { const v = parseFloat(cs.getPropertyValue(name)); return Number.isFinite(v) ? v : d; }, world);
    // (under 768 px no sea is laid by the button: it would lie over the page's text)
    if (innerWidth < NARROW) world.tune.barge = 0;
  };
  const arrowOf = () => (/Mac/.test(navigator.userAgent) ? 0 : Math.max(0, innerWidth - docEl.clientWidth));
  // the limit as the last look at the page had it (--rocket-minw)
  let seenLimit = NaN;
  const measure = (t: number) => {
    world.lastMeasure = t;
    readTune();
    const limit = markRoom(docEl, world.tune.minW), moved = !Number.isNaN(seenLimit) && limit !== seenLimit;
    seenLimit = limit;
    rocketEl.style.width = `${world.tune.size}px`;
    world.dims.vh = innerHeight; world.dims.cw = docEl.clientWidth; world.dims.sh = docEl.scrollHeight; world.dims.arrow = arrowOf();
    const grid = document.querySelector(at.current.grid);
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(' ').map(parseFloat).filter(Number.isFinite) : [];
    world.dims.room = cols.length ? cols[cols.length - 1]! : 0;
    measurePad();
    // (with a booster, only in a window with the height for the stack to climb to where it parts: in a shorter one it stays on the pad, or is called home)
    world.eligible = world.dims.pad.ok && arrivedRef.current && !blocked() && !openRef.current && innerWidth >= world.tune.minW
      && (!r.seq.s.booster || stageFits(r.geo.artY(ARMS_CATCH_Y), r.draw.stagedUnit(), r.geo.bodyHalf() + 2));
    if (!world.eligible && ship.phase === 'chase') { ship.landWanted = true; ship.landWhy = 'ineligible'; }
    // (a limit changed with no resize, as by a slider: one is sent, so that the pad, the planet and the styles change over together with the flight)
    if (moved) dispatchEvent(new Event('resize'));
  };
  /** The pad (the launcher's glyph box) and the pill round it, read live: the pill widens as the catch tower comes and goes. */
  function measurePad() {
    const glyph = document.querySelector(at.current.glyph), pill = document.querySelector(at.current.pill);
    if (glyph) {
      const r = glyph.getBoundingClientRect();
      world.dims.pad = { x: r.left + r.width / 2, y: r.top + r.height / 2, g: r.width || 20, ok: r.width > 0 };
      world.dims.towerL = r.left + 17 * (r.width / 20); // the tower's footing starts 17 px into the 20 px glyph
    }
    if (pill) {
      const r = pill.getBoundingClientRect();
      // Before the pill has grown there is no pill to bump into, fuel on, race to or land the plume on: the rocket is on its own.
      world.dims.pill = { l: r.left, t: r.top, r: r.right, b: r.bottom, ok: r.width > 0 && pillRef.current };
      if (world.dims.pill.ok) Object.assign(clipEl!.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: `${r.height / 2}px` });
    }
  }
  // The thumb's centre, in window y (a classic scrollbar's arrow buttons are left out of the track); where the scrollbar is hidden, the target's (ScrollTarget).
  const thumb = () => {
    const { vh, sh, arrow } = world.dims;
    // A page that cannot scroll has no thumb: the rocket holds where it is (it station-keeps there) until the idle and home rules apply. Where the
    // host flies on such a page too (`--rocket-short-page`), there is a set height to make for: the planet's, or the same one without a planet.
    if (scrollTarget.on ? !scrollTarget.shown : !pageFlies(sh, vh, world.tune.shortPage)) { if (ship.holdY < 0) ship.holdY = ship.phase === 'chase' ? ship.y : world.dims.pad.y; return ship.holdY; }
    ship.holdY = -1;
    if (scrollTarget.on) return scrollTarget.y;
    if (!pageScrolls(sh, vh)) return vh * SHORT_AT;
    const track = vh - 2 * arrow;
    const len = clamp((track * vh) / Math.max(sh, 1), 32, track);
    const p = clamp(scrollY / Math.max(1, sh - vh), 0, 1);
    return arrow + len / 2 + p * (track - len);
  };
  return { readTune, measure, measurePad, thumb, MEASURE_MS };
}
export type Page = ReturnType<typeof createPage>;
