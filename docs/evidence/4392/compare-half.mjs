import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const [out, label] = process.argv.slice(2);
const S = JSON.parse(readFileSync(join(out, `${label}-summary.json`), 'utf8'));
const W = 480, H = 240;
const img = (n) => readFileSync(join(out, `${S[n].pre_tone}.f32`));
const px = (b, x, y) => [0, 1, 2, 3].map((c) => b.readFloatLE(((y * W + x) * 4 + c) * 4));
const ss = (lo, hi, x) => { const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
const paint = (x, y) => { const u = (x + 0.5) / W, v = (y + 0.5) / H; const r = Math.hypot((u - 0.5) * 2, v - 0.5); const a = (1 - ss(0.4, 0.42, r)) * Math.min(0.85, Math.max(0.15, (u - 0.3) * 1.75)); return [a, 0.45 * a, 0.1 * a, a]; };
const EQ = { replace: (s) => s, over: (s, d) => s.map((v, i) => v + d[i] * (1 - s[3])), add: (s, d) => s.map((v, i) => v + d[i]), multiply: (s, d) => s.map((v, i) => v * d[i] + d[i] * (1 - s[3])), screen: (s, d) => s.map((v, i) => v + d[i] * (1 - v)) };
const plain = img('plain');
for (const m of Object.keys(EQ)) {
  const g = img(`paint-${m}`);
  let worst = 0, worstEdge = 0, n = 0, off = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const nearCell = Math.min(x % 40, 39 - (x % 40), y % 40, 39 - (y % 40)) < 3;
    const u = (x + 0.5) / W, v = (y + 0.5) / H; const r = Math.hypot((u - 0.5) * 2, v - 0.5);
    const nearDisc = Math.abs(r - 0.41) < 0.03;
    const e = EQ[m](paint(x, y), px(plain, x, y)), q = px(g, x, y);
    const err = Math.max(...[0, 1, 2].map((c) => Math.abs(q[c] - e[c])));
    if (nearCell || nearDisc) { worstEdge = Math.max(worstEdge, err); continue; }
    n++; worst = Math.max(worst, err); if (err > 2 / 255) off++;
  }
  console.log(m, { interior_px: n, interior_worst_255: +(worst * 255).toFixed(3), interior_off_past_2_255: off, edge_worst_255: +(worstEdge * 255).toFixed(2) });
}
console.log('fused', Object.fromEntries(Object.entries(S).filter(([k]) => k.endsWith('-live')).map(([k, v]) => [k, JSON.stringify(v.passes)])));
