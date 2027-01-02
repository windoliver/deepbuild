import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprint } from '../scripts/benchmark.mjs';
import { frameGpuNs, puffedEffectsDoc } from './effects-scene.mjs';
import { coveredTerm, pairedReadings, pixelsNs } from './pass-terms.mjs';

const PARTICLES = 'effects.particles';
const COVERED_SIZE = [1920, 1080];
const COVERED_DEPTHS = [1, 2, 4, 8];
const COVERED_ROUNDS = 5;
const FRAME_WIDE_PX = 2400;

const withoutPuffs = ({ items: { sparks, ...items }, ...doc }) => ({ ...doc, items });

function particlesCovered(run, dir, term) {
  const px = COVERED_SIZE[0] * COVERED_SIZE[1];
  const charged = term.ns_per_pass + pixelsNs(term, px);
  const time = (doc) => frameGpuNs(run, dir, COVERED_SIZE, doc);
  const pairs = [];
  for (let round = 0; round < COVERED_ROUNDS; round++) {
    for (const depth of COVERED_DEPTHS) {
      const puffed = puffedEffectsDoc(COVERED_SIZE, depth, FRAME_WIDE_PX);
      const bare = withoutPuffs(puffed);
      if (round % 2 === 0) {
        const bare_ns = time(bare);
        pairs.push({ depth, round, bare_ns, frame_ns: time(puffed) });
      } else {
        const frame_ns = time(puffed);
        pairs.push({ depth, round, bare_ns: time(bare), frame_ns });
      }
    }
  }
  const readings = pairedReadings(pairs, charged, px);
  return { ns_per_covered_px: coveredTerm(PARTICLES, readings), charged_ns: charged, readings };
}

export function priceCovered(run, dir, terms) {
  const covered = particlesCovered(run, dir, terms[PARTICLES]);
  terms[PARTICLES].ns_per_covered_px = covered.ns_per_covered_px;
  return covered.readings;
}

export function costsCovered(run, costs) {
  const machine = fingerprint();
  if (process.platform !== 'darwin') throw Error('the particles pass is timed on a Mac');
  const file = JSON.parse(readFileSync(costs, 'utf8'));
  const write = process.argv.includes('--write');
  const { model, chip } = file.fingerprint;
  if (write && (machine.model !== model || machine.chip !== chip)) throw Error(`${costs} was measured on a ${model} (${chip}); this is a ${machine.model} (${machine.chip})`);
  const dir = mkdtempSync(join(tmpdir(), 'deep-canvas-bench-'));
  let covered;
  try {
    covered = particlesCovered(run, dir, file.terms[PARTICLES]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(JSON.stringify({ fingerprint: machine, ...covered }));
  if (write) {
    file.terms[PARTICLES].ns_per_covered_px = covered.ns_per_covered_px;
    writeFileSync(costs, `${JSON.stringify(file, null, 2)}\n`);
  }
}
