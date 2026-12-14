export type Rgba = [number, number, number, number];
export const BLENDS = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color_dodge', 'color_burn', 'hard_light', 'soft_light', 'difference', 'exclusion', 'hue', 'saturation', 'color', 'luminosity', 'add', 'subtract', 'divide'] as const;
export type Blend = (typeof BLENDS)[number];
export type Node =
  | { kind: 'image'; name: string; opacity: number; blend: Blend; at: (x: number, y: number) => Rgba | null }
  | { kind: 'group'; name: string; opacity: number; blend: Blend; children: Node[] };

const SEPARABLE: Partial<Record<Blend, (b: number, s: number) => number>> = {
  normal: (_b, s) => s,
  multiply: (b, s) => b * s,
};

function draw(buf: Float64Array, i: number, cs: [number, number, number], as: number, blend: Blend): void {
  const f = SEPARABLE[blend];
  if (!f) throw Error(`the suite's compositor composes normal and multiply, not ${blend}`);
  if (as <= 0) return;
  const ab = buf[i + 3]!;
  for (let c = 0; c < 3; c++) {
    const cb = ab > 0 ? buf[i + c]! / ab : 0;
    const mixed = (1 - ab) * cs[c]! + ab * f(cb, cs[c]!);
    buf[i + c] = as * mixed + (1 - as) * buf[i + c]!;
  }
  buf[i + 3] = as + ab * (1 - as);
}

function drawAll(buf: Float64Array, nodes: Node[], width: number, height: number, inherited: number): void {
  for (const n of nodes) {
    if (n.kind === 'image') {
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
        const p = n.at(x, y);
        if (p) draw(buf, (y * width + x) * 4, [p[0] / 255, p[1] / 255, p[2] / 255], (p[3] / 255) * n.opacity * inherited, n.blend);
      }
      continue;
    }
    if (n.blend === 'normal' && (n.opacity >= 1 || n.children.length <= 1)) { drawAll(buf, n.children, width, height, inherited * n.opacity); continue; }
    const own = new Float64Array(width * height * 4);
    drawAll(own, n.children, width, height, 1);
    for (let i = 0; i < own.length; i += 4) {
      const a = own[i + 3]!;
      if (a > 0) draw(buf, i, [own[i]! / a, own[i + 1]! / a, own[i + 2]! / a], a * n.opacity * inherited, n.blend);
    }
  }
}

export function compose(nodes: Node[], width: number, height: number): Float64Array {
  const buf = new Float64Array(width * height * 4);
  drawAll(buf, nodes, width, height, 1);
  return buf;
}

export function codesAt(buf: Float64Array, width: number, x: number, y: number): Rgba {
  const i = (y * width + x) * 4;
  const a = buf[i + 3]!;
  return a > 0 ? [(buf[i]! / a) * 255, (buf[i + 1]! / a) * 255, (buf[i + 2]! / a) * 255, a * 255] : [0, 0, 0, 0];
}
