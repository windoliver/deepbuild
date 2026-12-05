import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };
type CostModel = (costsFile: string) => string[];

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const COMMITTED = join(REPO, 'crates', 'deep-canvas', 'costs.json');
const TARGET = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';
const BUILD_TIMEOUT = 3_600_000;
const NAMED_IN_THE_ISSUE = ['text.shape', 'text.status', 'marks2d.frame'];

let scratch = '';
let deepShow = '';

const isObject = (v: Json | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const shown = (v: unknown): string => (JSON.stringify(v) ?? 'undefined').slice(0, 600);
const readJson = (path: string): JsonObject => JSON.parse(readFileSync(path, 'utf8')) as JsonObject;

function buildDeepShowOnce(): string {
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show'], {
    cwd: REPO,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    env: {
      ...process.env,
      CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
      CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
      PATH: existsSync(RUSTUP_BIN) ? `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` : process.env['PATH'],
    },
  });
  expect(run.error, `cargo runs: ${run.error?.message}`).toBeUndefined();
  expect(run.status, `cargo build --locked --bin deep-show succeeds:\n${run.stderr.slice(-4000)}`).toBe(0);
  const copied = join(scratch, 'deep-show');
  copyFileSync(join(TARGET, 'debug', 'deep-show'), copied);
  return copied;
}

function writeCoefficients(name: string, coefficients: JsonObject): string {
  const path = join(scratch, name);
  writeFileSync(path, `${JSON.stringify(coefficients, null, 2)}\n`);
  return path;
}

function withProfile(coefficients: JsonObject, profile: string): JsonObject {
  const build = isObject(coefficients['build']) ? coefficients['build'] : {};
  return { ...coefficients, build: { ...build, profile } };
}

function everyTermTripled(coefficients: JsonObject): JsonObject {
  const terms = coefficients['terms'] as JsonObject;
  const tripled = Object.fromEntries(
    Object.entries(terms).map(([key, value]) => [
      key,
      Object.fromEntries(Object.entries(value as JsonObject).map(([term, n]) => [term, (n as number) * 3])),
    ]),
  );
  return { ...coefficients, terms: tripled };
}

function plantedFile(profile: string): string {
  return writeCoefficients(`planted-${profile}.json`, withProfile(everyTermTripled(readJson(COMMITTED)), profile));
}

function declaredTerms(terms: Json | undefined): JsonObject {
  if (!isObject(terms)) return {};
  return Object.fromEntries(Object.entries(terms).filter(([, n]) => n !== 0).sort(([a], [b]) => a.localeCompare(b)));
}

function startWithRegistryCall(args: string[]): { status: number | null; first: Json | undefined; stderr: string } {
  const run = mkdtempSync(join(scratch, 'run-'));
  const home = join(run, 'home');
  mkdirSync(home);
  const line = JSON.stringify({ evidence: join(run, 'evidence'), calls: [{ call: 'registry' }] });
  const result = spawnSync(deepShow, args, {
    input: `${line}\n`,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
    timeout: 600_000,
    env: { ...process.env, HOME: home },
  });
  const firstLine = result.stdout.split('\n').find((l) => l.trim() !== '');
  return { status: result.status, first: firstLine === undefined ? undefined : (JSON.parse(firstLine) as Json), stderr: result.stderr };
}

function registryCostsUnlikeTheFile(costModel: CostModel, file: string): string[] {
  const { status, first, stderr } = startWithRegistryCall(costModel(file));
  if (!isObject(first) || first['ok'] !== true) {
    return [`the build doesn't start with ${file}: exit ${status}, first line ${shown(first)}, stderr ${stderr.slice(-600)}`];
  }
  const replies = first['replies'];
  const registry = Array.isArray(replies) ? replies[0] : undefined;
  const costs = isObject(registry) ? registry['costs'] : undefined;
  if (!isObject(costs)) return [`the registry reply lists no costs: ${shown(registry)}`];
  const fileTerms = readJson(file)['terms'] as JsonObject;
  const unlike: string[] = NAMED_IN_THE_ISSUE.filter((key) => !(key in costs)).map((key) => `${key} is not in the registry's costs`);
  for (const [key, cost] of Object.entries(costs)) {
    const listed = declaredTerms(isObject(cost) ? cost['terms'] : undefined);
    const expected = declaredTerms(fileTerms[key]);
    if (JSON.stringify(listed) !== JSON.stringify(expected)) unlike.push(`${key}: registry ${shown(listed)}, file ${shown(expected)}`);
  }
  return unlike;
}

const readsTheFile: CostModel = (file) => ['run', '--costs', file];
const ignoresTheFile: CostModel = () => ['run'];
const refusesEveryFile: CostModel = (file) => ['run', '--costs', writeCoefficients('relabelled-dev.json', withProfile(readJson(file), 'dev'))];

beforeAll(() => {
  scratch = mkdtempSync(join(tmpdir(), 'deep-855-redraft-4631-'));
  deepShow = buildDeepShowOnce();
}, BUILD_TIMEOUT);

afterAll(() => {
  if (scratch) rmSync(scratch, { recursive: true, force: true });
});

describe('#855: a coefficient file from an optimized build is read', () => {
  it("the planted file's twin marked release is read at startup: deep-show run --costs starts and its registry's costs are that file's terms", () => {
    expect(registryCostsUnlikeTheFile(readsTheFile, plantedFile('release'))).toEqual([]);
  });

  it("the committed crates/deep-canvas/costs.json is read the same way: deep-show run --costs starts and its registry's costs are its terms", () => {
    expect(readJson(COMMITTED)['build']).toMatchObject({ profile: 'release' });
    expect(registryCostsUnlikeTheFile(readsTheFile, COMMITTED)).toEqual([]);
  });

  it("the release twin's check fails on a cost model that ignores the --costs file", () => {
    expect(registryCostsUnlikeTheFile(ignoresTheFile, plantedFile('release')).join('\n')).toMatch(/^text\.shape: registry /m);
  });

  it("the release twin's check fails on a cost model that refuses every file", () => {
    expect(registryCostsUnlikeTheFile(refusesEveryFile, plantedFile('release')).join('\n')).toMatch(/doesn't start .*costs_refused/);
  });
});
