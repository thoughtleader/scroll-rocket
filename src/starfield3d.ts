/**
 * The star field. Loaded lazily by ScrollTarget after first paint; it owns one small three.js canvas, a fixed strip down the window's
 * right edge, drawn BELOW the planet (the planet canvas is z 901, the target 899) so the planet, its ring and the rocket always cover it.
 *
 * What it is: an illustration, not a night sky. No background fill. Stars are small marks in the page's own inks (ink, muted, accent) on the paper: tiny dots,
 * a few 4-point sparkles, and a very faint dust of sub-pixel specks. No lines: a loose, clumpy "mesh" comes from where the stars are (a Poisson-disc scatter whose
 * density follows gentle noise, so there are soft clumps and voids), from their sizes (mostly specks, a few mid dots, rare sparkles) and from the dust. One `Points` draw.
 *
 * No edge: each star's opacity is the product of
 *   - an irregular elliptical envelope round the planet (and a smaller one round the rocket), with value noise on the radius, fading to zero well before the strip's
 *     left edge (so the canvas edge is never seen);
 *   - a clearance mask built from the page: the rects of every text line, image, video, canvas, svg and button in the strip (padded, blurred), so a star fades out
 *     as it drifts toward text and never sits over it;
 *   - a per-star density threshold (a smoothstep, so turning density down fades stars rather than popping them).
 * Everything is worked out on the CPU for the ~400 stars each frame (a few microseconds) and uploaded as plain attributes, so the shader is only a sprite.
 *
 * Depth: three layers at different world z behind the planet, drawn through the same kind of camera as planet3d (the view window shifted so the planet is on the
 * optical axis). Scrolling moves a layer up the window at its own rate (near 0.30 of the page's speed, far 0.05), the planet's approach swells the layers about it
 * (near ones most), and each layer has its own very slow drift. Stars are wrapped just outside the window, where they are invisible.
 *
 * Twinkle: a handful of "slots" (about 3-6 at once at rate 1) each take a currently visible star and run an eased pulse on it: it swells, brightens and morphs
 * from a dot into a 4-point flare and back. Reduced motion: the field is drawn once, static, no twinkle, no drift, no parallax, no burn.
 */
import {
  BufferAttribute, BufferGeometry, DynamicDrawUsage, Float32BufferAttribute, PerspectiveCamera, Points, Scene, ShaderMaterial, WebGLRenderer,
} from 'three';
import { scrollTarget } from './ScrollTarget';
import { guardContext } from './glContextGuard';
import { webglAvailable } from './webglProbe';

/* ---- the look (named, tweakable) ---- */
/**
 * Layers, far to near (layer 0 is the farthest stars; the last is the dust). Sizes are in CSS px: `speck` is the usual star, `mid` the few bigger dots. The dust is a
 * very faint layer of sub-pixel specks (drawn one device px, at low opacity) that thins out by the same falloff as the stars.
 */
const LAYERS = [
  { n: 190, z: -900, par: 0.05, drift: 0.9, zoom: 0.15, speck: [1.0, 1.7], mid: [2.3, 3.0], alpha: [0.4, 0.72], reach: 1.15, dust: false },
  { n: 140, z: -450, par: 0.14, drift: 1.8, zoom: 0.4, speck: [1.2, 2.0], mid: [2.7, 3.6], alpha: [0.5, 0.85], reach: 1.0, dust: false },
  { n: 80, z: -180, par: 0.3, drift: 3.2, zoom: 0.8, speck: [1.5, 2.4], mid: [3.2, 4.4], alpha: [0.65, 1.0], reach: 0.82, dust: false },
  { n: 460, z: -1100, par: 0.03, drift: 0.5, zoom: 0.1, speck: [0.5, 0.5], mid: [0.5, 0.5], alpha: [0.1, 0.22], reach: 1.1, dust: true },
];
const N = LAYERS.reduce((s, l) => s + l.n, 0);
/** Of the stars (not the dust): the share that are mid dots, and the share that are standing 4-point sparkles (the rest are specks that can flare when they twinkle). */
const MID_SHARE = 0.2, SPARKLE_SHARE = 0.04;
const SPARKLE_SIZE = [7, 11];
/** The flare's size growth and the brightness gain at its peak. */
const FLARE_GROW = 3.0, FLARE_GAIN = 0.6;
/** The strip: its width (px, at most the window's) and the margin past it and the window's top and bottom where a star wraps unseen. */
const STRIP_MAX = 560, WRAP_M = 28;
/** The envelope round the planet (px, before the falloff slider): half widths of the ellipse, and how hard noise bites the radius (0..1). */
const ENV_RX = 400, ENV_RY = 480, ENV_NOISE = 0.5;
/** The envelope round the rocket (px). */
const ENV_ROCKET = 150;
/** The strip's left edge: stars are held to zero over this many px from it, whatever the envelope says. */
const EDGE_FADE = 110;
/** Clearance: mask cell (px), padding round a text line and round a box (px), blur passes, and the mask value where a star is fully gone / fully back. */
const CELL = 8, PAD_TEXT = 10, PAD_BOX = 8, BLUR = 1, MASK_LO = 0.02, MASK_HI = 0.3;
/** The regular re-read of the page's rects takes the browser's idle time, at least this much (ms) at a go, and carries on at the next idle moment; with none to be had it finishes at once. */
const SLICE_MS = 2;
/** Twinkle: slots at rate 1, a pulse's length (s) and the gap before a slot picks again (s). */
const SLOTS = 6, SLOTS_MAX = 14, PULSE = [1.8, 3.4], REST = [0.1, 1.6];
/** A burn brightens stars within this radius (px) of the rocket by up to this much. */
const BURN_R = 230, BURN_GAIN = 0.7;

export type StarfieldCfg = { on: boolean; density: number; fall: number; twinkle: number; parallax: number };
const DEFAULT_CFG: StarfieldCfg = { on: true, density: 1.2, fall: 1, twinkle: 1, parallax: 1 };

type RGB = [number, number, number];
const FALLBACK: { ink: RGB; muted: RGB; accent: RGB } = { ink: [0.1, 0.1, 0.1], muted: [0.42, 0.42, 0.4], accent: [0.84, 0, 0.16] };

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const mod = (a: number, b: number) => ((a % b) + b) % b;
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Smooth value noise, 0..1, from a hash of the integer lattice. */
const hash2 = (x: number, y: number) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

const POINT_VS = /* glsl */ `
  attribute vec3 aCol;
  attribute float aSize;
  attribute float aAlpha;
  attribute float aFlare;
  uniform float uPx;
  varying vec3 vCol; varying float vA; varying float vFlare;
  void main() {
    vCol = aCol; vA = aAlpha; vFlare = aFlare;
    gl_PointSize = max(aSize * uPx, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    if (aAlpha < 0.003) gl_Position = vec4(2.0, 2.0, 2.0, 1.0); // not drawn
  }
`;
const POINT_FS = /* glsl */ `
  varying vec3 vCol; varying float vA; varying float vFlare;
  void main() {
    vec2 p = (gl_PointCoord - 0.5) * 2.0;
    float r = length(p);
    float dotA = 1.0 - smoothstep(0.5, 1.0, r);
    // a 4-point flare: the astroid |x|^0.5 + |y|^0.5 < 1, with a small round core
    vec2 q = sqrt(abs(p));
    float rays = 1.0 - smoothstep(0.62, 1.0, q.x + q.y);
    float core = 1.0 - smoothstep(0.0, 0.3, r);
    float a = mix(dotA, max(rays, core), vFlare) * vA;
    gl_FragColor = vec4(vCol, a);
  }
`;
/** Resolve a CSS colour expression (var(), color-mix()) to sRGB 0..1 with the browser's own computed value. */
function resolveColors(): { ink: RGB; muted: RGB; accent: RGB } {
  const out = { ...FALLBACK };
  const probe = document.createElement('i');
  probe.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden;pointer-events:none';
  document.documentElement.appendChild(probe);
  const cv = document.createElement('canvas');
  cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  if (cx) {
    for (const k of ['ink', 'muted', 'accent'] as const) {
      probe.style.color = '';
      probe.style.color = `var(--${k})`;
      cx.clearRect(0, 0, 1, 1);
      cx.fillStyle = '#ff00ff';
      cx.fillStyle = getComputedStyle(probe).color;
      cx.fillRect(0, 0, 1, 1);
      const d = cx.getImageData(0, 0, 1, 1).data;
      out[k] = [d[0] / 255, d[1] / 255, d[2] / 255];
    }
  }
  probe.remove();
  return out;
}

export interface Starfield { dispose(): void }

type Box = { x0: number; y0: number; x1: number; y1: number; pad: number };
/** Two walks of the page saw the same boxes, give or take the rounding of a scrolled page: the mask made from them stands. */
export const sameBoxes = (a: Box[], b: Box[]) =>
  a.length === b.length && a.every((p, i) => Math.abs(p.x0 - b[i].x0) < 0.5 && Math.abs(p.y0 - b[i].y0) < 0.5 && Math.abs(p.x1 - b[i].x1) < 0.5 && Math.abs(p.y1 - b[i].y1) < 0.5 && p.pad === b[i].pad);

export function mountStarfield(ignore?: string): Starfield | null {
  if (typeof window === 'undefined') return null;
  const docEl = document.documentElement;
  const reduceMQ = matchMedia('(prefers-reduced-motion: reduce)');
  const wideMQ = matchMedia('(min-width: 768px)');

  if (!webglAvailable()) return null;   // no WebGL: no stars, and no console error from three.js for it
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ alpha: true, antialias: false, powerPreference: 'low-power', premultipliedAlpha: true });
  } catch { return null; }
  const glc = renderer.getContext();
  if (!glc || glc.isContextLost()) { renderer.dispose(); return null; }
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'starfield';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;top:0;right:0;z-index:897;pointer-events:none;display:block;visibility:hidden';
  document.body.appendChild(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(20, 1, 100, 6000);

  /* ---- the stars: fixed at build time, so the field is the same every visit ---- */
  const rnd = rng(20261111);
  const sx = new Float32Array(N), sy = new Float32Array(N); // home position in the wrap domain (px): x 0..domW, y 0..domH (set on resize)
  const ux = new Float32Array(N), uy = new Float32Array(N); // the same, as 0..1 fractions
  const layerOf = new Uint8Array(N), rank = new Float32Array(N), base = new Float32Array(N), size = new Float32Array(N), sparkle = new Float32Array(N);
  const tint = new Uint8Array(N), wob = new Float32Array(N);
  {
    // Where they go: a Poisson-disc scatter (no two closer than a radius) whose radius and acceptance follow gentle two-octave noise, so the field has soft clumps (small
    // radius, accepted often) and voids (large radius, accepted rarely) instead of an even sprinkle. Built in a nominal strip, then taken as fractions.
    const NOM_W = 560 + 2 * WRAP_M, NOM_H = 1000 + 2 * WRAP_M;
    const dens = (x: number, y: number, seed: number) => 0.62 * vnoise(x / 230 + seed * 5.3, y / 230 + seed * 2.1) + 0.38 * vnoise(x / 95 + seed * 1.7, y / 95 - seed * 3.9);
    let i = 0;
    LAYERS.forEach((L, li) => {
      const xs: number[] = [], ys: number[] = [];
      const d0 = (L.dust ? 0.3 : 0.64) * Math.sqrt((NOM_W * NOM_H) / L.n);
      let relax = 1;
      for (let tries = 0; xs.length < L.n && tries < 40000; tries++) {
        if (tries > 0 && tries % 4000 === 0) relax *= 0.9;
        const x = rnd() * NOM_W, y = rnd() * NOM_H;
        const q = dens(x, y, li);                       // ~0.1..0.9
        if (rnd() > 0.12 + 0.88 * Math.pow(q, 1.4) * 1.5) continue;    // voids take few stars
        const r = d0 * relax * (1.5 - 0.95 * q);        // clumps pack tighter
        let ok = true;
        for (let k = 0; k < xs.length; k++) { if (Math.hypot(xs[k] - x, ys[k] - y) < r) { ok = false; break; } }
        if (ok) { xs.push(x); ys.push(y); }
      }
      while (xs.length < L.n) { xs.push(rnd() * NOM_W); ys.push(rnd() * NOM_H); }   // packing ran out: top up uniformly
      for (let k = 0; k < L.n; k++, i++) {
        layerOf[i] = li; ux[i] = xs[k] / NOM_W; uy[i] = ys[k] / NOM_H; rank[i] = rnd();
        base[i] = L.alpha[0] + (L.alpha[1] - L.alpha[0]) * rnd();
        const kind = L.dust ? 0 : rnd();                 // < SPARKLE_SHARE a sparkle, then the mid dots, the rest specks
        const isSp = !L.dust && kind < SPARKLE_SHARE, isMid = !L.dust && !isSp && kind < SPARKLE_SHARE + MID_SHARE;
        sparkle[i] = isSp ? 1 : 0;
        size[i] = isSp ? SPARKLE_SIZE[0] + (SPARKLE_SIZE[1] - SPARKLE_SIZE[0]) * rnd() * (0.6 + 0.2 * li)
          : isMid ? L.mid[0] + (L.mid[1] - L.mid[0]) * rnd() : L.speck[0] + (L.speck[1] - L.speck[0]) * rnd();
        const c = rnd();
        tint[i] = c < 0.46 ? 0 : c < 0.86 ? 1 : 2;
        wob[i] = rnd() * 6.283;
      }
    });
  }
  // Colours (ink, muted, accent), re-resolved when the tokens change.
  let pal = resolveColors(), palKey = '';
  const colA = new Float32Array(N * 3);
  const paintCols = () => {
    for (let i = 0; i < N; i++) {
      const c = tint[i] === 0 ? pal.ink : tint[i] === 1 ? pal.muted : pal.accent;
      colA[i * 3] = c[0]; colA[i * 3 + 1] = c[1]; colA[i * 3 + 2] = c[2];
    }
  };
  paintCols();

  /* ---- buffers ---- */
  const posA = new Float32Array(N * 3), sizeA = new Float32Array(N), alphaA = new Float32Array(N), flareA = new Float32Array(N);
  const pg = new BufferGeometry();
  pg.setAttribute('position', new BufferAttribute(posA, 3).setUsage(DynamicDrawUsage));
  pg.setAttribute('aCol', new Float32BufferAttribute(colA, 3));
  pg.setAttribute('aSize', new BufferAttribute(sizeA, 1).setUsage(DynamicDrawUsage));
  pg.setAttribute('aAlpha', new BufferAttribute(alphaA, 1).setUsage(DynamicDrawUsage));
  pg.setAttribute('aFlare', new BufferAttribute(flareA, 1).setUsage(DynamicDrawUsage));
  const pmat = new ShaderMaterial({ vertexShader: POINT_VS, fragmentShader: POINT_FS, transparent: true, depthTest: false, depthWrite: false, uniforms: { uPx: { value: 1 } } });
  const points = new Points(pg, pmat);
  points.frustumCulled = false;
  points.renderOrder = 2;

  scene.add(points);

  /* ---- state ---- */
  let cfg: StarfieldCfg = { ...DEFAULT_CFG };
  let W = 0, H = 0, vw = 0, dpr = 0;
  let wP = 0, wR = 0;                 // how present the planet's and the rocket's fields are (eased)
  let burn = 0;                       // the rocket's burn, smoothed
  let lastNow = 0, clock = 0, lastFrame = 0;
  let dead = false, raf = 0, cfgT = 0, ctxLost = false;
  let pin: number | null = null;      // debug: hold the clock
  let force = false;                  // debug: treat the planet as present (the rocket need not be flying)
  const tw = Array.from({ length: SLOTS_MAX }, () => ({ i: -1, t0: 0, dur: 2, wait: Math.random() * 2 }));
  const tr = rng(777);
  const frameMs: number[] = [];
  let lastScroll = -1, maskDirty = true;
  /** What the still frame of reduced motion was last drawn from: the look, and the scroll its mask was made at. */
  let drawnLook = '', builtAt = 0;
  const lookKey = () => `${palKey}|${cfg.on}|${cfg.density}|${cfg.fall}|${cfg.twinkle}|${cfg.parallax}|${wideMQ.matches}`;

  /* ---- clearance mask ---- */
  let gw = 0, gh = 0, mask = new Float32Array(0), tmpM = new Float32Array(0);
  let boxes: Box[] = [];              // x in window px, y in document px
  /** A walk of the document in hand: the nodes still to be looked at, the boxes found so far, and its number (a new walk drops the old one). */
  let todo: Node[] = [], found: Box[] = [], walkNo = 0;
  const under = (p: Node) => { for (let c = p.lastChild; c; c = c.previousSibling) todo.push(c); };
  const EXCLUDE = ['.scroll-target, .scroll-target__glhost, .rocket-layer, .starfield', ignore].filter(Boolean).join(', '); // `ignore`: the host's own overlays
  /** A picture's frame and what rides on it (the "Watch larger" cue, a PictureLabel): the whole box is media, so a label that swings in on hover never has a star under it. */
  const OVERLAY = '.wframe, .wcard__pic, .picture-label, .cue';
  const MEDIA = new Set(['IMG', 'VIDEO', 'CANVAS', 'SVG', 'IFRAME', 'PICTURE', 'BUTTON', 'INPUT', 'TEXTAREA', 'SELECT']);
  type Spare = { didTimeout: boolean; timeRemaining(): number };
  /** Read the rects the stars keep clear of. With a `slice`, in idle moments of at least that many ms (the boxes change only when it is done); without one, or in a call that waited out its timeout, all at once. */
  const collect = (slice?: number, idleNow?: Spare) => {
    if (dead || W === 0 || (slice && todo.length)) return;   // (one is in hand already)
    const id = ++walkNo, zl = vw - W - 40, zr = vw + 40;
    const range = document.createRange();
    todo = []; found = [];
    under(document.body);
    const some = (spare?: Spare) => {
      if (dead || id !== walkNo) return;
      const sy0 = scrollY, until = slice && spare && !spare.didTimeout ? performance.now() + Math.max(slice, spare.timeRemaining() - 1) : Infinity;   // (rects are read against the scroll of the moment)
      try {
        for (let k = 0; todo.length; k++) {
          if (k && performance.now() >= until) { idle(some); return; }
          const n = todo.pop() as Node;
          if (n.nodeType === 3) {
            const s = n.nodeValue;
            if (!s || !s.trim()) continue;
            range.selectNodeContents(n);
            const b = range.getBoundingClientRect();
            if (b.right < zl || b.left > zr || b.width === 0) continue;
            for (const r of Array.from(range.getClientRects())) {
              if (r.width < 1 || r.height < 1 || r.right < zl || r.left > zr) continue;
              found.push({ x0: r.left, y0: r.top + sy0, x1: r.right, y1: r.bottom + sy0, pad: PAD_TEXT });
            }
          } else if (n.nodeType === 1) {
            const el = n as Element;
            if (el.matches?.(EXCLUDE)) continue;
            const r = el.getBoundingClientRect();
            const tag = el.tagName.toUpperCase();
            if (r.width > 0 && r.height > 0 && (r.right < zl || r.left > zr)) continue;
            if (el.matches?.(OVERLAY)) {
              if (r.width > 0 && r.height > 0) found.push({ x0: r.left, y0: r.top + sy0, x1: r.right, y1: r.bottom + sy0, pad: PAD_BOX });
              continue;
            }
            if (MEDIA.has(tag)) {
              if (r.width > 0 && r.height > 0) found.push({ x0: r.left, y0: r.top + sy0, x1: r.right, y1: r.bottom + sy0, pad: PAD_BOX });
              if (tag === 'BUTTON') continue;
              continue;
            }
            if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'NOSCRIPT') continue;
            under(el);
          }
        }
      } catch { todo = []; return; /* keep the old boxes */ }
      if (found.length && !sameBoxes(found, boxes)) { boxes = found; maskDirty = true; }
    };
    some(idleNow);
  };
  const idle = (fn: (spare?: Spare) => void) => ((window as unknown as { requestIdleCallback?: (f: (spare?: Spare) => void, o?: object) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 60)))(fn, { timeout: 800 });

  const buildMask = () => {
    mask.fill(0);
    const sy1 = scrollY, x0w = vw - W;
    builtAt = sy1;
    for (const b of boxes) {
      const top = b.y0 - sy1 - b.pad, bot = b.y1 - sy1 + b.pad;
      if (bot < 0 || top > H) continue;
      const cx0 = Math.max(0, Math.floor((b.x0 - b.pad - x0w) / CELL)), cx1 = Math.min(gw - 1, Math.floor((b.x1 + b.pad - x0w) / CELL));
      const cy0 = Math.max(0, Math.floor(top / CELL)), cy1 = Math.min(gh - 1, Math.floor(bot / CELL));
      for (let cy = cy0; cy <= cy1; cy++) { const row = cy * gw; for (let cx = cx0; cx <= cx1; cx++) mask[row + cx] = 1; }
    }
    // blur: separable [1 2 1]/4, BLUR passes
    for (let pass = 0; pass < BLUR; pass++) {
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const i = y * gw + x; tmpM[i] = (mask[i] * 2 + (x > 0 ? mask[i - 1] : mask[i]) + (x < gw - 1 ? mask[i + 1] : mask[i])) / 4; }
      for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const i = y * gw + x; mask[i] = (tmpM[i] * 2 + (y > 0 ? tmpM[i - gw] : tmpM[i]) + (y < gh - 1 ? tmpM[i + gw] : tmpM[i])) / 4; }
    }
    maskDirty = false;
  };
  /** The mask at strip px (x, y), bilinear. */
  const maskAt = (x: number, y: number) => {
    const fx = x / CELL - 0.5, fy = y / CELL - 0.5, x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
    const g = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= gw || cy >= gh ? 0 : mask[cy * gw + cx]);
    return (g(x0, y0) * (1 - tx) + g(x0 + 1, y0) * tx) * (1 - ty) + (g(x0, y0 + 1) * (1 - tx) + g(x0 + 1, y0 + 1) * tx) * ty;
  };

  /* ---- sizing ---- */
  const resize = () => {
    vw = docEl.clientWidth; const vh = innerHeight;
    const w = Math.min(STRIP_MAX, vw), d = Math.min(window.devicePixelRatio || 1, 2);
    if (d !== dpr) { dpr = d; renderer.setPixelRatio(d); W = 0; }
    if (w !== W || vh !== H) {
      W = w; H = vh;
      renderer.setSize(W, H, false);
      canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
      gw = Math.ceil(W / CELL) + 1; gh = Math.ceil(H / CELL) + 1;
      mask = new Float32Array(gw * gh); tmpM = new Float32Array(gw * gh);
      // home positions: x over the strip plus its wrap margins, y over the window plus the margins
      for (let i = 0; i < N; i++) { sx[i] = -WRAP_M + ux[i] * (W + 2 * WRAP_M); sy[i] = -WRAP_M + uy[i] * (H + 2 * WRAP_M); }
      maskDirty = true;
    }
    pmat.uniforms.uPx.value = dpr;
    idle(() => collect());
  };

  /* ---- config from CSS custom properties (read a few times a second) ---- */
  const readCfg = () => {
    const cs = getComputedStyle(docEl);
    const num = (n: string, d: number) => { const v = parseFloat(cs.getPropertyValue(n)); return Number.isFinite(v) ? v : d; };
    cfg = {
      on: num('--stars-on', 1) >= 0.5, density: Math.max(0, num("--stars-density", 1.2)), fall: Math.max(0.2, num('--stars-fall', 1)),
      twinkle: Math.max(0, num('--stars-twinkle', 1)), parallax: Math.max(0, num('--stars-parallax', 1)),
    };
    const key = ['--ink', '--muted', '--accent'].map((n) => cs.getPropertyValue(n)).join('|');
    if (key !== palKey) {
      palKey = key; pal = resolveColors(); paintCols();
      pg.getAttribute('aCol').needsUpdate = true;
    }
  };

  /* ---- one frame ---- */
  const rocketNow = () => (window as unknown as { __planet3d?: { rocket?: { x: number; y: number; fo: number; shade: number } | null } }).__planet3d?.rocket ?? null;
  const step = (nowMs: number) => {
    raf = 0;
    if (dead || ctxLost) return;
    const t0 = performance.now();
    const reduce = reduceMQ.matches;
    const k = (window as unknown as { __rocketTimeScale?: number }).__rocketTimeScale;
    const dt = lastNow ? Math.min(0.1, (nowMs - lastNow) / 1000) * (typeof k === 'number' && k > 0 ? k : 1) : 0;
    lastNow = nowMs;
    if (!reduce) clock += dt;
    const t = pin ?? clock;
    if (nowMs - cfgT > 400) { cfgT = nowMs; readCfg(); }

    // who is present
    const planetWant = cfg.on && wideMQ.matches && (reduce || force || (scrollTarget.on && scrollTarget.shown && scrollTarget.flying)) ? 1 : 0;
    const rf = reduce ? null : rocketNow();
    const rocketWant = cfg.on && wideMQ.matches && rf && scrollTarget.on ? smooth(0.1, 0.9, rf.shade) * (scrollTarget.flying ? 1 : 0) : 0;
    const a = reduce ? 1 : 1 - Math.exp(-dt / 0.5);
    wP += (planetWant - wP) * a; wR += (rocketWant - wR) * a;
    if (Math.abs(wP - planetWant) < 0.003) wP = planetWant;
    if (Math.abs(wR - rocketWant) < 0.003) wR = rocketWant;
    const burnT = rf ? clamp01(rf.fo) : 0;
    burn += (burnT - burn) * (reduce ? 1 : 1 - Math.exp(-dt / 0.12));
    if (reduce) burn = 0;

    if (wP === 0 && wR === 0 && planetWant === 0 && rocketWant === 0) { canvas.style.visibility = 'hidden'; lastFrame = 0; if (reduce) drawnLook = lookKey(); return; } // asleep until the wake-up check sees the planet again
    canvas.style.visibility = 'visible';
    if (W === 0) resize();

    const sY = reduce ? 0 : scrollY;
    if (sY !== lastScroll) { lastScroll = sY; maskDirty = true; }
    if (maskDirty) buildMask();

    // centres, strip px
    const x0w = vw - W;
    const placed = !reduce && scrollTarget.pos.r > 0;
    const pcx = (placed ? scrollTarget.pos.cx : vw + 6) - x0w, pcy = placed ? scrollTarget.pos.cy : H * 0.42;
    const camD = scrollTarget.camD || 1300, sc = reduce ? 1 : camD / Math.max(1, camD - scrollTarget.zp);
    const rcx = rf ? rf.x - x0w : 0, rcy = rf ? rf.y : 0;
    const Rx = ENV_RX * cfg.fall, Ry = ENV_RY * cfg.fall, Rr = ENV_ROCKET * cfg.fall;
    const domW = W + 2 * WRAP_M, domH = H + 2 * WRAP_M;
    const par = reduce ? 0 : cfg.parallax;
    const dens = cfg.density * 0.85;
    const nowTw = t;

    // twinkle: advance the slots first (they pick from last frame's alphas)
    const rate = reduce ? 0 : cfg.twinkle;
    const nSlots = Math.min(SLOTS_MAX, Math.round(SLOTS * rate));
    for (let s = 0; s < SLOTS_MAX; s++) {
      const sl = tw[s];
      if (s >= nSlots) { if (sl.i >= 0 && nowTw - sl.t0 >= sl.dur) sl.i = -1; continue; }
      if (sl.i >= 0 && nowTw - sl.t0 >= sl.dur) { sl.i = -1; sl.wait = nowTw + REST[0] + (REST[1] - REST[0]) * tr() / Math.max(0.3, Math.min(rate, 2)); }
      if (sl.i < 0 && nowTw >= sl.wait) {
        for (let tries = 0; tries < 24; tries++) {
          const c = Math.floor(tr() * N);
          if (alphaA[c] > 0.22 && !tw.some((o) => o.i === c)) { sl.i = c; sl.t0 = nowTw; sl.dur = PULSE[0] + (PULSE[1] - PULSE[0]) * tr(); break; }
        }
        if (sl.i < 0) sl.wait = nowTw + 0.25;
      }
    }
    // clear any slot whose clock ran backwards (a pinned clock)
    for (const sl of tw) if (sl.i >= 0 && nowTw < sl.t0) sl.i = -1;
    const pulse = new Map<number, number>();
    for (const sl of tw) if (sl.i >= 0) { const u = clamp01((nowTw - sl.t0) / sl.dur); const sn = Math.sin(Math.PI * u); pulse.set(sl.i, sn * sn); }

    const starA = starAlphaTmp;
    for (let i = 0; i < N; i++) {
      const L = LAYERS[layerOf[i]];
      const dr = reduce ? 0 : t;
      // wrap: the layer's own drift and its scroll parallax, then the wobble
      let px = mod(sx[i] + WRAP_M - L.drift * 0.5 * dr, domW) - WRAP_M;
      let py = mod(sy[i] + WRAP_M - L.drift * 0.85 * dr - L.par * par * (sY - 1.4 * scrollTarget.climb), domH) - WRAP_M;
      px += Math.sin(wob[i] + dr * 0.15) * 1.6; py += Math.cos(wob[i] * 1.3 + dr * 0.12) * 1.6;
      // the planet's approach swells the layers about it
      const zk = 1 + (sc - 1) * L.zoom;
      px = pcx + (px - pcx) * zk; py = pcy + (py - pcy) * zk;

      // envelope: planet field, rocket field, with noise on the radius so the boundary is irregular
      const nz = vnoise(px / 90 + 3.1 * layerOf[i], py / 90 + (reduce ? 0 : t * 0.018)) - 0.5;
      const dP = Math.hypot((px - pcx) / (Rx * L.reach), (py - pcy) / (Ry * L.reach)) * (1 + ENV_NOISE * nz * 2);
      let env = (1 - smooth(0.2, 1.0, dP)) * wP;
      if (wR > 0.001) {
        const dRk = Math.hypot((px - rcx) / (Rr * L.reach), (py - rcy) / (Rr * L.reach)) * (1 + ENV_NOISE * nz * 2);
        env = Math.max(env, (1 - smooth(0.2, 1.0, dRk)) * wR * 0.85);
      }
      env *= smooth(0, EDGE_FADE, px);
      // clearance from the page
      const m = maskAt(px, py);
      const clear = 1 - smooth(MASK_LO, MASK_HI, m);
      // density: a per-star threshold, soft
      const dn = smooth(rank[i] - 0.05, rank[i] + 0.05, dens);
      let alpha = base[i] * env * clear * dn;
      starA[i] = alpha;
      // burn: nearby stars brighten
      let bright = 1;
      if (burn > 0.01 && rf) { const dd = Math.hypot(px - rcx, py - rcy); bright += BURN_GAIN * burn * (1 - smooth(0, BURN_R, dd)); }
      const p = pulse.get(i) ?? 0;
      alpha = Math.min(1, alpha * bright * (1 + FLARE_GAIN * p));
      const flare = sparkle[i] ? 0.9 + 0.1 * p : p * 0.95;
      const sz = size[i] * (1 + FLARE_GROW * p) * (sparkle[i] ? 1 : 1) * (1 + 0.25 * (bright - 1));
      // world position under the camera model: screen = centre + (X, -Y) * camD / (camD - z), so X = (px - cx) (camD - z) / camD
      const f = (camD - L.z) / camD;
      posA[i * 3] = (px - pcx) * f; posA[i * 3 + 1] = -(py - pcy) * f; posA[i * 3 + 2] = L.z;
      sizeA[i] = sz; alphaA[i] = alpha; flareA[i] = flare;
      // the screen position, for the clearance checks
      scrX[i] = px; scrY[i] = py;
    }
    (pg.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (pg.getAttribute('aSize') as BufferAttribute).needsUpdate = true;
    (pg.getAttribute('aAlpha') as BufferAttribute).needsUpdate = true;
    (pg.getAttribute('aFlare') as BufferAttribute).needsUpdate = true;

    // the camera: the planet on the optical axis (planet3d's view-offset trick)
    const F = Math.max(pcx, W - pcx, pcy, H - pcy) + 2;
    camera.position.set(0, 0, camD);
    camera.fov = (2 * Math.atan(F / camD) * 180) / Math.PI;
    camera.aspect = 1;
    camera.setViewOffset(2 * F, 2 * F, F - pcx, F - pcy, W, H);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
    if (reduce) drawnLook = lookKey();

    frameMs.push(performance.now() - t0);
    if (frameMs.length > 1200) frameMs.splice(0, 600);
    // keep going while anything moves; reduced motion draws once and waits for a change
    if (!reduce) raf = requestAnimationFrame(step);
  };
  const starAlphaTmp = new Float32Array(N), scrX = new Float32Array(N), scrY = new Float32Array(N);

  const wake = () => { if (!raf && !dead && !ctxLost) { lastNow = 0; raf = requestAnimationFrame(step); } };
  const onResize = () => { resize(); wake(); };
  const onScroll = () => { if (reduceMQ.matches) return; if (!raf) wake(); };
  const onVis = () => { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else wake(); };
  // The slow check: wake the loop when the planet comes up, refresh the page's rects, read the config.
  const slow = setInterval(() => {
    if (dead) return;
    if (document.hidden) return;
    readCfg();
    if (wP > 0 || wR > 0) idle((spare) => collect(SLICE_MS, spare));
    // With motion reduced it shows one still frame, drawn again only when what that frame came from has changed: the look, the page's boxes, or
    // the scroll, which moves them under the strip.
    if (reduceMQ.matches) { if (scrollY !== builtAt) maskDirty = true; if (lookKey() !== drawnLook || (maskDirty && wP > 0)) wake(); }
    else if (canvas.style.visibility === 'hidden') wake();
  }, 1500);
  const quick = setInterval(() => { if (!raf && !dead && !document.hidden && scrollTarget.flying && !reduceMQ.matches) wake(); }, 250);

  addEventListener('resize', onResize);
  addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  // A lost context pauses the loop and is restored by the browser (three re-uploads everything): it must not dispose the field.
  const unguard = guardContext(canvas, {
    onLost: () => { ctxLost = true; cancelAnimationFrame(raf); raf = 0; },
    onRestored: () => { ctxLost = false; maskDirty = true; wake(); },
  });
  reduceMQ.addEventListener('change', wake);

  readCfg();
  resize();
  wake();

  const dbg = {
    frameMs, cfg: () => cfg, stars: N,
    /** Hold the clock at t seconds (null releases it). */
    pin: (v: number | null) => { pin = v; cancelAnimationFrame(raf); raf = 0; step(performance.now()); },
    force: (v: boolean) => { force = v; wake(); },
    /** Active twinkle slots now: [star index, progress 0..1]. */
    twinkles: () => tw.filter((s) => s.i >= 0).map((s) => [s.i, +(((pin ?? clock) - s.t0) / s.dur).toFixed(2), +alphaA[s.i].toFixed(2), +s.t0.toFixed(3), +s.dur.toFixed(3)]),
    clock: () => clock,
    /** Twinkling stars that are actually drawn (alpha above the floor). */
    twinklesVisible: (floor = 0.05) => tw.filter((s) => s.i >= 0 && alphaA[s.i] > floor).length,
    /** How many stars are drawn (alpha above the given floor) and the total alpha mass. */
    visible: (floor = 0.04) => { let n = 0; for (let i = 0; i < N; i++) if (alphaA[i] > floor) n++; return n; },
    /** Alpha of the stars whose centre falls in the given window rects, drawn now: the clearance test. */
    overRects: (rects: { left: number; top: number; right: number; bottom: number }[], floor = 0.004) => {
      const x0w = vw - W; let hits = 0;
      for (let i = 0; i < N; i++) {
        if (alphaA[i] <= floor) continue;
        const px = scrX[i] + x0w, py = scrY[i];
        for (const r of rects) if (px >= r.left && px <= r.right && py >= r.top && py <= r.bottom) { hits++; break; }
      }
      return hits;
    },
    /** Render now and read the canvas back: the number of pixels with alpha above `a` inside each window rect. */
    pixels: (rects: { left: number; top: number; right: number; bottom: number }[], a = 1) => {
      renderer.render(scene, camera);
      const gl = renderer.getContext(), bw = gl.drawingBufferWidth, bh = gl.drawingBufferHeight, buf = new Uint8Array(bw * bh * 4);
      gl.readPixels(0, 0, bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      const x0w = vw - W; const kx = bw / W, ky = bh / H;
      let total = 0; const per: number[] = [];
      for (const r of rects) {
        let n = 0;
        const xa = Math.max(0, Math.floor((r.left - x0w) * kx)), xb = Math.min(bw - 1, Math.ceil((r.right - x0w) * kx));
        const ya = Math.max(0, Math.floor(r.top * ky)), yb = Math.min(bh - 1, Math.ceil(r.bottom * ky));
        for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) if (buf[((bh - 1 - y) * bw + x) * 4 + 3] > a) n++;
        per.push(n); total += n;
      }
      let all = 0; for (let i = 3; i < buf.length; i += 4) if (buf[i] > a) all++;
      return { total, per, allVisiblePixels: all };
    },
    boxes: () => boxes.length,
    /** Render now and return a PNG data URL of the strip region (window px: left, top, w, h) drawn over the paper colour, scaled up: for the twinkle sequence. */
    snapshot: (left: number, top: number, w: number, h: number, scale = 4) => {
      renderer.render(scene, camera);
      const x0w = vw - W, cv = document.createElement('canvas');
      cv.width = Math.round(w * scale); cv.height = Math.round(h * scale);
      const cx = cv.getContext('2d');
      if (!cx) return '';
      cx.fillStyle = getComputedStyle(docEl).getPropertyValue('--paper') || '#f4f2ee';
      cx.fillRect(0, 0, cv.width, cv.height);
      cx.imageSmoothingEnabled = false;
      cx.drawImage(canvas, (left - x0w) * dpr, top * dpr, w * dpr, h * dpr, 0, 0, cv.width, cv.height);
      return cv.toDataURL('image/png');
    },
    /** Window-px centres of the stars drawn (alpha above the floor), with size and alpha: for elementFromPoint spot checks. */
    positions: (floor = 0.004) => { const x0w = vw - W, o: number[][] = []; for (let i = 0; i < N; i++) if (alphaA[i] > floor) o.push([+(scrX[i] + x0w).toFixed(1), +scrY[i].toFixed(1), +sizeA[i].toFixed(1), +alphaA[i].toFixed(3), i]); return o; },
  };
  (window as unknown as { __starfield?: unknown }).__starfield = dbg;

  const api: Starfield = {
    dispose() {
      if (dead) return;
      dead = true;
      cancelAnimationFrame(raf);
      clearInterval(slow); clearInterval(quick);
      removeEventListener('resize', onResize);
      removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVis);
      reduceMQ.removeEventListener('change', wake);
      unguard();
      pg.dispose(); pmat.dispose();
      renderer.dispose();
      canvas.remove();
      if ((window as unknown as { __starfield?: unknown }).__starfield === dbg) delete (window as unknown as { __starfield?: unknown }).__starfield;
    },
  };
  return api;
}
