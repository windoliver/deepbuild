import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import {
  AC, FLIP_TEST_MEAN, REPO, TIMEOUT, deepGpu, deepOracle, failsNaming, field, flipImages, lastJson, none, obj, requireMac, show,
} from './helpers.ts';

interface Flip { map: Buffer; source: string }
const FIXTURE = 'flip-reference';

function folder(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'deep-460-flip-')));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function oracleFlip(dir: string, reference: string, test: string): Flip & { width: number; height: number } {
  const map = join(dir, 'oracle.f32');
  const r = spawnSync(deepOracle(), ['flip', reference, test, '--map', map], { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const answer = lastJson(r, 'deep-oracle flip');
  return { map: readFileSync(map), source: String(answer['source']), width: answer['width'] as number, height: answer['height'] as number };
}

function goldenFlip(dir: string, reference: string, test: string, planted?: string): Flip {
  const out = join(dir, planted ?? 'goldens');
  mkdirSync(out);
  const store = join(out, 'store');
  const scenario = { out, calls: [{ call: 'decide', via: 'you', store, decision: { bless: { fixture: FIXTURE, png: reference } } }, { call: 'golden', store, fixture: FIXTURE, png: test }] };
  const r = spawnSync(deepGpu(), ['run', ...(planted ? ['--planted', planted] : [])], { cwd: REPO, input: `${JSON.stringify(scenario)}\n`, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, timeout: TIMEOUT });
  const answer = lastJson(r, `deep-gpu run${planted ? ` --planted ${planted}` : ''}`);
  const replies = Array.isArray(answer['replies']) ? answer['replies'] : [];
  expect(field(replies[0], 'outcome'), `your blessing of FLIP's reference image: ${show(replies[0] ?? null)}`).toBe('decided');
  const numbers = obj(field(replies[1], 'numbers'), `the golden's numbers (${show(replies[1] ?? null)})`);
  const file = String(numbers['flip_map']);
  return { map: readFileSync(isAbsolute(file) ? file : join(out, file)), source: String(numbers['flip_source']) };
}

function oneFlipProblems(oracle: Flip, goldens: Flip): string[] {
  const problems: string[] = [];
  if (goldens.source !== oracle.source) problems.push(`the GPU goldens compute FLIP in ${goldens.source}, the oracle lanes in ${oracle.source}`);
  if (!goldens.map.equals(oracle.map)) {
    let differ = 0;
    for (let i = 0; i + 4 <= Math.min(goldens.map.length, oracle.map.length); i += 4) if (goldens.map.readUInt32LE(i) !== oracle.map.readUInt32LE(i)) differ += 1;
    problems.push(`the GPU goldens' FLIP map from ${goldens.source} differs from the oracle's (${oracle.source}) at ${differ} of ${oracle.map.length / 4} pixels (${goldens.map.length} and ${oracle.map.length} bytes)`);
  }
  return problems;
}

function meanOf(map: Buffer): number {
  let sum = 0;
  for (let i = 0; i < map.length; i += 4) sum += map.readFloatLE(i);
  return sum / (map.length / 4);
}

it(`${AC[16]} the GPU goldens and the oracle lanes compute FLIP through one function: on FLIP's reference image pair both give the same per-pixel values bit for bit`, () => {
  requireMac();
  deepOracle();
  const { reference, test } = flipImages();
  const dir = folder();
  const oracle = oracleFlip(dir, reference, test);
  expect(oracle.map.length, 'width × height little-endian f32').toBe(oracle.width * oracle.height * 4);
  expect(Math.abs(meanOf(oracle.map) - FLIP_TEST_MEAN), 'the map\'s mean is FLIP\'s expected mean for this pair').toBeLessThan(1e-5);
  expect(existsSync(join(REPO, oracle.source)), `the oracle's FLIP source ${oracle.source} is a file of the checkout`).toBe(true);
  none(oneFlipProblems(oracle, goldenFlip(dir, reference, test)), 'one FLIP');
}, TIMEOUT);

it(`${AC[16]} planted goldens_own_flip: a goldens path that keeps its own FLIP gives different values and fails, naming the file`, () => {
  requireMac();
  deepOracle();
  const { reference, test } = flipImages();
  const dir = folder();
  const oracle = oracleFlip(dir, reference, test);
  const own = goldenFlip(dir, reference, test, 'goldens_own_flip');
  expect(own.source, 'the planted path names its own FLIP\'s file').not.toBe(oracle.source);
  expect(existsSync(join(REPO, own.source)), `${own.source} is a file of the checkout`).toBe(true);
  expect(own.map.equals(oracle.map), 'its values differ').toBe(false);
  failsNaming(oneFlipProblems(oracle, own), own.source, 'the planted goldens path');
}, TIMEOUT);
