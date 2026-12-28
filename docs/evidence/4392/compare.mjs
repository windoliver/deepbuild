import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [out, label] = process.argv.slice(2);
const S = JSON.parse(readFileSync(join(out, `${label}-summary.json`), 'utf8'));
const W = 480, H = 240;
const img = (name) => readFileSync(join(out, `${S[name].pre_tone}.f32`));
const px = (buf, x, y) => [0, 1, 2, 3].map((c) => buf.readFloatLE(((y * W + x) * 4 + c) * 4));

function smoothstep(lo, hi, x) { const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo))); return t * t * (3 - 2 * t); }
function paintAt(x, y) {
  const u = (x + 0.5) / W, v = (y + 0.5) / H;
  const r = Math.hypot((u - 0.5) * 2, v - 0.5);
  const a = (1 - smoothstep(0.4, 0.42, r)) * Math.min(0.85, Math.max(0.15, (u - 0.3) * 1.75));
  return [1.0 * a, 0.45 * a, 0.1 * a, a];
}
const EQ = {
  replace: (s, d) => s.slice(),
  over: (s, d) => s.map((v, i) => v + d[i] * (1 - s[3])),
  add: (s, d) => s.map((v, i) => v + d[i]),
  multiply: (s, d) => s.map((v, i) => v * d[i] + d[i] * (1 - s[3])),
  screen: (s, d) => s.map((v, i) => v + d[i] * (1 - v)),
};

const plain = img('plain');
const report = {};
for (const m of Object.keys(EQ)) {
  const got = img(`paint-${m}`);
  let worst = 0, off = 0, changed = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = px(plain, x, y), g = px(got, x, y), e = EQ[m](paintAt(x, y), d);
    const err = Math.max(...[0, 1, 2].map((c) => Math.abs(g[c] - e[c])));
    worst = Math.max(worst, err);
    if (err > 2 / 255) off++;
    if (Math.max(...[0, 1, 2].map((c) => Math.abs(g[c] - d[c]))) > 2 / 255) changed++;
  }
  const fu = S[`chain-${m}-fused`], un = S[`chain-${m}-unfused`];
  let fworst = null;
  if (fu?.pre_tone && un?.pre_tone) {
    const a = img(`chain-${m}-fused`), b = img(`chain-${m}-unfused`);
    fworst = 0;
    for (let i = 0; i < W * H * 4; i++) fworst = Math.max(fworst, Math.abs(a.readFloatLE(i * 4) - b.readFloatLE(i * 4)));
    fworst = +(fworst * 255).toFixed(4);
  }
  report[m] = {
    vs_equation_worst_255: +(worst * 255).toFixed(3), px_off_past_2_255: off, px_changed_from_plain: changed,
    fused_vs_unfused_worst_255: fworst, fused_passes: S[`chain-${m}-live`]?.passes ?? S[`chain-${m}-live`],
  };
}
writeFileSync(join(out, `${label}-compare.json`), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 1));
