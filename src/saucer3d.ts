/**
 * The flying saucer (flight/alien.ts), in the planet's scene, so the planet and its ring hide it for real. Flat shapes facing the camera:
 * a plane square to the view is only scaled by the lens, never stretched, so it needs no camera of its own.
 */
import { CircleGeometry, Group, Mesh, Shape, ShapeGeometry, type ShaderMaterial } from 'three';
import type { Palette } from './planet3d';

export type SaucerFrame = {
  /** Window px, and world depth (the planet's axis: nearer the viewer is larger). */
  x: number; y: number; z: number;
  /** Tilt, degrees clockwise, and size (1: 19 px across). */
  a: number; s: number;
  lights: boolean;
  /** The streak it leaves: its length in px (0: none) and the heading it flies, degrees clockwise from up. */
  streak: number; heading: number;
};

export function createSaucer3D(flat: (c: [number, number, number], order: number) => ShaderMaterial, pal: Palette) {
  const paper = flat(pal.paper, 0), ink = flat(pal.ink, 0), red = flat(pal.accent, 0), trail = flat(pal.ink, 1);
  trail.uniforms.uOpacity.value = 0.55;
  const group = new Group(), body = new Group();
  group.visible = false;
  const disc = new CircleGeometry(1, 28), dome = new CircleGeometry(1, 16, 0, Math.PI);
  const add = (geo: CircleGeometry, mat: ShaderMaterial, x: number, y: number, z: number, sx: number, sy: number) => {
    const m = new Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, 1);
    body.add(m);
    return m;
  };
  // Paper halo, ink body, then the lamps: each a little nearer the eye than what it lies on.
  add(disc, paper, 0, -0.4, 0, 10.6, 3.9);
  add(dome, paper, 0, 1.2, 0, 5, 5.4);
  add(disc, ink, 0, -0.4, 0.6, 9.4, 2.6);
  add(dome, ink, 0, 1.2, 0.6, 3.7, 4.2);
  // A line of paper where the dome sits on the disc and a glint in the glass: what makes it a saucer at this size, lamps lit or not.
  add(disc, paper, 0, 1.55, 1.2, 4.2, 0.55);
  add(disc, paper, -1.4, 3.6, 1.2, 0.8, 0.8);
  const lamps = [[-5.4, -0.6], [0, -1], [5.4, -0.6]].map(([x, y]) => add(disc, red, x, y, 1.2, 1.15, 1.15));
  const tail = new Shape();
  tail.moveTo(-2.2, 0); tail.lineTo(2.2, 0); tail.lineTo(0, -1); tail.closePath();
  const tailGeo = new ShapeGeometry(tail);
  const streak = new Mesh(tailGeo, trail);
  streak.renderOrder = 5; // after the ring: it writes no depth, so a ring drawn later would cover it from behind
  group.add(streak, body);

  return {
    group,
    /** `view`: the strip's left edge, where the camera's axis crosses it, and the camera's distance. */
    apply(f: SaucerFrame | null, view: { left: number; cx: number; cy: number; camD: number }) {
      group.visible = !!f;
      if (!f) return;
      const k = view.camD / (view.camD - f.z);
      group.position.set((f.x - view.left - view.cx) / k, -(f.y - view.cy) / k, f.z);
      group.scale.setScalar(f.s / k);
      body.rotation.z = (-f.a * Math.PI) / 180;
      for (const l of lamps) l.visible = f.lights;
      streak.visible = f.streak > 1;
      streak.rotation.z = (-f.heading * Math.PI) / 180;
      streak.scale.set(1, f.streak / f.s, 1);
    },
    setPalette(p: Palette) {
      for (const [m, c] of [[paper, p.paper], [ink, p.ink], [red, p.accent], [trail, p.ink]] as const) (m.uniforms.uCol.value as { set: (...v: number[]) => void }).set(c[0], c[1], c[2]);
    },
    dispose() {
      disc.dispose(); dome.dispose(); tailGeo.dispose();
      for (const m of [paper, ink, red, trail]) m.dispose();
    },
  };
}
export type Saucer3D = ReturnType<typeof createSaucer3D>;
