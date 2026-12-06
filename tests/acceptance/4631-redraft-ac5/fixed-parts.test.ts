import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
type Reference = { model: string; chip: string; memoryBytes: number };

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHIPPED = join(REPO, 'crates', 'deep-canvas', 'costs.json');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const BUILD_TIMEOUT = 3_600_000;
const PASSES_THE_BENCH_MEASURES = [
  'scene3d.geometry',
  'scene3d.output',
  'effects.grid',
  'effects.shadow',
  'effects.particles',
  'effects.outline',
  'effects.glow',
];

const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 800);
const readJson = (path: string): JsonObject => JSON.parse(readFileSync(path, 'utf8')) as JsonObject;

function passesWithoutAFixedPart(terms: Json | undefined, termsOf: (terms: JsonObject, pass: string) => Json | undefined): string[] {
  if (!isObject(terms)) return [`no terms: ${shown(terms)}`];
  return PASSES_THE_BENCH_MEASURES.flatMap((pass) => {
    const own = termsOf(terms, pass);
    const fixed = isObject(own) ? own['ns_per_pass'] : undefined;
    return typeof fixed === 'number' && Number.isFinite(fixed) && fixed > 0 ? [] : [`${pass} has no fixed part: ${shown(own)}`];
  });
}

async function referenceMacs(): Promise<Reference[]> {
  const { references } = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as { references: Reference[] };
  return references;
}

function buildDeepShow(): string {
  const run = spawnSync('sh', ['scripts/lease', 'cargo', 'build', '--locked', '--bin', 'deep-show'], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PATH: existsSync(RUSTUP_BIN) ? `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` : process.env['PATH'] },
  });
  expect(run.error, `scripts/lease runs: ${run.error?.message}`).toBeUndefined();
  expect(run.status, `sh scripts/lease cargo build --locked --bin deep-show succeeds:\n${run.stderr.slice(-4000)}`).toBe(0);
  return join(TARGET, 'debug', 'deep-show');
}

function startWithTheShippedCosts(deepShow: string, scratch: string): Json | undefined {
  const home = join(scratch, 'home');
  mkdirSync(home, { recursive: true });
  const line = JSON.stringify({ evidence: join(scratch, 'evidence'), calls: [{ call: 'registry' }] });
  const run = spawnSync(deepShow, ['run', '--costs', SHIPPED], {
    input: `${line}\n`,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    timeout: 600_000,
    env: { ...process.env, HOME: home },
  });
  const first = run.stdout.split('\n').find((l) => l.trim() !== '');
  expect(first, `deep-show answers a line: exit ${run.status}, stderr ${run.stderr.slice(-1500)}`).toBeDefined();
  return JSON.parse(first as string) as Json;
}

describe('#4631: the shipped coefficients give each pass the bench measures a fixed part', () => {
  it('the shipped costs.json, written by a release build on a reference Mac, gives each of the 7 passes the bench measures an ns_per_pass', async () => {
    const shipped = readJson(SHIPPED);
    const fingerprint = shipped['fingerprint'];
    const references = await referenceMacs();
    const onAReferenceMac = references.some(
      (r) => isObject(fingerprint) && fingerprint['model'] === r.model && fingerprint['chip'] === r.chip && fingerprint['memoryBytes'] === r.memoryBytes,
    );
    expect(onAReferenceMac, `the fingerprint ${shown(fingerprint)} is a reference Mac's`).toBe(true);
    expect(shipped['build']).toMatchObject({ profile: 'release' });
    expect(passesWithoutAFixedPart(shipped['terms'], (terms, pass) => terms[pass])).toEqual([]);
  });

  describe('through the seal', () => {
    let scratch = '';
    let deepShow = '';

    beforeAll(() => {
      scratch = mkdtempSync(join(tmpdir(), 'deep-4631-redraft-ac5-'));
      deepShow = buildDeepShow();
    }, BUILD_TIMEOUT);

    afterAll(() => {
      if (scratch) rmSync(scratch, { recursive: true, force: true });
    });

    it('deep-show run --costs with the shipped costs.json seals, and its registry prices each of the 7 measured passes with its fixed part', () => {
      const first = startWithTheShippedCosts(deepShow, scratch);
      expect(isObject(first) && first['ok'], `the seal accepts the shipped file: ${shown(first)}`).toBe(true);
      const replies = isObject(first) ? first['replies'] : undefined;
      const registry = Array.isArray(replies) ? replies[0] : undefined;
      const costs = isObject(registry) ? registry['costs'] : undefined;
      const shippedTerms = readJson(SHIPPED)['terms'] as JsonObject;
      const listed = (terms: JsonObject, pass: string): Json | undefined => {
        const cost = terms[pass];
        return isObject(cost) ? cost['terms'] : undefined;
      };
      expect(passesWithoutAFixedPart(costs, listed)).toEqual([]);
      for (const pass of PASSES_THE_BENCH_MEASURES) {
        const sealed = isObject(costs) ? listed(costs, pass) : undefined;
        expect(isObject(sealed) ? sealed['ns_per_pass'] : undefined, `${pass}'s sealed ns_per_pass`).toBe((shippedTerms[pass] as JsonObject)['ns_per_pass']);
      }
    });
  });
});
