import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CRITERION = '#155.3c3c0a49';
export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const SEC = 705_600_000;
export const RATE = 48_000;

export const benchmark = () => import(new URL('../../../scripts/benchmark.mjs', import.meta.url).href);
export const budgetTasks = () => import(new URL('../../../scripts/budget-tasks.mjs', import.meta.url).href);

export function plantLoad(t) {
  const real = os.loadavg;
  const planted = 2 * os.cpus().length + 1;
  os.loadavg = () => [planted, planted, planted];
  syncBuiltinESMExports();
  t.after(() => {
    os.loadavg = real;
    syncBuiltinESMExports();
  });
  return planted;
}

export function unfit(references, machine) {
  const problems = [];
  if (!references.some((reference) => ['model', 'chip', 'memoryBytes'].every((key) => machine?.[key] === reference[key])))
    problems.push(`model ${JSON.stringify(machine?.model ?? null)}, chip ${JSON.stringify(machine?.chip ?? null)}, memory ${JSON.stringify(machine?.memoryBytes ?? null)} is none of ${references.map(({ name }) => name).join(', ')}`);
  if (machine?.power !== 'ac') problems.push(`power is ${JSON.stringify(machine?.power ?? null)}, not mains`);
  if (machine?.lowPowerMode !== false) problems.push(`Low Power Mode is ${JSON.stringify(machine?.lowPowerMode ?? null)}`);
  if (machine?.thermalState !== 'nominal') problems.push(`thermal state is ${JSON.stringify(machine?.thermalState ?? null)}`);
  if (!machine?.macosBuild) problems.push('the macOS build is missing');
  return problems.length ? problems.join('; ') : null;
}

export function lastJson(text) {
  const line = text.trim().split('\n').filter((candidate) => candidate.trim().startsWith('{')).at(-1);
  try {
    return line === undefined ? null : JSON.parse(line);
  } catch {
    return null;
  }
}

export function showBinary() {
  const built = spawnSync('cargo', ['build', '--locked', '--release', '--bin', 'deep-show'], {
    cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
    // deadline: a cold release build of the workspace's deep-show takes tens of minutes on a reference Mac; an hour bounds a hung cargo
    timeout: 3_600_000,
  });
  if (built.error) throw Error(`BLOCKED: cargo could not build deep-show: ${built.error.message}`);
  assert.equal(built.status, 0, `FAIL: cargo build --locked --release --bin deep-show exited ${built.status}:\n${built.stderr.slice(-4000)}`);
  return join(process.env.CARGO_TARGET_DIR ?? join(REPO, 'target'), 'release', 'deep-show');
}

export function renderVariants(name) {
  const pack = JSON.parse(readFileSync(join(REPO, 'packs/foley-1.0.0/pack.json'), 'utf8'));
  const preset = pack.presets[name];
  assert.ok(preset, `FAIL: packs/foley-1.0.0 holds no preset ${name}`);
  const params = { preset, seed: `foley.${name}`, levels: 3, round_robins: 4, sample_rate: RATE };
  const ran = spawnSync(process.execPath, [join(REPO, 'packages/jobs/foley/tool/render.mjs')], {
    input: JSON.stringify({ params, inputs: {} }), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024,
    // deadline: one preset's twelve variants render in a few seconds; two minutes bounds a tool that never ends
    timeout: 120_000,
  });
  assert.equal(ran.status, 0, `FAIL: foley-render@1.0.0 exited ${ran.status} on ${name}: ${ran.error?.message ?? ''}${ran.stderr.slice(-2000)}`);
  const outputs = lastJson(ran.stdout)?.outputs ?? {};
  const variants = Object.entries(outputs).filter(([id]) => /^l[1-3]r[1-4]$/.test(id)).map(([id, b64]) => ({ id, level: Number(id[1]), bytes: Buffer.from(b64, 'base64') }));
  assert.equal(variants.length, 12, `FAIL: foley-render@1.0.0 gave ${variants.length} of 3 levels × 4 round robins for ${name}: ${Object.keys(outputs).join(', ')}`);
  return variants;
}

export function keep(evidence, bytes) {
  const sha = createHash('sha256').update(bytes).digest('hex');
  mkdirSync(join(evidence, sha.slice(0, 2)), { recursive: true });
  writeFileSync(join(evidence, sha.slice(0, 2), sha.slice(2)), bytes);
  return sha;
}

export function soakDocument(takes, { seconds, voices, every }) {
  const count = Math.floor((seconds * SEC) / every);
  const scrapes = Array.from({ length: count }, (_, k) => ({ t: k * every, kind: 'scrape', a: k, b: 0 }));
  return {
    transport: { sample_rate: RATE, span: seconds * SEC },
    buses: { master: { gain: -24 } },
    occurrences: { scrapes },
    spawns: {
      scrape: {
        on: { list: 'scrapes', kinds: ['scrape'] },
        play: takes.map(({ sha, level }) => ({ template: { src: { asset: sha } }, weight: 1, level })),
        max_voices: voices,
        steal: 'oldest',
        seed: 'soak',
      },
    },
  };
}

export function liveAt(voices, at) {
  return voices.filter(({ start, end }) => start <= at && end > at).length;
}
