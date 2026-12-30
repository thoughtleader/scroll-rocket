/**
 * WebGL context loss that heals. A canvas can lose its context at any time (GPU pressure while scrolling, a driver reset, a
 * background tab). `preventDefault()` on `webglcontextlost` tells the browser it may restore the context; three.js re-uploads
 * its buffers and programs on `webglcontextrestored` by itself. The star field used to dispose itself on loss, so one loss
 * meant no stars until a reload. This pauses on loss and resumes on restore instead.
 */
export function guardContext(canvas: HTMLCanvasElement, h: { onLost: () => void; onRestored: () => void }): () => void {
  const lost = (e: Event) => { e.preventDefault(); h.onLost(); };
  const restored = () => h.onRestored();
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  return () => {
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', restored);
  };
}
