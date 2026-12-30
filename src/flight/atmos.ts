/**
 * The air a launch goes through: smoke that rolls out from under the stack and stands round the tower, a few thin clouds it climbs through,
 * and the pulses of its engines, shimmers that run out through the smoke and the clouds and push them aside as they pass. One small canvas over the strip by the pad. It
 * is there from ignition until the rocket is out of the air and the last smoke has gone; the rest of the time it is not drawn at all.
 */
import { clamp, lerp, smooth } from '../core/math';
import { CLOUDS, CLOUD_SWEEP, cloudsLeft, padShift, seen, type View } from '../core/view';
import type { Rig } from './rig';

/** The strip, px: how far left of the pad it goes, and how far above it. */
const LEFT = 230, UP = 470;
/** The most smoke at once. */
const MOST = 170;
/** The pulses: seconds after ignition for those on the pad, and the share of the climb to the parting at which each of the rest leaves the rocket. */
const THUMPS = [0.2, 0.9, 1.7], BOOMS = [0.3, 0.5];

type Billow = { x: number; y: number; vx: number; vy: number; r0: number; r1: number; t: number; life: number; tone: number };
/** `h` its height and `across` its place, as from the ground; x, y and k as seen now. */
type Pulse = { across: number; h: number; k: number; x: number; y: number; t: number; flat: number; max: number; life: number; a: number };

export function createAtmos(r: Rig) {
  const { ship, world, seq, geo } = r;
  const { layerEl } = r.els;
  let canvas: HTMLCanvasElement | null = null, g: CanvasRenderingContext2D | null = null, dpr = 1, W = 0, H = 0, left = 0, top = 0;
  let on = false, clear = 1, age = 0, owed = 0, thumps = 0, booms = 0, seenLaunch = -1e9;
  let ink = [28, 27, 25], paper = [252, 251, 247];
  let smoke: Billow[] = [], pulses: Pulse[] = [];
  let bits: { x: number; y: number; r: number; c: number; dx: number; dy: number }[] = [];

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
  /** Ink over paper at a strength, as a solid colour. */
  const tone = (k: number, a: number) => `rgba(${ink.map((v, i) => Math.round(lerp(paper[i], v, k))).join(',')},${a.toFixed(3)})`;

  const begin = () => {
    if (!canvas) {
      canvas = document.createElement('canvas'); canvas.className = 'rocket__air';
      layerEl.prepend(canvas); g = canvas.getContext('2d');
      const cs = getComputedStyle(r.docEl);
      ink = rgb(cs.getPropertyValue('--ink') || '#1c1b19', ink); paper = rgb(cs.getPropertyValue('--paper') || '#fcfbf7', paper);
    }
    const pad = world.dims.pad, foot = geo.artY(29.56);
    dpr = Math.min(2, devicePixelRatio || 1);
    left = Math.max(0, Math.round(pad.x - LEFT)); top = Math.max(0, Math.round(foot - UP));
    W = world.dims.cw - left; H = Math.round(foot) - top;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.cssText = `left:${left}px;top:${top}px;width:${W}px;height:${H}px;display:block`;
    puffs.clear(); on = true; clear = 1; age = 0; owed = 0; thumps = booms = 0; smoke = []; pulses = [];
    bits = CLOUDS.flatMap(([, , w], c) => Array.from({ length: 11 }, (_, i) => {
      const u = (i / 10) * 2 - 1 + (Math.random() - 0.5) * 0.16;
      return { x: u * w, y: -(Math.max(0, 1 - u * u) * w * 0.12 * Math.random() * 2), r: w * (0.2 + 0.26 * Math.max(0, 1 - u * u) * (0.6 + Math.random() * 0.7)), c, dx: 0, dy: 0 };
    }));
  };
  const end = () => { on = false; smoke = []; pulses = []; if (canvas) canvas.style.display = 'none'; };

  const billow = (x: number, y: number, vx: number, vy: number, r0: number, r1: number, life: number) => {
    if (smoke.length < MOST) smoke.push({ x, y, vx, vy, r0, r1, t: 0, life, tone: 0.1 + Math.random() * 0.17 });
  };
  /** How hard a pulse pushes a point outward now, px: only as its front goes by. */
  const shove = (x: number, y: number) => {
    let px = 0, py = 0;
    for (const p of pulses) {
      const k = p.t / p.life, R = p.max * p.k * (1 - (1 - k) ** 2), dx = x - p.x, dy = (y - p.y) / p.flat, d = Math.hypot(dx, dy) || 1;
      const f = 7 * p.a * (1 - k) * Math.exp(-(((d - R) / 11) ** 2));
      px += (dx / d) * f; py += (dy / d) * f * 0.7;
    }
    return [px, py] as const;
  };

  /** Each frame, after the ship has moved. */
  const frame = (dt: number) => {
    const launched = ship.phase === 'chase' && seq.s.booster && ship.launchT > -1e8;
    if (launched && ship.launchT !== seenLaunch) { seenLaunch = ship.launchT; if (world.tune.atmos > 0) begin(); }
    if (!on) return;
    if (!g || r.openRef.current || ship.phase === 'pad') { end(); return; }
    age += dt;
    const k = world.tune.atmos, pad = world.dims.pad, foot = geo.artY(29.56), up = geo.parkY() - ship.y, stacked = seq.s.stacked && ship.phase === 'chase';
    const rise = up / world.tune.stageUp, f = world.far, go = padShift(f), axis = pad.x + go.x, base = foot + go.y, view: View = { far: f, size: (ship.sCur * ship.zK) / geo.sPad(), up: foot - ship.y };
    // the engines on the pad: smoke rolls out both ways along the button and stands up round the tower; higher up, a column under the flame
    if (stacked && up < 150) {
      const n = geo.nozzle(2), low = clamp(1 - up / 70, 0, 1);
      owed += dt * k * (low > 0 ? 70 : 26);
      while (owed >= 1) {
        owed -= 1;
        if (Math.random() < low) {
          const side = Math.random() < 0.56 ? -1 : 1, far = Math.random();
          billow(pad.x + side * (3 + far * 14), foot - 2 - Math.random() * 5, side * (16 + far * 48), -(8 + Math.random() * 38), 4.5, 12 + Math.random() * 11, 2.4 + Math.random() * 1.9);
        } else billow(pad.x + (n.x - axis) / f + (Math.random() - 0.5) * 7, foot + (n.y - base) / f + 5 + Math.random() * 9, (Math.random() - 0.5) * 16, 6 + Math.random() * 12, 2.5, 8 + Math.random() * 6, 1.5 + Math.random() * 1.1);
      }
    } else owed = 0;
    while (stacked && thumps < THUMPS.length && age > THUMPS[thumps]) { thumps++; pulses.push({ across: 0, h: 4, k: 1, x: pad.x, y: foot - 4, t: 0, flat: 0.85, max: 330, life: 1.5, a: 0.9 }); }
    while (stacked && booms < BOOMS.length && rise > BOOMS[booms]) { booms++; pulses.push({ across: ship.x - pad.x, h: (foot - ship.y - 12) / f, k: 1, x: ship.x, y: ship.y + 12, t: 0, flat: 0.6, max: 130, life: 1, a: 1 }); }
    for (const p of pulses) {
      const at = p.h > 10 ? seen(view, p.across, p.h) : { across: go.x, height: p.h * f - go.y, k: f };
      p.t += dt; p.x = pad.x + at.across; p.y = foot - at.height; p.k = at.k;
    }
    pulses = pulses.filter((p) => p.t < p.life);

    g.setTransform(dpr, 0, 0, dpr, -left * dpr, -top * dpr);
    g.clearRect(left, top, W, H);
    // the clouds: small ahead of it, big as it goes by, then left behind with the pad
    // (and gone for good a second after it heads home, or once it has hung about low down for a while)
    if (ship.phase !== 'chase' || age > 7 || ship.arc.s > 0.75) clear = Math.max(0, clear - dt / 1.2);
    const thin = clear * smooth(clamp(age / 1.4, 0, 1)) * cloudsLeft(rise) * Math.min(1, k);
    if (thin > 0.004) {
      const seenAt = CLOUDS.map(([cx, cy, , near], c) => seen(view, cx - age * (2 + c * 0.8), cy * world.tune.stageUp, near, near + CLOUD_SWEEP));
      for (const pass of [0, 1]) for (const b of bits) {
        const c = seenAt[b.c], r = b.r * c.k, x = pad.x + c.across + b.x * c.k, y = foot - c.height + b.y * c.k, [sx, sy] = shove(x, y);
        // pushed aside at once, drifting back slowly
        if (!pass) { const back = Math.exp(-dt / 0.55); b.dx = Math.abs(sx) > Math.abs(b.dx) ? sx : b.dx * back; b.dy = Math.abs(sy) > Math.abs(b.dy) ? sy : b.dy * back; }
        const lit = Math.min(1, Math.hypot(sx, sy) / 5), edge = smooth(clamp((x - left) / 40, 0, 1));
        if (pass) stamp(0, 0.6 * thin * edge, x + b.dx, y + b.dy - r * 0.3, r * 1.35, r * 0.6);
        else stamp(0.24 + 0.2 * lit, 0.42 * thin * edge, x + b.dx, y + b.dy, r * 1.7, r * 0.72);
      }
    }
    // the smoke, older under newer: a dark edge below, pale on top. It belongs to the pad: it fills out in its first second and from
    // then on is as big as the tower looks
    for (const b of smoke) {
      b.t += dt;
      const slow = Math.exp(-dt * 0.95); b.vx *= slow; b.vy *= Math.exp(-dt * 0.35); b.x += b.vx * dt; b.y += b.vy * dt;
    }
    smoke = smoke.filter((b) => b.t < b.life);
    for (const b of smoke) {
      const q = b.t / b.life, R = lerp(b.r0, b.r1, 1 - (1 - Math.min(1, b.t / 0.9)) ** 3) * f, [sx, sy] = shove(axis + (b.x - pad.x) * f, base + (b.y - foot) * f);
      const x = axis + (b.x - pad.x) * f + sx, y = Math.min(base + (b.y - foot) * f + sy, foot - R * 1.3), a = Math.min(1, b.t / 0.12) * (1 - q) ** 1.1;
      stamp(b.tone + 0.2, 0.8 * a, x, y, R * 1.3);
      stamp(b.tone * 0.5, 0.72 * a, x - R * 0.2, y - R * 0.3, R * 0.98);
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
    if (!smoke.length && !pulses.length && age > 2 && thin <= 0.004) end();
  };
  return { frame, end, busy: () => on, dispose: () => { end(); canvas?.remove(); canvas = null; } };
}
