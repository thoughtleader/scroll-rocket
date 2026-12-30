/**
 * Whether a WebGL2 context can be made at all, asked of a scratch canvas before three.js is asked for one: `new WebGLRenderer` logs a console error
 * (twice) when it cannot, so the callers (planet3d, starfield3d) probe first and fall back to the SVG art in silence.
 * The answer is kept for the page's life; the scratch context is released at once so it never counts against the browser's limit.
 */
let known: boolean | null = null;

export function webglAvailable(): boolean {
  if (known !== null) return known;
  if (typeof document === 'undefined') return false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    known = !!gl;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    known = false;
  }
  return known;
}
