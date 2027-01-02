/**
 * The pad falls away as the ship climbs: the truck, the tower and a booster in its arms go off into the distance, smaller and
 * down to the right, and come near again as the ship comes home. The button itself is part of the page and keeps its size.
 */
import { clamp, easeOut, lerp, smooth } from '../core/math';
import { farAt } from '../core/view';
import { scrollTarget } from '../ScrollTarget';
import type { Rig } from './rig';

/** How small the pad gets when it goes out of sight; it fades out on the way there. */
const GONE = 0.15;
/** The look in at a launch, ms from ignition: how fast the view comes in on the stack, and from when to when it goes back out. */
const ZOOM = { in: 450, out: [1900, 3200] } as const;
/**
 * The far tower: under the tuned size (--rocket-tower-far) the lattice gives way to a few even rungs from rail to rail, `pitch` px of the drawing
 * apart (every other rung's worth), on whole pixels. It comes back `slack` above that size, so the two cannot flutter at the line.
 */
const FAR = { pitch: 8, slack: 0.02 } as const;
/** Whether the tower is drawn simply at size `f`, given whether it is now (0 for the tuned size: never; at home, never). */
export const towerSimple = (f: number, at: number, now: boolean) => at > 0 && f < Math.min(1, now ? at + FAR.slack : at);
/** The far tower's rungs at size `f` on a screen of `d` device px a px: how far apart they stand and how thick they are, in whole device px given as px. */
export const farRungs = (f: number, d: number) => { const one = Math.max(1, Math.round(f * d)) / d; return { one, pitch: Math.max(3 * one, Math.round(FAR.pitch * f * d) / d) }; };
/**
 * The keyline on a booster the far tower holds (RocketArt, BoosterBody): all of it while the pad is drawn at `far` of its size or less, none from
 * `near` up, so the stack at home looks as it did; and its width on the page, px (booster3d KEY.px, the falling booster's).
 */
const KEYLINE = { far: 0.7, near: 0.95, px: 0.9 } as const;
export const padKeyline = (f: number) => 1 - smooth(clamp((f - KEYLINE.far) / (KEYLINE.near - KEYLINE.far), 0, 1));

export function createPadDepth(r: Rig) {
  const { ship, world, seq, geo } = r;
  let parts: HTMLElement[] = [];
  let drawn = 1;
  /**
   * The mast's lines are 1 px. Shrunk with the rest they would fall between pixels and go grey, so each is kept a whole device pixel wide and on
   * the pixel grid at whatever size the tower looks; the lattice loses its braces, then every other rung, as it gets too small for them. Smaller
   * still (FAR) it is drawn simply: the same two rails and top rung, and under it even rungs. The stylesheet fades one into the other on the
   * pad's `pad--far` class, which changes only when the size crosses the line.
   */
  let lines: SVGElement[] = [], braces: SVGElement[] = [], rungs: SVGElement[] = [], keys: HTMLElement[] = [];
  let simple = false;
  const mast = (f: number) => {
    if (!lines.length || !lines[0]!.isConnected) {
      const root = parts.map((p) => p.querySelector('[data-pad="mast"]')).find(Boolean);
      lines = root ? Array.from(root.querySelectorAll<SVGElement>('[data-rail],[data-rung]')) : [];
      braces = root ? Array.from(root.querySelectorAll<SVGElement>('.pad__brace')) : [];
      rungs = root ? Array.from(root.querySelectorAll<SVGElement>('[data-far]')) : [];
      keys = parts.flatMap((p) => Array.from(p.querySelectorAll<HTMLElement>('[data-pad="booster"] .pad__keyline')));
      simple = false;
    }
    const far = towerSimple(f, world.tune.towerFar, simple);
    if (far !== simple) { simple = far; for (const p of parts) p.classList.toggle('pad--far', far); }
    const d = devicePixelRatio || 1, go = geo.farGo(), axis = world.dims.pad.x + go.x, foot = geo.artY(29.56) + go.y, one = Math.max(1, Math.round(f * d)) / d;
    /** A length from the axis or the foot, put on the grid as seen, back in the drawing's px. */
    const grid = (v: number, from: number) => (Math.round((from + v * f) * d) / d - from) / f;
    let odd = false;
    for (const e of lines) {
      const near = f === 1;
      if (e.dataset.rail) { const x = Number(e.dataset.rail); e.setAttribute('x', near ? String(x) : grid(x, axis).toFixed(3)); e.setAttribute('width', near ? '1' : (one / f).toFixed(3)); continue; }
      const y = Number(e.dataset.rung), top = y === -44;
      e.setAttribute('y', near ? String(y) : grid(y, foot).toFixed(3)); e.setAttribute('height', near ? '1' : (one / f).toFixed(3));
      if (!top) { e.style.opacity = odd && f < 0.78 ? '0' : ''; odd = !odd; }
    }
    const show = f === 1 ? '' : smooth(clamp((f - 0.72) / 0.16, 0, 1)).toFixed(2);
    for (const e of braces) e.style.opacity = show;
    // the far tower's rungs: from the left rail's edge to the right rail's, each a whole number of device px under the top rung; none under the mast's foot
    if (f !== 1 && world.tune.towerFar > 0) {
      const { one: thick, pitch } = farRungs(f, d), x0 = grid(8, axis), x1 = grid(12, axis) + thick / f, top = grid(-44, foot);
      rungs.forEach((e, k) => {
        const y = top + ((k + 1) * pitch) / f;
        e.style.display = y > -2 ? 'none' : '';
        e.setAttribute('x', x0.toFixed(3)); e.setAttribute('width', (x1 - x0).toFixed(3)); e.setAttribute('y', y.toFixed(3)); e.setAttribute('height', (thick / f).toFixed(3));
      });
    }
    // a booster in the far tower's arms takes the keyline the falling one had: how much of it at this size (the stylesheet has the tune), as wide on the page
    const key = padKeyline(f);
    for (const e of keys) {
      e.style.setProperty('--pad-key', key < 0.005 ? '' : key.toFixed(2));
      e.style.strokeWidth = key < 0.005 ? '' : `${((2 * KEYLINE.px) / f).toFixed(2)}px`;
    }
  };
  const draw = () => {
    const size = world.far * world.zoom;
    if (Math.abs(size - drawn) < 0.0015 && (size !== 1 || drawn === 1)) return;
    if (!parts.length || !parts[0]!.isConnected) parts = Array.from(document.querySelectorAll<HTMLElement>(`${r.at.current.pill} .pad`));
    drawn = size;
    // down into the distance: its foot goes behind the button's top edge, so what is under that line is cut off (a long way off it stops short of the edge: core/view)
    const go = geo.farGo(), near = drawn === 1;
    for (const p of parts) {
      p.style.scale = near ? '' : drawn.toFixed(4); p.style.translate = near ? '' : `${go.x.toFixed(2)}px ${go.y.toFixed(2)}px`;
      p.style.clipPath = near ? '' : `inset(-100% -100% ${(go.y / drawn).toFixed(2)}px -100%)`;
    }
    const seen = smooth(clamp((world.far - GONE - 0.03) / 0.15, 0, 1));
    for (const p of parts) p.style.opacity = seen === 1 ? '' : seen.toFixed(3);
    mast(drawn);
  };
  /** Each frame, before the booster's: its path ends at the arms where they look to be. */
  const frame = (dt: number) => {
    const up = seq.s.booster && (ship.phase === 'chase' || ship.phase === 'land') ? Math.max(0, geo.catchY() - (ship.orbit.on ? ship.orbit.cy : ship.y)) : 0; // (in orbit, the orbit's height: the pad does not sway with it)
    // With the planet's place close by the pad, the arc still has to end far from it: the pad goes on away, out of sight.
    const low = seq.s.booster && ship.phase === 'chase' ? scrollTarget.low * smooth(clamp((ship.arc.s - 0.45) / 0.5, 0, 1)) : 0;
    const want = lerp(farAt(up, world.tune.padFar), GONE, low);
    // the stars sink past too, the near ones most
    scrollTarget.climb += (up - scrollTarget.climb) * (1 - Math.exp(-dt / 0.25));
    world.far = ship.phase === 'pad' ? 1 : world.far + (want - world.far) * (1 - Math.exp(-dt / (want > world.far + 0.1 ? 0.5 : 0.12)));
    if (Math.abs(world.far - 1) < 0.002) world.far = 1;
    // A launch is looked at from close in: the view comes in on the stack as it lights, and is back out before it has climbed far (3D only; --rocket-launch-zoom 1 is off).
    const z = world.tune.launchZoom, since = r.time.clock - ship.launchT;
    world.zoom = z > 1.01 && seq.s.booster && ship.phase === 'chase' && world.r3dCfg >= 0.5 && !!scrollTarget.gl && since >= 0 && since < ZOOM.out[1]
      ? 1 + (z - 1) * easeOut(clamp(since / ZOOM.in, 0, 1)) * (1 - smooth(clamp((since - ZOOM.out[0]) / (ZOOM.out[1] - ZOOM.out[0]), 0, 1))) : 1;
    draw();
  };
  /** Home: near, whatever it was. */
  const near = () => { world.far = 1; world.zoom = 1; draw(); };
  return { frame, near };
}
