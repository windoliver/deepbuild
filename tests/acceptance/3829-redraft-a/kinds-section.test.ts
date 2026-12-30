import { spawnSync } from 'node:child_process';
import { accessSync, constants, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO = resolve(fileURLToPath(new URL('../../..', import.meta.url)));
const CRITERION = '#3829.4575e2c2';
const CEILING_BYTES = 10_000;
const CHECKED_IN_SKILL = 'skills/deepbuild-canvas/SKILL.md';
const GENERATOR = 'scripts/canvas-skill.mjs';
const BUILD_AND_DUMP_LIMIT_MS = 90 * 60_000; // deadline: a cold cargo build of deep-show that never ends fails the test instead of hanging the lane

function blocked(why: string): never {
  throw Error(`BLOCKED: ${why}; this is not a pass`);
}

function withHomeAsTilde(text: string): string {
  return text.replaceAll(homedir(), '~');
}

function builtDeepShow(): string {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
  };
  delete env['CARGO_TARGET_DIR'];
  const run = spawnSync('cargo', ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', 'full'], { cwd: REPO, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (run.error || run.status !== 0) blocked(`cargo build of deep-show exits ${run.status}: ${withHomeAsTilde(run.error?.message ?? run.stderr.slice(-3000))}`);
  return join(REPO, 'target', 'debug', 'deep-show');
}

function deepShow(): string {
  const supplied = process.env['DEEP_BIN_DIR'];
  const path = supplied === undefined ? builtDeepShow() : join(resolve(supplied), 'deep-show');
  try {
    accessSync(path, constants.X_OK);
  } catch {
    blocked(`${withHomeAsTilde(path)} is missing or not executable`);
  }
  return path;
}

function coreKindsDump(bin: string): unknown {
  const dir = mkdtempSync(join(tmpdir(), 'deep-3829a-dump-'));
  try {
    const run = spawnSync(bin, ['kinds', '--dump', dir], { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
    const dumps = readdirSync(dir).filter((name) => name.endsWith('.json'));
    if (run.status !== 0 || dumps.length !== 1) blocked(`deep-show kinds --dump exits ${run.status} and writes ${dumps.length} dumps, not one: ${withHomeAsTilde((run.stderr ?? '').slice(-2000))}`);
    return JSON.parse(readFileSync(join(dir, dumps[0]!), 'utf8'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function generatedCanvasSkill(): Promise<string> {
  const generator = (await import(pathToFileURL(join(REPO, GENERATOR)).href)) as { canvasSkill?: unknown };
  const canvasSkill = generator.canvasSkill;
  if (typeof canvasSkill !== 'function') blocked(`${GENERATOR} exports no canvasSkill`);
  const text: unknown = canvasSkill(coreKindsDump(deepShow()));
  if (typeof text !== 'string') blocked(`${GENERATOR}'s canvasSkill returns ${typeof text}, not the skill's text`);
  return text;
}

function kindsSectionBytes(skill: string, what: string): number {
  const lines = skill.split('\n');
  const start = lines.findIndex((line) => /^## Kinds\b/.test(line));
  expect(start, `${what} has a "## Kinds" section`).toBeGreaterThanOrEqual(0);
  const next = lines.findIndex((line, at) => at > start && /^## /.test(line));
  return Buffer.byteLength(lines.slice(start, next < 0 ? undefined : next).join('\n'), 'utf8');
}

describe(`${CRITERION} the Kinds section of the canvas skill is at most 10,000 bytes`, () => {
  it(`${CRITERION} the Kinds section of the canvas skill scripts/canvas-skill.mjs generates from deep-show's kinds dump is at most 10,000 bytes`, async () => {
    const what = `the canvas skill ${GENERATOR} generates`;
    const bytes = kindsSectionBytes(await generatedCanvasSkill(), what);
    expect(bytes, `${what}: its Kinds section is ${bytes} bytes, over ${CEILING_BYTES}`).toBeLessThanOrEqual(CEILING_BYTES);
  }, BUILD_AND_DUMP_LIMIT_MS);

  it(`${CRITERION} the Kinds section of the checked-in skills/deepbuild-canvas/SKILL.md is at most 10,000 bytes`, () => {
    const what = `the checked-in ${CHECKED_IN_SKILL}`;
    const bytes = kindsSectionBytes(readFileSync(join(REPO, CHECKED_IN_SKILL), 'utf8'), what);
    expect(bytes, `${what}: its Kinds section is ${bytes} bytes, over ${CEILING_BYTES}`).toBeLessThanOrEqual(CEILING_BYTES);
  });
});
