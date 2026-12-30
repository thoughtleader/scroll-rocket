/**
 * The air over the pad: a few thin clouds that are always on their way across it, the water that floods the pad just before a launch, the smoke
 * that is thrown out from under the stack to both sides and stands up in two banks with the stack in the clear between them, and the pulses of
 * its engines, shimmers that run out through the smoke and the clouds and push them aside as they pass.
 * One small canvas over the strip by the pad. The clouds are there before anything happens and drift the whole time; a launch climbs through them,
 * a landing comes down through them. While the rocket is up and away, nothing is drawn at all.
 */
import { clamp, lerp, smooth } from '../core/math';
import { mayLaunch } from '../core/pad';
import { PLUME, delugeOn, plumeGap } from '../core/scene';
import { CLOUDS, CLOUD_SWEEP, cloudsLeft, padShift, seen, type View } from '../core/view';
import type { Rig } from './rig';

/** The strip, px: how far left of the pad it goes, and how far above it. */
const LEFT = 230, UP = 470;
/**
 * The sky: how many clouds at once, their pace across (px a second, as from the ground), and how big one is at the back of its way (where it comes
 * in, on the right) and at the front (where it leaves, on the left). Each goes one straight line, right to left and toward you, at one pace.
 */
const SKY = { few: 5, many: 7, pace: [7, 13], back: 0.6, front: 1.2 } as const;
/** How often the sky is drawn while nothing else moves (ms), and the gap (s) after which it is a new sky. */
const IDLE_MS = 90, NEW_SKY = 4;
/** The most the view may move a cloud sideways from its own place, px: the ones far out to the side are not flung about as the rocket goes by. */
const SIDE = 26;
/** The most smoke at once, the most streaks of the deluge's water, and how many heads each bank of smoke stands up in. */
const MOST = 210, WET = 72, HEADS = 4;
/** The pulses: seconds after ignition for those on the pad, and the share of the climb to the parting at which each of the rest leaves the rocket. */
const THUMPS = [0.2, 0.9, 1.7], BOOMS = [0.3, 0.5];

/**
 * A puff of smoke, at the pad's own size. `side` is the bank it belongs to (-1 left, 1 right; 0: the column under the flame, which the channel
 * does not hold off), `out` the drift it slows to (px a second) at the rate `drag`, `lift` how fast it comes to rise (at the rate `ease`),
 * `flat` how low it lies (1: round).
 */
type Billow = { x: number; y: number; vx: number; vy: number; r0: number; r1: number; t: number; life: number; tone: number; side: number; out: number; drag: number; lift: number; ease: number; flat: number };
/** A streak of the deluge's water: thrown out low, it falls back onto the pad and lies there as mist. `w` is half its width, `fly` the share of its life it is a streak for. */
type Spray = { x: number; y: number; vx: number; vy: number; t: number; life: number; w: number; fly: number };
/** `h` its height and `across` its place, as from the ground; x, y and k as seen now. */
type Pulse = { across: number; h: number; k: number; x: number; y: number; t: number; flat: number; max: number; life: number; a: number };
/** A puff of a cloud: its place in it, its size, where it is in its slow swell, and how far a pulse has pushed it. */
type Bit = { x: number; y: number; r: number; ph: number; dx: number; dy: number };
/** `x` across from the pad as from the ground, `share` its height (of the climb to the parting), `w` its half width, `deep` how much farther back or nearer than the rest it goes. */
type Cloud = { x: number; share: number; w: number; near: number; deep: number; v: number; bits: Bit[]; ax: number; ay: number; k: number };

/**
 * `tick` every `ms`, with no timer at all while the tab is hidden or motion is reduced: the two events bring it back. `onMotion` hears each change
 * of the motion setting, before the timer starts or after it stops. Returns what ends it for good.
 */
export function quietTicker(tick: () => void, ms: number, doc: Pick<Document, 'hidden' | 'addEventListener' | 'removeEventListener'>, calm: Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'>, onMotion: (reduced: boolean) => void) {
  let timer: ReturnType<typeof setInterval> | undefined;
  const set = () => {
    const rest = doc.hidden || calm.matches;
    if (rest && timer !== undefined) { clearInterval(timer); timer = undefined; }
    else if (!rest && timer === undefined) timer = setInterval(tick, ms);
  };
  const motion = () => { onMotion(calm.matches); set(); };
  doc.addEventListener('visibilitychange', set);
  calm.addEventListener('change', motion);
  set();
  return () => { doc.removeEventListener('visibilitychange', set); calm.removeEventListener('change', motion); clearInterval(timer); timer = undefined; };
}

export function createAtmos(r: Rig) {
  const { ship, world, seq, geo, cnt, time } = r;
  const { layerEl } = r.els;
  let canvas: HTMLCanvasElement | null = null, g: CanvasRenderingContext2D | null = null, dpr = 1, W = 0, H = 0, left = 0, top = 0;
  let on = false, clear = 1, age = 1e9, owed = 0, thumps = 0, booms = 0, seenLaunch = -1e9, zoomed = 1;
  let lx = NaN, lf = NaN, lw = NaN, drawnAt = -1e9, sky: Cloud[] = [], stale = false, swell = 0, eye = NaN, blank = true;
  let ink = [28, 27, 25], paper = [252, 251, 247];
  let pulses: Pulse[] = [];
  // The smoke and the water are two fixed pools, the live ones first (`nS`, `nW` of them) and the smoke oldest first: nothing is made while it flies.
  const smoke: Billow[] = Array.from({ length: MOST }, () => ({ x: 0, y: 0, vx: 0, vy: 0, r0: 0, r1: 0, t: 0, life: 1, tone: 0, side: 0, out: 0, drag: 0, lift: 0, ease: 0, flat: 1 }));
  const spray: Spray[] = Array.from({ length: WET }, () => ({ x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 1, w: 1, fly: 0.5 }));
  /** `flow`: how hard the water runs (0 to 1); `wake`: how high the stack's bells were a moment ago; `white` and `haze`: the water's two shades. */
  let nS = 0, nW = 0, flow = 0, wet = 0, wake = 0, white = -0.04, haze = 0.13, pX = 0, pY = 0;
  /** The heads of the two banks, left then right: how far out each stands and how high it goes (0 to 1). New at every launch, so no two plumes are alike. */
  const headFar = new Float32Array(HEADS * 2), headHigh = new Float32Array(HEADS * 2);
  const heads = () => {
    for (let i = 0; i < HEADS * 2; i++) { headFar[i] = ((i % HEADS) + Math.random()) / HEADS; headHigh[i] = 0.35 + 0.5 * Math.random(); }
    // (one on each side is the tall one)
    for (const at of [0, HEADS]) headHigh[at + Math.floor(Math.random() * HEADS)] = 0.9 + 0.1 * Math.random();
  };

  const rgb = (css: string, d: number[]) => {
    const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    if (!probe) return d;
    probe.fillStyle = css; probe.fillRect(0, 0, 1, 1);
    return Array.from(probe.getImageData(0, 0, 1, 1).data.slice(0, 3));
  };
  /** A soft round puff per shade (0 paper to 1 ink), drawn once and stamped: solid in the middle, gone at its edge. */
  const puffs = new Map<number, HTMLCanvasElement>();
  const puff = (shade: number) => {
    const k = Math.round(shade * 25) / 25, had = puffs.get(k);
    if (had) return had;
    const c = document.createElement('canvas'); c.width = c.height = 96;
    const x = c.getContext('2d');
    if (x) {
      const gr = x.createRadialGradient(48, 48, 0, 48, 48, 48);
      gr.addColorStop(0, tone(k, 1)); gr.addColorStop(0.5, tone(k, 0.86)); gr.addColorStop(0.78, tone(k, 0.34)); gr.addColorStop(1, tone(k, 0));
      x.fillStyle = gr; x.fillRect(0, 0, 96, 96);
    }
    puffs.set(k, c);
    return c;
  };
  const stamp = (shade: number, a: number, x: number, y: number, rx: number, ry = rx) => {
    if (!g || a < 0.004) return;
    g.globalAlpha = Math.min(1, a); g.drawImage(puff(shade), x - rx, y - ry, rx * 2, ry * 2);
  };
  /** Ink over paper at a strength, as a solid colour (under 0: whiter than the paper). */
  const tone = (k: number, a: number) => `rgba(${ink.map((v, i) => clamp(Math.round(lerp(paper[i], v, k)), 0, 255)).join(',')},${a.toFixed(3)})`;

  /** The canvas over the strip, laid out afresh whenever the pad has moved. */
  const layout = () => {
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.className = 'rocket__air';
      layerEl.prepend(canvas); g = canvas.getContext('2d');
      const cs = getComputedStyle(r.docEl);
      ink = rgb(cs.getPropertyValue('--ink') || '#1c1b19', ink); paper = rgb(cs.getPropertyValue('--paper') || '#fcfbf7', paper);
      puffs.clear();
      // (water is the brightest thing here: whiter than a light page; on a dark one it is the ink's side that is bright)
      const day = paper[0] + paper[1] + paper[2] > ink[0] + ink[1] + ink[2];
      white = day ? -0.04 : 0.84; haze = day ? 0.24 : 0.5;
    }
    const pad = world.dims.pad, foot = geo.artY(29.56);
    lx = pad.x; lf = foot; lw = world.dims.cw;
    dpr = Math.min(2, devicePixelRatio || 1);
    left = Math.max(0, Math.round(pad.x - LEFT)); top = Math.max(0, Math.round(foot - UP));
    W = world.dims.cw - left; H = Math.round(foot) - top;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    // (it shows while the rest of the layer is hidden: the sky is there when nothing flies)
    canvas.style.cssText = `left:${left}px;top:${top}px;width:${W}px;height:${H}px;display:none;visibility:visible`; zoomed = 1; blank = true;
  };
  const show = (yes: boolean) => { if (canvas && blank === yes) { blank = !yes; canvas.style.display = yes ? 'block' : 'none'; } };
  const end = () => { on = false; nS = nW = 0; flow = wet = 0; pulses = []; show(false); };

  /** The ends of a cloud's way, across from the pad as from the ground: in from beyond the window's right edge, out past the strip's left. */
  const way = () => ({ inn: world.dims.cw - world.dims.pad.x + 40 + SIDE, out: -(LEFT + 40 + SIDE) });
  /** A new cloud at `x`: its own size, shape, pace and depth, at a height the others have left free. */
  const cloud = (x: number): Cloud => {
    const [, , w0, n0] = CLOUDS[Math.floor(Math.random() * CLOUDS.length)], w = w0 * (0.8 + Math.random() * 0.5), n = 8 + Math.floor(Math.random() * 5);
    let share = 0.5, best = -1;
    for (let i = 0; i < 4; i++) {
      const at = 0.5 + Math.random() * 0.44, room = sky.reduce((m, c) => Math.min(m, Math.abs(c.share - at) + Math.abs(c.x - x) / 900), 1);
      if (room > best) { best = room; share = at; }
    }
    const bits = Array.from({ length: n }, (_, i) => {
      const u = (i / (n - 1)) * 2 - 1 + (Math.random() - 0.5) * 0.16, dome = Math.max(0, 1 - u * u);
      return { x: u * w, y: -(dome * w * 0.12 * Math.random() * 2), r: w * (0.2 + 0.26 * dome * (0.6 + Math.random() * 0.7)), ph: Math.random() * 6.28, dx: 0, dy: 0 };
    });
    return { x, share, w, near: clamp(n0 * (0.85 + Math.random() * 0.3), 0.8, 1.7), deep: (Math.random() - 0.5) * 0.24, v: lerp(SKY.pace[0], SKY.pace[1], Math.random()), bits, ax: 0, ay: 0, k: 1 };
  };
  /** A whole new sky, already on its way: the clouds spread over the strip, no two alike. */
  const seed = () => {
    const { inn, out } = way(), n = SKY.few + Math.floor(Math.random() * (SKY.many - SKY.few + 1));
    sky = [];
    for (let i = 0; i < n; i++) sky.push(cloud(lerp(out, inn, (i + 0.15 + Math.random() * 0.7) / n)));
  };
  /** How far along its way a cloud is: 0 at the back (coming in), 1 at the front (leaving). */
  const along = (c: Cloud, inn: number, out: number) => clamp((inn - c.x) / (inn - out) + c.deep, 0, 1);

  /** A new puff of smoke, if there is room for one. Left to itself (the column under the flame) it only slows; a bank's is thrown out, slows to a drift and rises. */
  const billow = (x: number, y: number, vx: number, vy: number, r0: number, r1: number, life: number, side = 0, out = 0, drag = 0.95, lift = 0, ease = 0.35, flat = 1, tone = 0.1 + Math.random() * 0.17) => {
    if (nS >= MOST) return;
    const b = smoke[nS++];
    b.x = x; b.y = y; b.vx = vx; b.vy = vy; b.r0 = r0; b.r1 = r1; b.t = 0; b.life = life; b.tone = tone; b.side = side; b.out = out; b.drag = drag; b.lift = lift; b.ease = ease; b.flat = flat;
  };
  /** How hard a pulse pushes a point outward now, px (into `pX`, `pY`): only as its front goes by. */
  const push = (x: number, y: number) => {
    pX = pY = 0;
    for (const p of pulses) {
      const k = p.t / p.life, R = p.max * p.k * (1 - (1 - k) ** 2), dx = x - p.x, dy = (y - p.y) / p.flat, d = Math.hypot(dx, dy) || 1;
      const f = 7 * p.a * (1 - k) * Math.exp(-(((d - R) / 11) ** 2));
      pX += (dx / d) * f; pY += (dy / d) * f * 0.7;
    }
  };
  const shove = (x: number, y: number) => { push(x, y); return [pX, pY] as const; };

  /** Each frame, after the ship has moved (and now and then while nothing moves: the sky goes on drifting). */
  const frame = (dt: number) => {
    drawnAt = performance.now();
    const launched = ship.phase === 'chase' && seq.s.booster && ship.launchT > -1e8;
    if (launched && ship.launchT !== seenLaunch) { seenLaunch = ship.launchT; age = 0; owed = 0; thumps = booms = 0; wake = 0; heads(); }
    if (!seq.s.booster || seq.s.mode !== 'fly' || world.tune.atmos <= 0 || !world.dims.pad.ok || r.openRef.current) { if (on) end(); return; }
    if (!canvas || Math.abs(world.dims.pad.x - lx) > 0.5 || Math.abs(geo.artY(29.56) - lf) > 0.5 || world.dims.cw !== lw) layout();
    if (!g) return;
    if (!on) { on = true; clear = ship.phase === 'chase' ? 0 : 1; seed(); }
    age += dt; swell += dt;
    if (canvas && zoomed !== world.zoom) { zoomed = world.zoom; canvas.style.transformOrigin = `${(world.dims.pad.x - left).toFixed(1)}px ${(geo.artY(29.56) - top).toFixed(1)}px`; canvas.style.scale = zoomed === 1 ? '' : zoomed.toFixed(4); }
    const k = world.tune.atmos, pad = world.dims.pad, foot = geo.artY(29.56), home = ship.phase === 'pad', stacked = seq.s.stacked && ship.phase === 'chase';
    // where the sky is seen from: the ship in flight; at home its seat on the pad, come to gently from wherever the arms caught it
    eye = home && eye === eye ? eye + (geo.parkY() - eye) * (1 - Math.exp(-dt / 0.7)) : home ? geo.parkY() : ship.y;
    const up = geo.parkY() - eye, rise = up / world.tune.stageUp, f = world.far, go = padShift(f), axis = pad.x + go.x, base = foot + go.y;
    const view: View = { far: f, size: home ? 1 : (ship.sCur * ship.zK) / geo.sPad(), up: foot - eye };
    // The deluge: the water comes on a moment before the engines light (the pad knows when: the beat before a scroll launch, the end of the
    // count), bursts out low and wide to both sides, runs on through ignition and goes off once the stack has left.
    const due = seq.s.pre ? seq.s.pre.go - time.clock : cnt.cd === 'count' ? cnt.cd0 + 3 * world.tune.countT - time.clock : Infinity;
    const water = world.tune.deluge > 0 && (stacked || (home && mayLaunch(seq.s))) && delugeOn(due, stacked ? age : -1, up / f);
    flow += ((water ? 1 : 0) - flow) * (1 - Math.exp(-dt / (water ? 0.1 : 0.35)));
    if (flow > 0.02) {
      // (once the engines are lit it is blown out harder and flatter)
      const hot = stacked ? smooth(clamp(age / 0.5, 0, 1)) : 0, reach = 0.85 + 0.15 * world.tune.deluge;
      wet += dt * 130 * flow * Math.min(1.5, world.tune.deluge) * Math.min(1, k);
      while (wet >= 1) {
        wet -= 1;
        if (nW >= WET) continue;
        const s = spray[nW++], side = Math.random() < 0.5 ? -1 : 1, u = Math.random(), v = (80 + 90 * Math.random()) * (1 + 0.4 * hot) * reach, tilt = (0.06 + 0.75 * u * u) * (1 - 0.45 * hot);
        s.x = pad.x + side * (2 + 3 * Math.random()); s.y = foot - 1 - 3 * Math.random(); s.vx = side * v * Math.cos(tilt); s.vy = -v * Math.sin(tilt);
        s.t = 0; s.life = 0.5 + 0.4 * Math.random(); s.w = 1.4 + 1.2 * Math.random(); s.fly = lerp(0.55, 0.3, hot);
      }
    } else wet = 0;
    // The engines on the pad. First a flat skirt of steam, fast along the button to both sides (whiter the more water there is); then the smoke,
    // thrown out along it, which slows, stands up and goes on rising in a bank on each side, the bigger heads the higher. None of it stays in
    // front of the stack. Once the stack is up, a column under the flame, and a little that curls back in to where it stood and hangs there.
    if (stacked && up < 150) {
      const n = geo.nozzle(2), low = clamp(1 - (up / f - 24) / 60, 0, 1), full = smooth(clamp((age - 0.1) / 0.6, 0, 1)), steam = flow * Math.min(1, world.tune.deluge);
      // (a pad close to the window's edge has little room on that side: less goes that way, not as far, in smaller heads)
      const tight = clamp((world.dims.cw - pad.x) / 90, 0.5, 1);
      owed += dt * k * (low > 0 ? 34 + 60 * full : 26);
      while (owed >= 1) {
        owed -= 1;
        const side = Math.random() < (tight < 1 ? 0.6 : 0.5) ? -1 : 1, room = side > 0 ? tight : 1;
        if (Math.random() >= low) {
          if (up / f > 26 && Math.random() < 0.3) billow(pad.x + PLUME.mid + side * (plumeGap(12) + 9 + 14 * Math.random()), foot - 4 - 10 * Math.random(), -side * (10 + 12 * Math.random()), 0, 5, 11 + 6 * Math.random(), 4.5 + 2.5 * Math.random(), side, 0, 1.2, 3 + 5 * Math.random(), 1.2, 0.75, 0.05 + 0.06 * Math.random());
          else billow(pad.x + (n.x - axis) / f + (Math.random() - 0.5) * 7, foot + (n.y - base) / f + 5 + Math.random() * 9, (Math.random() - 0.5) * 16, 6 + Math.random() * 12, 2.5, 8 + Math.random() * 6, 1.5 + Math.random() * 1.1);
        } else if (Math.random() < lerp(0.8, 0.3, full)) {
          billow(pad.x + side * (3 + 4 * Math.random()), foot - 1.5 - 2.5 * Math.random(), side * (130 + 100 * Math.random()) * room, -6 * Math.random(), 2.5, 6 + 4 * Math.random(), 0.8 + 0.7 * Math.random(), side, side * (6 + 8 * Math.random()), 2.8, 2 + 5 * Math.random(), 1.2, 0.5, lerp(0.14, 0.03, steam) + 0.05 * Math.random());
        } else {
          // most of it goes to one head or another of its bank, the rest anywhere between them
          const at = Math.random() < 0.75 ? (side > 0 ? HEADS : 0) + Math.floor(Math.random() * HEADS) : -1;
          const far = at < 0 ? Math.random() : clamp(headFar[at] + (Math.random() - 0.5) * 0.16, 0, 1), high = at < 0 ? Math.random() * 0.7 : headHigh[at] * (0.5 + 0.5 * Math.random());
          // (the first of it is smaller and stays lower: the banks build as the engines come up)
          billow(pad.x + side * (4 + 5 * Math.random()), foot - 2 - 4 * Math.random(), side * (70 + 75 * far) * room, -(2 + 8 * Math.random()), 4, (9 + 11 * high + 5 * Math.random()) * lerp(0.75, 1, full) * lerp(1, room, 0.7), 3.4 + 2.6 * Math.random(), side, side * (2 + 4 * Math.random() + 3 * high), 2.3, (8 + 38 * high) * lerp(0.6, 1, full), 1.2, 1, 0.1 + 0.11 * Math.random() + 0.07 * far);
        }
      }
    } else owed = 0;
    while (stacked && thumps < THUMPS.length && age > THUMPS[thumps]) { thumps++; pulses.push({ across: 0, h: 4, k: 1, x: pad.x, y: foot - 4, t: 0, flat: 0.85, max: 330, life: 1.5, a: 0.9 }); }
    while (stacked && booms < BOOMS.length && rise > BOOMS[booms]) { booms++; pulses.push({ across: ship.x - pad.x, h: (foot - ship.y - 12) / f, k: 1, x: ship.x, y: ship.y + 12, t: 0, flat: 0.6, max: 130, life: 1, a: 1 }); }
    for (const p of pulses) {
      const at = p.h > 10 ? seen(view, p.across, p.h) : { across: go.x, height: p.h * f - go.y, k: f };
      p.t += dt; p.x = pad.x + at.across; p.y = foot - at.height; p.k = at.k;
    }
    pulses = pulses.filter((p) => p.t < p.life);

    // The clouds go on across whatever else happens, each at its own steady pace: in over the right edge small and far back, leftward and nearer
    // all the way, out past the left. One that has left comes in again as a new cloud.
    const { inn, out } = way();
    for (let i = 0; i < sky.length; i++) {
      const c = sky[i];
      c.x -= c.v * lerp(0.8, 1.25, along(c, inn, out)) * dt;
      if (c.x < out) sky[i] = cloud(inn + Math.random() * 50);
    }
    // Seen from the pad and on the way up and down: small ahead of the rocket, big as it goes by, then left behind with the pad. Gone once it is up and
    // away (a second after it heads on, or when it has hung about low down for a while), and there again for the way home, as a new sky.
    const there = ship.phase !== 'chase' || (launched && age <= 7 && ship.arc.s <= 0.75);
    clear = there ? Math.min(1, clear + dt / 0.9) : Math.max(0, clear - dt / 1.2);
    const thin = clear * cloudsLeft(rise) * Math.min(1, k);
    if (thin <= 0.004) {
      stale = true;
      if (!nS && !nW && !pulses.length) { show(false); return; }
    } else if (stale) { stale = false; seed(); }
    show(true);
    g.setTransform(dpr, 0, 0, dpr, -left * dpr, -top * dpr);
    g.clearRect(left, top, W, H);
    if (thin > 0.004) {
      // Their way down past the rocket begins gently: none of it while the stack is still on the pad, all of it by the time it is well up
      // (and the other way round as it comes home), so nothing lurches when it lifts.
      const sweep = smooth(clamp(rise / 0.6, 0, 1));
      for (const c of sky) {
        const z = along(c, inn, out), s = seen(view, 0, c.share * world.tune.stageUp * lerp(0.9, 1, z), c.near, (c.near + CLOUD_SWEEP) * sweep);
        // (sideways the view spreads them from the pad's axis as the rocket comes up to them, but only so far)
        c.ax = pad.x + s.across + c.x + SIDE * Math.tanh((c.x * 0.55 * c.near * (s.k - 1)) / SIDE); c.ay = foot - s.height; c.k = s.k * lerp(SKY.back, SKY.front, z);
      }
      for (const pass of [0, 1]) for (const c of sky) for (const b of c.bits) {
        // (each puff swells and settles a little, slowly, so a cloud is never quite the same shape)
        const r = b.r * c.k, x = c.ax + (b.x + Math.sin(swell * 0.31 + b.ph) * 0.05 * c.w) * c.k, y = c.ay + (b.y + Math.cos(swell * 0.23 + b.ph * 1.7) * 0.03 * c.w) * c.k;
        if (x + r * 1.7 < left || y - r > foot) continue;
        const [sx, sy] = shove(x, y);
        // pushed aside as a pulse goes through (leaning into it, not jumping), drifting back slowly
        if (!pass) { const back = Math.exp(-dt / 0.55), to = 1 - Math.exp(-dt / 0.12); b.dx = Math.abs(sx) > Math.abs(b.dx) ? b.dx + (sx - b.dx) * to : b.dx * back; b.dy = Math.abs(sy) > Math.abs(b.dy) ? b.dy + (sy - b.dy) * to : b.dy * back; }
        const lit = Math.min(1, Math.hypot(sx, sy) / 5), edge = smooth(clamp((x - left) / 40, 0, 1));
        if (pass) stamp(0, 0.6 * thin * edge, x + b.dx, y + b.dy - r * 0.3, r * 1.35, r * 0.6);
        else stamp(0.24 + 0.2 * lit, 0.42 * thin * edge, x + b.dx, y + b.dy, r * 1.7, r * 0.72);
      }
    }
    // the smoke, older under newer: a dark edge below, pale on top. It belongs to the pad: it fills out in its first second, goes on swelling
    // slowly, and is as big as the tower looks. What stands in a bank keeps out of the channel round the stack (eased out of it as it grows,
    // never jumped), until the stack has gone by and the channel shuts behind it.
    wake += (Math.max(0, up) / f - wake) * (1 - Math.exp(-dt / PLUME.curl));
    const cool = Math.exp(-dt * 0.22), give = 1 - Math.exp(-dt / 0.12), mid = pad.x + PLUME.mid;
    let kept = 0;
    for (let i = 0; i < nS; i++) {
      const b = smoke[i];
      b.t += dt;
      if (b.t >= b.life) continue;
      b.vx += (b.out - b.vx) * (1 - Math.exp(-dt * b.drag)); b.vy += (-b.lift - b.vy) * (1 - Math.exp(-dt * b.ease)); b.lift *= cool; b.x += b.vx * dt; b.y += b.vy * dt;
      if (kept !== i) { smoke[i] = smoke[kept]; smoke[kept] = b; }
      kept++;
    }
    nS = kept;
    // (the flame lights what is near it: paler, and from the flame's side)
    const glow = stacked ? smooth(clamp(age / 0.6, 0, 1)) : 0, bells = Math.max(0, up) / f;
    for (let i = 0; i < nS; i++) {
      const b = smoke[i], q = b.t / b.life, Rp = lerp(b.r0, b.r1, 1 - (1 - Math.min(1, b.t / (b.side ? 0.5 + b.r1 * 0.07 : 0.9))) ** 3) * (1 + 0.06 * b.t), R = Rp * f;
      if (b.side) {
        const edge = mid + b.side * (plumeGap(Math.max(foot - b.y, Rp * 1.3 * b.flat), wake) + Rp * 1.05);
        if ((b.x - edge) * b.side < 0) b.x += (edge - b.x) * give;
      }
      push(axis + (b.x - pad.x) * f, base + (b.y - foot) * f);
      const x = axis + (b.x - pad.x) * f + pX, y = Math.min(base + (b.y - foot) * f + pY, foot - R * 1.3 * b.flat), a = Math.min(1, b.t / 0.12) * (1 - q) ** 1.1;
      const lit = glow * clamp(1 - Math.hypot(b.x - pad.x, foot - b.y - bells) / 60, 0, 1), to = b.side || (b.x < pad.x ? -1 : 1);
      stamp(b.tone + 0.22 - 0.13 * lit, 0.8 * a, x, y, R * 1.3, R * 1.3 * b.flat);
      stamp(b.tone * 0.5 * (1 - 0.6 * lit), 0.76 * a, x + R * lerp(-0.26, -0.24 * to, lit), y - R * lerp(0.36, 0.14, lit) * b.flat, R * 0.86, R * 0.86 * b.flat);
    }
    // the water over it: each streak along its own way, long and thin while it flies, a low round of mist once it has slowed
    if (nW) {
      const air = Math.exp(-dt * 2.2), ground = Math.exp(-dt * 4);
      kept = 0;
      for (let i = 0; i < nW; i++) {
        const s = spray[i];
        s.t += dt;
        if (s.t >= s.life) continue;
        if (s.y < foot - 1 || s.vy < 0) { s.vx *= air; s.vy += 260 * dt; s.x += s.vx * dt; s.y = Math.min(foot - 1, s.y + s.vy * dt); if (s.y >= foot - 1) s.vy = 0; }
        else { s.vx *= ground; s.x += s.vx * dt; }
        if (kept !== i) { spray[i] = spray[kept]; spray[kept] = s; }
        kept++;
        const q = s.t / s.life, v = Math.hypot(s.vx, s.vy) || 1, fly = 1 - smooth(clamp(q / s.fly, 0, 1)), mist = 3.5 + 8 * q;
        const len = lerp(mist, 3 + v * 0.06, fly) * f, wid = lerp(mist * 0.62, s.w, fly) * f, a = Math.min(1, s.t / 0.04) * (1 - q) ** 1.3 * Math.min(1, k);
        if (a < 0.004) continue;
        const x = axis + (s.x - pad.x) * f, y = Math.min(base + (s.y - foot) * f, foot - wid), c = s.vx / v, n = s.vy / v;
        g.setTransform(c * dpr, n * dpr, -n * dpr, c * dpr, (x - left) * dpr, (y - top) * dpr);
        // (its shade lies under it, whichever way it flies)
        g.globalAlpha = 0.8 * a; g.drawImage(puff(haze), n * wid * 0.7 - len * 1.35, c * wid * 0.7 - wid * 1.5, len * 2.7, wid * 3);
        g.globalAlpha = a; g.drawImage(puff(white), -len, -wid, len * 2, wid * 2);
      }
      nW = kept;
      g.setTransform(dpr, 0, 0, dpr, -left * dpr, -top * dpr);
    }
    // the pulses: nothing in clear air; where there is cloud or smoke a band of light and shade ripples out through it
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-atop';
    for (const p of pulses) {
      const q = p.t / p.life, R = p.max * p.k * (1 - (1 - q) ** 2), w = 20 * p.k + 6, r0 = Math.max(0, R - w * 1.6), a = p.a * Math.min(1, k) * (1 - q) ** 0.8 * Math.min(1, p.t / 0.08);
      const gr = g.createRadialGradient(0, 0, r0, 0, 0, R + w);
      gr.addColorStop(0, tone(0.5, 0)); gr.addColorStop(0.24, tone(0.5, 0.05 * a)); gr.addColorStop(0.42, tone(0, 0.2 * a)); gr.addColorStop(0.6, tone(0.55, 0.15 * a));
      gr.addColorStop(0.78, tone(0, 0.42 * a)); gr.addColorStop(1, tone(0, 0));
      g.save(); g.translate(p.x, p.y); g.scale(1, p.flat); g.fillStyle = gr;
      g.beginPath(); g.arc(0, 0, R + w, 0, 7); g.arc(0, 0, r0, 0, 7, true); g.fill('evenodd'); g.restore();
    }
    g.globalCompositeOperation = 'source-over';
  };
  // While nothing else moves the page's own loop is asleep: the sky is drawn from here, a few times a second (its drift is slow), and not at all in a
  // hidden tab, with motion reduced (no timer runs then) or where the rocket does not fly. After a long gap it is a new sky, but not after reduced motion.
  const quiet = quietTicker(() => {
    const t = performance.now(), gap = (t - drawnAt) / 1000;
    if (gap < 0.06) return;
    if (r.blocked()) { if (on) end(); drawnAt = t; return; }
    if (gap > NEW_SKY) stale = true;
    frame(Math.min(gap, 0.25));
  }, IDLE_MS, document, matchMedia('(prefers-reduced-motion: reduce)'), (reduced) => { if (reduced && on) end(); drawnAt = performance.now(); });
  if (process.env.NODE_ENV !== 'production') (window as unknown as { __air?: () => unknown }).__air = () => ({ far: world.far, eye, y: ship.y, size: (ship.sCur * ship.zK) / geo.sPad(), sky: sky.map((c) => [c.ax, c.ay, c.k]) });
  /** Smoke or a pulse still in the air (the sky alone keeps nothing awake). */
  return { frame, end, busy: () => nS > 0 || nW > 0 || pulses.length > 0, dispose: () => { quiet(); end(); canvas?.remove(); canvas = null; delete (window as unknown as { __air?: unknown }).__air; } };
}
