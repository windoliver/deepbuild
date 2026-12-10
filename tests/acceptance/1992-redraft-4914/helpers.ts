import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect } from 'vitest';
import { AC5, REPO, ownBuild, type JsonObject, type JsonValue, type Renderer } from '../1992-redraft-ac5/helpers.ts';

export const BASE_PIXELS = '#4914.8b845210';

const isObject = (value: JsonValue | undefined): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);
function obj(value: JsonValue | undefined, what: string): JsonObject {
  expect(isObject(value), `${what} is an object, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonObject;
}
function arr(value: JsonValue | undefined, what: string): JsonValue[] {
  expect(Array.isArray(value), `${what} is an array, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe(true);
  return value as JsonValue[];
}
function str(value: JsonValue | undefined, what: string): string {
  expect(typeof value, `${what} is a string, got ${JSON.stringify(value)?.slice(0, 600)}`).toBe('string');
  return value as string;
}
const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
const readJson = (path: string): JsonObject => obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, path);
function inconclusive(reason: string): never {
  expect.fail(`INCONCLUSIVE: ${reason}; this is not a pass`);
}

const GPU_ARGS = ['build', '--locked', '--bin', 'deep-gpu', '--message-format=json-render-diagnostics'];
interface Built { error: string; messages: JsonObject[] }
function cargoBuild(root: string, targetDir: string): Built {
  const env = { ...process.env, CARGO_TARGET_DIR: targetDir, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const run = spawnSync(process.execPath, [join(REPO, 'scripts', 'throttle.mjs'), 'build', '--wait', '60', '--', 'cargo', ...GPU_ARGS], { cwd: root, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024, env });
  if (run.error) return { error: `cargo could not run in ${root}: ${run.error.message}`, messages: [] };
  const messages: JsonObject[] = [];
  const other: string[] = [];
  for (const line of run.stdout.split('\n')) {
    if (line === '') continue;
    try { const m = JSON.parse(line) as JsonValue; if (isObject(m)) { messages.push(m); continue; } } catch { other.push(line); continue; }
    other.push(line);
  }
  if (run.status !== 0) {
    const text = [...other, ...run.stderr.split('\n').filter((l) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading|Fresh/.test(l))].join('\n');
    return { error: `cargo ${GPU_ARGS.join(' ')} failed in ${root} (exit ${run.status}):\n${text.slice(-4000)}`, messages };
  }
  return { error: '', messages };
}

const KEEP = join(REPO, 'target', 'acceptance', '1992-redraft-4914');
const CASTLE = 'packs/examples/castle.json';
const CASTLE_LOOK = 'packs/examples/castle.look.json';
const CASTLE_PACK = 'packs/composites-1.0.0';
const FONTS = 'crates/deep-text/fonts';
const KEPT_FONTS = 'fonts';

function mergeBase(): string {
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  let sha: string;
  try { sha = git('merge-base', 'HEAD', 'origin/main'); } catch { sha = git('merge-base', 'HEAD', 'main'); }
  return git('rev-parse', '--verify', `${sha}^{commit}`);
}
function filesUnder(dir: string, at = ''): string[] {
  return readdirSync(join(dir, at), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(dir, join(at, e.name)) : [join(at, e.name)]));
}
function proven(kept: string, sha: string): boolean {
  try {
    const marker = readJson(join(kept, 'PROVEN.json'));
    const files = Object.entries(obj(marker['files'], 'the marker\'s files'));
    const listed = new Set(files.map(([name]) => name));
    return marker['sha'] === sha && listed.has('deep-gpu') && files.some(([name]) => name.startsWith(`${KEPT_FONTS}/`))
      && filesUnder(kept).every((name) => name === 'PROVEN.json' || listed.has(name))
      && files.every(([name, hash]) => sha256(readFileSync(join(kept, name))) === hash);
  } catch { return false; }
}
function pathCrates(root: string): Set<string> {
  const meta = JSON.parse(execFileSync('cargo', ['metadata', '--locked', '--format-version', '1'], { cwd: root, encoding: 'utf8', maxBuffer: 1024 * 1024 * 1024 })) as JsonValue;
  return new Set(arr(obj(meta, 'cargo metadata')['packages'], 'cargo metadata: packages').map((p) => obj(p, 'a package')).filter((p) => p['source'] === null).map((p) => str(p['name'], 'a package\'s name')));
}

function baseRenderer(seed: string): { sha: string; root: string; bin: string } | string {
  let sha: string;
  try { sha = mergeBase(); } catch (e) { return `the merge base could not be read: ${(e as Error).message}`; }
  const kept = join(KEEP, `base-${sha}`);
  const at = { sha, root: kept, bin: join(kept, 'deep-gpu') };
  if (proven(kept, sha)) { console.log(`${AC5} ${BASE_PIXELS}: the merge base ${sha.slice(0, 12)}'s deep-gpu is kept in ${kept} with its font pack beside it, its marker holds`); return at; }
  const started = Date.now();
  const work = join(KEEP, 'work');
  rmSync(work, { recursive: true, force: true });
  rmSync(kept, { recursive: true, force: true });
  try {
    const src = join(work, 'src');
    mkdirSync(src, { recursive: true });
    execFileSync('git', ['archive', '--format=tar', '-o', join(work, 'src.tar'), sha], { cwd: REPO });
    execFileSync('tar', ['-xf', join(work, 'src.tar'), '-C', src]);
    rmSync(join(work, 'src.tar'));
    const fonts = join(src, FONTS);
    if (!existsSync(fonts) || filesUnder(fonts).length === 0) return `the merge base ${sha.slice(0, 12)} has no font pack at ${FONTS} to keep beside its deep-gpu`;
    const target = join(work, 'target');
    mkdirSync(target);
    if (existsSync(join(seed, 'debug'))) {
      execFileSync('cp', ['-c', '-R', join(seed, 'debug'), join(target, 'debug')]);
      const own = pathCrates(src);
      for (const sub of ['.fingerprint', 'build']) {
        const dir = join(target, 'debug', sub);
        for (const entry of existsSync(dir) ? readdirSync(dir) : []) {
          const crate = /^(.+)-[0-9a-f]{16}$/.exec(entry)?.[1];
          if (crate !== undefined && own.has(crate)) rmSync(join(dir, entry), { recursive: true, force: true });
        }
      }
    }
    const built = cargoBuild(src, target);
    if (built.error !== '') return `the merge base ${sha.slice(0, 12)}'s deep-gpu did not build: ${built.error}`;
    const own = ownBuild(built.messages, src);
    if (own.failures.length > 0 || own.bin === null) {
      return `the merge base ${sha.slice(0, 12)}'s deep-gpu is not shown to be built from its own sources (${own.failures.length} units):\n  ${own.failures.slice(0, 80).join('\n  ')}`;
    }
    mkdirSync(kept, { recursive: true });
    copyFileSync(own.bin, at.bin, constants.COPYFILE_FICLONE);
    cpSync(fonts, join(kept, KEPT_FONTS), { recursive: true });
    for (const path of [CASTLE, CASTLE_LOOK, CASTLE_PACK]) cpSync(join(src, path), join(kept, path), { recursive: true });
    const files = Object.fromEntries(filesUnder(kept).map((name) => [name, sha256(readFileSync(join(kept, name)))]));
    const seconds = Math.round((Date.now() - started) / 1000);
    writeFileSync(join(kept, 'PROVEN.json'), `${JSON.stringify({ sha, built: new Date().toISOString(), seconds, compiled: own.compiled, reused: own.reused, files }, null, 1)}\n`);
    for (const other of readdirSync(KEEP)) if (other.startsWith('base-') && other !== `base-${sha}`) rmSync(join(KEEP, other), { recursive: true, force: true });
    const keptFonts = Object.keys(files).filter((name) => name.startsWith(`${KEPT_FONTS}/`)).length;
    console.log(`${AC5} ${BASE_PIXELS}: the merge base ${sha.slice(0, 12)}'s deep-gpu built from its export in ${seconds} s: ${own.compiled.length} workspace and vendor crates compiled there (${own.compiled.join(', ')}), ${own.reused} third-party units reused; kept in ${kept} with the export's ${FONTS} beside it as ${KEPT_FONTS}/ (${keptFonts} files); the export is deleted`);
    return at;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export function useRenderers(): { mine: () => Renderer; base: () => Renderer; out: () => string } {
  let dir = ''; let mineError = 'the build did not run'; let based: ReturnType<typeof baseRenderer> = 'the merge base\'s build did not run';
  beforeAll(() => {
    if (process.platform !== 'darwin') return;
    dir = mkdtempSync(join(tmpdir(), 'deep-1992-4914-'));
    const seed = process.env['CARGO_TARGET_DIR'] ?? join(REPO, 'target');
    mineError = cargoBuild(REPO, seed).error;
    if (mineError === '') copyFileSync(join(seed, 'debug', 'deep-gpu'), join(dir, 'deep-gpu'), constants.COPYFILE_FICLONE);
    try { based = baseRenderer(seed); } catch (e) { based = `the merge base's build stopped: ${(e as Error).message}`; }
  }, 7_200_000);
  afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); dir = ''; });
  const onMac = (): void => { if (process.platform !== 'darwin') inconclusive(`the GPU layer draws these pixels on macOS only; this is ${process.platform}`); };
  return {
    mine: () => { onMac(); expect(mineError, 'this checkout\'s deep-gpu builds').toBe(''); return { name: 'this checkout', bin: join(dir, 'deep-gpu'), root: REPO }; },
    base: () => {
      onMac();
      if (typeof based === 'string') return expect.fail(based);
      return { name: `the merge base ${based.sha.slice(0, 12)}`, bin: based.bin, root: based.root };
    },
    out: () => dir,
  };
}
