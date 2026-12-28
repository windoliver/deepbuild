import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect } from 'vitest';
import { FIXED_CART, git, SEEDED } from '../31/helpers.ts';
import { built } from '../875/helpers.ts';
import { DEFAULT_RULES, SETTINGS } from '../29/h-d.ts';
import {
  draft, open, requirement, settled, startHub, stop, stopHub, tempDir, writes, type ClaimRead, type Hub, type Reading, type Trees, type Worker,
} from '../1018/helpers.ts';

export const AUDIT = { rate: 0.05, seed: 7 } as const;
export const KEYS = 200;
export const READERS = 5;
export const PROMPT = 'make the cart total take the discount off across the shared keys';
export const MOST_AUDITED = 30;

// deadline: the writer's 200 node:test runs at half the cores each take well under a second
export const WRITER_MS = 150_000;
// deadline: five readers' claims carry 200 results each and run only the few audited keys again
export const WAVE_MS = 90_000;

const number = (i: number): string => String(i).padStart(3, '0');
export const checkOf = (i: number): string => `.deepbuild/checks/key-${number(i)}`;
const testOf = (i: number): string => `test/keys/key-${number(i)}.mjs`;
const testBody = (i: number): string =>
  `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\n\ntest('key ${number(i)} holds', () => {\n  assert.equal(${i} + 1, ${i + 1});\n});\n`;

const indices = Array.from({ length: KEYS }, (_, i) => i + 1);
export const ALL_CHECKS = indices.map(checkOf);

function sampleFiles(): Record<string, string> {
  const files: Record<string, string> = { ...SEEDED };
  for (const i of indices) {
    files[testOf(i)] = testBody(i);
    files[checkOf(i)] = `node --test ${testOf(i)}\n`;
  }
  return files;
}

export function auditWorld(trees: number): Trees {
  built();
  const tmp = tempDir();
  const home = join(tmp, 'h');
  const root = join(home, '.deepbuild');
  mkdirSync(join(home, '.claude'), { recursive: true });
  mkdirSync(root, { recursive: true, mode: 0o700 });
  writeFileSync(join(root, 'rules.json'), readFileSync(DEFAULT_RULES, 'utf8'));
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: SETTINGS, audit: AUDIT }, null, 2)}\n`);
  const confirm = join(tmp, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const repo = join(tmp, 'repo');
  mkdirSync(repo);
  git(repo, ['init', '-q', '-b', 'main']);
  for (const [path, bytes] of Object.entries(sampleFiles())) {
    mkdirSync(join(repo, path, '..'), { recursive: true });
    writeFileSync(join(repo, path), bytes);
  }
  git(repo, ['add', '-A']);
  git(repo, ['commit', '-q', '-m', 'the sample repo and its 200 keyed checks']);
  const base = git(repo, ['rev-parse', 'HEAD']);
  const paths: string[] = [];
  for (let i = 1; i <= trees; i++) {
    const tree = join(tmp, `w${i}`);
    git(repo, ['worktree', 'add', '-q', '-b', `session-${i}`, tree, 'main']);
    paths.push(realpathSync(tree));
  }
  const drafts = join(tmp, 'drafts.json');
  const requirements = indices.map((i) => requirement(`R${i}`, `Key ${number(i)} holds`, checkOf(i)));
  writeFileSync(drafts, `${JSON.stringify({ drafts: [draft(PROMPT, requirements)] }, null, 2)}\n`);
  const work = join(tmp, 'work.json');
  writeFileSync(work, `${JSON.stringify({ readings: [] }, null, 2)}\n`);
  return { tmp, home, root, repo: realpathSync(repo), confirm, drafts, work, base, trees: paths };
}

const brief = (r: Reading): string =>
  JSON.stringify(r.claims.map((c) => ({ claim: c.claim, outcome: c.outcome, line: c.line.slice(0, 300), reasons: JSON.stringify(c.verdicts.at(-1)?.data.reasons ?? null).slice(0, 600) })));

async function claimOnce(hub: Hub, w: Trees, trees: string[], bound: number): Promise<Reading> {
  const workers: Worker[] = [];
  for (const tree of trees) workers.push(await open(hub, w, tree, PROMPT));
  for (const k of workers) await writes(k, { 'src/cart.ts': FIXED_CART });
  await Promise.all(workers.map(stop));
  return settled(hub, w, workers, bound);
}

export async function writerRunsEveryKey(hub: Hub, w: Trees): Promise<void> {
  const r = await claimOnce(hub, w, [w.trees[0]!], WRITER_MS);
  const writer = r.claims[0]!;
  const ran = new Set(r.runs.filter((x) => x.claim === writer.claim && x.outcome === 'passed').map((x) => x.check));
  if (writer.outcome !== 'PASS' || ran.size !== KEYS) {
    throw Error(`BLOCKED: the first session's claim must run all ${KEYS} checks clean and read PASS before any read can carry; it ran ${ran.size} clean and reads ${writer.outcome}: ${brief(r)}`);
  }
}

export interface Wave { name: string; reading: Reading; readers: ClaimRead[]; audited: string[] }

export async function readersWave(hub: Hub, w: Trees, trees: string[], name: string): Promise<Wave> {
  const reading = await claimOnce(hub, w, trees, WAVE_MS);
  const claims = new Set(reading.claims.map((c) => c.claim));
  const audited = [...new Set(reading.runs.filter((x) => claims.has(x.claim)).map((x) => x.check))].sort();
  return { name, reading, readers: reading.claims, audited };
}

export function auditsAShare(v: Wave): void {
  for (const c of v.readers) {
    expect(c.outcome, `${v.name}: ${c.claim} reads its ${KEYS} keys, carried or audited, and must read PASS: ${brief(v.reading)}`).toBe('PASS');
  }
  expect(v.audited.length, `${v.name}: at audit.rate ${AUDIT.rate} over ${KEYS} keys the readers' claims must run again a seeded share of the keys, at least one and at most ${MOST_AUDITED}, and carry the rest; they ran ${v.audited.length}: ${v.audited.slice(0, 40).join(', ')}`).toBeGreaterThanOrEqual(1);
  expect(v.audited.length, `${v.name}: at audit.rate ${AUDIT.rate} over ${KEYS} keys the readers' claims must carry all but a seeded share of the keys; they ran ${v.audited.length} again: ${v.audited.slice(0, 40).join(', ')}; ${brief(v.reading)}`).toBeLessThanOrEqual(MOST_AUDITED);
}

export function firstDiffering(a: Wave, b: Wave): string | undefined {
  const inA = new Set(a.audited);
  const inB = new Set(b.audited);
  return [...new Set([...a.audited, ...b.audited])].sort().find((check) => inA.has(check) !== inB.has(check));
}

export function sameKeysAudited(a: Wave, b: Wave): void {
  const first = firstDiffering(a, b);
  const where = first === undefined ? '' : a.audited.includes(first) ? `audited on ${a.name}, not on ${b.name}` : `audited on ${b.name}, not on ${a.name}`;
  expect(first, `audit.seed ${AUDIT.seed} must audit the same keys on ${a.name} and ${b.name}; the first key that differs is ${first} (${where}); ${a.name} audited [${a.audited.join(', ')}], ${b.name} audited [${b.audited.join(', ')}]`).toBeUndefined();
}

export async function hubRun(w: Trees, plant: string | undefined, steps: (hub: Hub) => Promise<Wave>): Promise<Wave> {
  const hub = await startHub(w, { plant });
  try {
    return await steps(hub);
  } finally {
    await stopHub(hub);
  }
}
