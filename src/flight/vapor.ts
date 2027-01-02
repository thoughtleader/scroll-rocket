/** Fueling: the pointer rests on the pill while the rocket sits on the pad and the page is still -> it boils off cold vapor. */
import { clamp } from '../core/math';
import { STACK } from '../core/scene';
import type { Rig } from './rig';

/** Fueling vapor never takes more of the pool than this, so a launch straight out of it still has its smoke. */
const VAPOR_MAX = 70;
/** Boil-off: cold vapor, a cool grey (white would vanish on the paper page), soft-edged. */
export const VAPOR = 'radial-gradient(circle closest-side, color-mix(in oklab, color-mix(in oklab, var(--ink) 30%, #eef3f8) 95%, transparent) 0, color-mix(in oklab, color-mix(in oklab, var(--ink) 24%, #eef3f8) 70%, transparent) 50%, transparent 100%)';

export function createVaporFx(r: Rig) {
  const { ship, world, mind, vap, cnt, docEl, at, openRef, blocked, seq, now } = r;
  const { layerEl } = r.els;
  const { puffs, emit } = r.fx;
  const { groundY, padUnit } = r.geo;
  const measure = (t: number) => r.page.measure(t);
  const start = () => r.start();

  // Vents along the hull (upper, mid, base) puff in irregular bursts; the vapor is heavier than air, so it sinks down the hull, pools on the
  // pad and rolls out along it (a little past the pill). Leaving the pill fades it over the tuned fade time; a scroll launches out of it.
  const vaporLive = () => { let n = 0; for (const p of puffs) if (p.live && p.vap) n++; return n; };
  const fueling = (t: number) => (mind.hoverPill || (cnt.cd === 'count' && cnt.cdGraceEnd >= 0)) && ship.phase === 'pad' && world.eligible && !openRef.current && !blocked() && t - mind.lastScroll > 250;
  const setShiver = (on: boolean) => { if (on !== vap.shiver) { vap.shiver = on; docEl.toggleAttribute('data-rocket-fuel', on); } };
  const killVapor = () => { for (const p of puffs) if (p.vap) { p.live = false; p.vap = false; p.el.style.opacity = '0'; } vap.vm = 0; vap.fuelLvl = 0; setShiver(false); };
  /** One vapor puff from a vent at the icon's hull point (u, v in its 24 x 29.2 box), blowing out to `side`. */
  const vent = (t: number, u: number, v: number, side: number, big: number) => {
    if (vaporLive() >= VAPOR_MAX || !vap.iconBox.w) return;
    const px = vap.iconBox.l + (u / 24) * vap.iconBox.w, py = vap.iconBox.t + (v / 29.2) * vap.iconBox.h;
    const p = emit(t + Math.random() * 90, px, py, side * (24 + Math.random() * 40) * big, -10 + Math.random() * 14, 1400 + Math.random() * 1400, 0.3 + Math.random() * 0.25, (2.4 + Math.random() * 1.6) * (0.8 + 0.25 * big) * (1 + 0.25 * cnt.heat), 0.75 + Math.random() * 0.25, VAPOR);
    if (!p) return;
    Object.assign(p, { vap: true, g: 55 + Math.random() * 45, k: 4 + Math.random() * 3, floor: groundY() + 1 + Math.random() * 2.5, cx: 0 });
  };
  const VENTS: Array<[number, number, number]> = [[4.4, 7.5, 0.3], [5.9, 16, 0.5], [6.2, 25, 0.2]]; // hull half-width, height, share of the bursts
  const framePad = (t: number, dt: number) => {
    const on = fueling(t);
    // Hovering but scrolling: the vents pause and the vapor already out lives on (a launch carries it); otherwise off fades it.
    const hold = mind.hoverPill && ship.phase === 'pad' && t - mind.lastScroll <= 250;
    vap.fuelLvl += ((on ? 1 : 0) - vap.fuelLvl) * Math.min(1, dt * (on ? 2.6 : 5));
    vap.vm = on || hold ? Math.min(1, vap.vm + dt * 5) : Math.max(0, vap.vm - (dt * 1000) / Math.max(100, world.tune.vaporFade));
    setShiver(on && vap.fuelLvl > 0.4);
    if (vap.vm <= 0 && !on) { if (vaporLive()) killVapor(); return; }
    if (!on || world.tune.vapor <= 0) return;
    layerEl.dataset.show = '1';
    // Bursts: irregular (exponential gaps, now and then a double), each from one vent, one side, several puffs.
    if (t >= vap.burstNext) {
      const mean = 1000 / (Math.max(0.2, world.tune.vaporRate) * (1 + 0.6 * cnt.heat));
      vap.burstNext = t + clamp(-Math.log(1 - Math.random()) * mean, 70, mean * 3);
      const r = Math.random();
      const [R, v] = r < VENTS[0]![2] ? VENTS[0]! : r < VENTS[0]![2] + VENTS[1]![2] ? VENTS[1]! : VENTS[2]!;
      const side = Math.random() < 0.5 ? -1 : 1, big = Math.random() < 0.18 ? 1.5 : 1;
      const n = Math.round((3 + Math.random() * 5) * world.tune.vapor * big * (0.4 + 0.6 * vap.fuelLvl) * (1 + 0.5 * cnt.heat));
      for (let i = 0; i < n; i++) vent(t, 12 + side * R, v + (Math.random() - 0.5) * 2, side, big);
    }
    // Between bursts a steady thin boil-off from the upper vent keeps it going.
    if (t >= vap.trickleNext) {
      vap.trickleNext = t + (90 + Math.random() * 160) / Math.max(0.2, world.tune.vapor);
      const side = Math.random() < 0.5 ? -1 : 1;
      vent(t, 12 + side * VENTS[0]![0], VENTS[0]![1], side, 0.6);
    }
  };
  const startFuel = () => {
    if (ship.phase !== 'pad' || blocked()) return;
    measure(now());
    const icon = document.querySelector(at.current.icon)?.getBoundingClientRect();
    if (icon && icon.width > 0) {
      // On a booster the vents run up the whole stack.
      const up = seq.s.stacked ? STACK * padUnit() : 0;
      vap.iconBox = { l: icon.left, t: icon.top - up, w: icon.width, h: icon.height + up };
    }
    if (!world.eligible) return;
    vap.burstNext = Math.min(vap.burstNext, now() + 60);
    start();
  };
  return { vaporLive, fueling, setShiver, killVapor, framePad, startFuel };
}
export type VaporFx = ReturnType<typeof createVaporFx>;
