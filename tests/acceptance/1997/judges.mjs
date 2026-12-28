import { createHash } from 'node:crypto';

export const bitsOf = (hex) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(`0x${hex}`));
  return b.readDoubleBE(0);
};

export const sha256 = (text) => createHash('sha256').update(text).digest('hex');

export function decodeMismatches(core, sites) {
  const problems = [];
  for (const [name, values] of Object.entries(sites)) {
    if (values.length !== 256) { problems.push(`${name}: ${values.length} codes, not 256`); continue; }
    const code = values.findIndex((v, c) => v !== core[c]);
    if (code >= 0) problems.push(`${name} differs from deep_canvas::color::srgb_decode at code ${code}: ${bitsOf(values[code])} against ${bitsOf(core[code])}`);
  }
  return problems;
}

export function edgeProblems(edge, within = 1e-12) {
  const want = bitsOf(edge.want);
  return [['the linear branch at 0.04045', edge.linear], ['the power branch just above 0.04045', edge.power]]
    .filter(([, v]) => !(Math.abs(bitsOf(v) - want) <= within))
    .map(([branch, v]) => `${branch} gives ${bitsOf(v)}, ${Math.abs(bitsOf(v) - want)} from 0.04045 / 12.92 = ${want}`);
}

export function roundTripProblems(encoded) {
  const problems = [];
  for (const [name, values] of Object.entries(encoded)) {
    const code = values.findIndex((v, c) => Math.round(bitsOf(v) * 255) !== c);
    if (code >= 0) problems.push(`${name}: encode(decode(${code})) × 255 rounds to ${Math.round(bitsOf(values[code]) * 255)}`);
  }
  return problems;
}

const length = (v) => Math.hypot(...v);

export function rowProblems(rows) {
  const problems = [];
  for (const r of rows) {
    const out = r.out.map(bitsOf), want = r.want.map(bitsOf);
    const name = `${r.def}: ${r.row}`;
    if (!out.every(Number.isFinite)) { problems.push(`${name} returns a non-finite value (${out.join(', ')})`); continue; }
    const near = (within) => out.length === want.length && out.every((v, k) => Math.abs(v - want[k]) <= within);
    const ok = {
      zero: () => near(0),
      identity: () => near(0),
      length: () => Math.abs(length(out) - 1) <= 1e-15,
      q: () => near(1e-15),
      unit: () => Math.abs(length(out) - 1) <= 1e-12,
      oracle: () => near(0.0001),
    }[r.kind];
    if (!ok) problems.push(`${name}: a row of unknown kind ${r.kind}`);
    else if (!ok()) problems.push(`${name} returns (${out.join(', ')})${want.length ? `, not (${want.join(', ')})` : `, length ${length(out)}`}`);
  }
  return problems;
}

export function archProblems(hashes) {
  const seen = Object.entries(hashes);
  const first = seen[0]?.[1];
  return seen.filter(([, h]) => h !== first).map(([arch, h]) => `the table on ${arch} hashes ${h}, on ${seen[0][0]} ${first}`);
}

export function lintFindingsFor(lines, crates) {
  return lines.filter((l) => /^(FAIL|BLOCKED|INVALID|INCONCLUSIVE) canvas-lint: /.test(l) && crates.some((c) => l.includes(`crates/${c}/`)));
}

export function scopeProblems(lines, crates) {
  const pass = lines.find((l) => l.startsWith('PASS canvas-lint: '));
  const named = (c) => (pass && new RegExp(`[(, ]${c}[,)]`).test(pass)) || lines.some((l) => l.includes(`crates/${c}/`));
  return crates.filter((c) => !named(c)).map((c) => `the canvas lint's run names no scope for ${c}: neither its PASS line's crates nor any finding in crates/${c}/`);
}

export function plantedLintProblems(lines, file, line) {
  const hit = lines.find((l) => l.startsWith('FAIL canvas-lint: ') && l.includes(`${file}:${line}:`) && /powf/.test(l));
  return hit ? [] : [`the canvas lint names no powf finding at ${file}:${line}: ${lines.join(' | ').slice(0, 1500)}`];
}

export function refusalProblems(report, light, time) {
  const named = report.issues.filter((i) => i.severity === 'error' && (i.ids.includes(light) || i.path.includes(`items/${light}`)));
  const timed = named.filter((i) => JSON.stringify([i.path, i.what, i.actual]).includes(time));
  if (!named.length) return [`check refuses nothing naming the light ${light}: ${JSON.stringify(report.issues).slice(0, 800)}`];
  if (!timed.length) return [`check names the light ${light} but not the time ${time}: ${JSON.stringify(named).slice(0, 800)}`];
  return [];
}

export function fitProblems(axes, finiteKey = 'finite') {
  return axes.filter((a) => a[finiteKey] !== true).map((a) => `the shadow fit for ${a.light} (toward ${JSON.stringify(a.toward)}) is ${a.refused ? `refused: ${a.refused}` : a[finiteKey] === null ? 'no matrix' : `not finite: ${JSON.stringify(a.clip)}`}`);
}

export function nonFinitePixels(f32, width, name) {
  for (let i = 0; i < f32.length; i++) if (!Number.isFinite(f32[i])) {
    const p = Math.floor(i / 4);
    return [`${name}: pixel (${p % width}, ${Math.floor(p / width)}) channel ${i % 4} is ${f32[i]}`];
  }
  return [];
}

export function pictureProblems(a, b, name, most = 1) {
  if (a.width !== b.width || a.height !== b.height) return [`${name}: ${a.width}×${a.height} against the merge base's ${b.width}×${b.height}`];
  let largest = 0, first = null;
  for (let i = 0; i < a.rgba.length; i++) {
    if (i % 4 === 3) continue;
    const d = Math.abs(a.rgba[i] - b.rgba[i]);
    if (d > most && first === null) first = i;
    if (d > largest) largest = d;
  }
  if (first === null) return [];
  const p = Math.floor(first / 4);
  return [`${name}: pixel (${p % a.width}, ${Math.floor(p / a.width)}) differs from the merge base by ${Math.abs(a.rgba[first] - b.rgba[first])} code values (largest ${largest})`];
}

const encode = (l) => (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
export function plantedPlainPowerPicture(image) {
  const rgba = Uint8Array.from(image.rgba, (v, i) => (i % 4 === 3 ? v : Math.round(255 * encode((v / 255) ** 2.2))));
  return { ...image, rgba };
}

export const PLANTED_SKY_SOURCE = [
  'pub fn planted_srgb_decode_by_platform_power(c: f64) -> f64 {',
  '    if c <= 0.04045 {',
  '        c / 12.92',
  '    } else {',
  '        ((c + 0.055) / 1.055).powf(2.4)',
  '    }',
  '}',
  '',
].join('\n');
export const PLANTED_SKY_LINE = 5;
