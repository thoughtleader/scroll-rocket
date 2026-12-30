/** The 3D booster's soot and tally (core/wear), wrapped just over its hull: the same marks on the front and the back, so any half turn shows them. */
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, ShaderMaterial, Vector3 } from 'three';
import { CENTRE_Y } from './core/boosterPath';
import { MARKS, hullHalf } from './core/wear';

/** How far outside the hull the marks lie, in the art's units. */
const LIFT = 0.15;

function geometry() {
  const pos: number[] = [], mark: number[] = [];
  for (const { k, alpha, rows } of MARKS) {
    for (let j = 0; j + 1 < rows.length; j++) {
      const [y0, l0, r0] = rows[j], [y1, l1, r1] = rows[j + 1];
      const down = Math.max(1, Math.ceil((y1 - y0) / 0.8)), across = Math.max(2, Math.ceil(Math.max(r0 - l0, r1 - l1) * 2));
      /** A point of the strip, `v` down it and `h` across, on the hull's front (`side` 1) or back (-1). Columns are even in angle. */
      const put = (v: number, h: number, side: number) => {
        const y = y0 + (y1 - y0) * v, half = hullHalf(y);
        const angle = (x: number) => Math.asin(Math.max(-1, Math.min(1, (x - 12) / half)));
        const from = angle(l0 + (l1 - l0) * v), to = angle(r0 + (r1 - r0) * v), t = from + (to - from) * h, r = half + LIFT;
        pos.push(side * r * Math.sin(t), CENTRE_Y - y, side * r * Math.cos(t));
        mark.push(k, alpha);
      };
      for (const side of [1, -1]) for (let a = 0; a < down; a++) for (let b = 0; b < across; b++) {
        const v0 = a / down, v1 = (a + 1) / down, h0 = b / across, h1 = (b + 1) / across;
        for (const [v, h] of [[v0, h0], [v1, h0], [v1, h1], [v0, h0], [v1, h1], [v0, h1]]) put(v, h, side);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('aMark', new Float32BufferAttribute(mark, 2));
  return g;
}

const VS = /* glsl */ `
  attribute vec2 aMark; uniform float uWear; varying float vA;
  void main() {
    vA = aMark.y * step(aMark.x + 0.5, uWear);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const FS = /* glsl */ `
  precision highp float;
  uniform vec3 uCol; uniform float uFade; varying float vA;
  void main() { if (vA <= 0.0) discard; gl_FragColor = vec4(uCol, vA * (1.0 - uFade)); }
`;

export function createSoot3D(paper: [number, number, number], uFade: { value: number }) {
  const uWear = { value: 0 };
  const material = new ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: DoubleSide,
    uniforms: { uCol: { value: new Vector3(...paper) }, uFade, uWear },
  });
  const mesh = new Mesh(geometry(), material);
  mesh.visible = false;
  return {
    mesh,
    set(catches: number) { uWear.value = catches; mesh.visible = catches > 0; },
    setPaper(c: [number, number, number]) { material.uniforms.uCol.value.set(...c); },
    dispose() { mesh.geometry.dispose(); material.dispose(); },
  };
}
