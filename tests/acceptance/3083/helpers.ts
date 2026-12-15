// Test-side tools for the #3083 acceptance tests (README: The surface under test). The lab, its web export, the clean
// homes, the Linux aarch64 host and the merge base's deep-show are #172's and #2892's (../172/helpers.ts,
// ../2892/helpers.ts, read only); this file adds what #3083's criteria read that theirs don't: the stills the lab's
// bundle carries, found through its fallback page's manifest (the receipt's file marked `fallback: "manifest"`), and
// the list of stills drawn on this Mac whose bytes changed, each with its reason (README: The list). Every value a test
// compares comes from `deep-show` or the files the export wrote, and every expected value from the issue.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import { FULL, REPO, arr, blocked, obj, sha256, str, type JsonObject, type JsonValue, type WebReceipt } from '../172/helpers.ts';
import { git, gitEnv, inflated, isGzip, mergeBase } from '../2892/helpers.ts';

export const AC = {
  1: 'AC1 #3083.3cf8783d',
  2: 'AC2 #3083.b1a4fdf3',
} as const;

export const CHANGED_STILLS = 'docs/evidence/3083/changed-stills.json';

export function blockedOffMacArm64(): void {
  if (process.platform !== 'darwin' || process.arch !== 'arm64') blocked(`this export must run on this Mac (macOS arm64); this is ${process.platform} ${process.arch}. Unblock: run this file on the reference Mac`);
}

function layPlayerSets(tree: string, what: string): void {
  const sets = obj(obj(JSON.parse(readFileSync(join(tree, 'crates/deep-player/web/dist/sets.json'), 'utf8')) as JsonValue, `${what}: sets.json`)['sets'], `${what}: sets.json's sets`);
  for (const [set, v] of Object.entries(sets)) {
    for (const part of ['wasm', 'glue'] as const) {
      const f = obj(obj(v, `${what}: set ${set}`)[part], `${what}: set ${set}'s ${part}`);
      const path = str(f['path'], `${what}: ${set}'s ${part} path`);
      const commit = str(f['commit'], `${what}: ${set}'s ${part} commit`);
      const r = spawnSync('git', ['cat-file', 'blob', `${commit}:${path}`], { cwd: REPO, env: gitEnv(), maxBuffer: 1 << 30 });
      expect(r.status, `${what}: the repository holds ${path} of the player set ${set} at ${commit} (fetch refs/player/${set}): ${String(r.stderr).slice(-400)}`).toBe(0);
      expect(sha256(r.stdout), `${what}: ${path} at ${commit} is the bytes sets.json names`).toBe(str(f['sha256'], `${what}: ${set}'s ${part} sha256`));
      mkdirSync(dirname(join(tree, path)), { recursive: true });
      writeFileSync(join(tree, path), r.stdout);
    }
  }
}

export function mergeBaseShow(dir: string, what: string): { bin: string; cwd: string; base: string } {
  const base = mergeBase();
  const tree = join(dir, 'tree');
  mkdirSync(tree);
  const tar = join(dir, 'base.tar');
  git(['archive', '--format=tar', `--output=${tar}`, base], `${what}: the merge base's tree`);
  const x = spawnSync('tar', ['-xf', tar, '-C', tree], { encoding: 'utf8' });
  expect(x.status, `${what}: the merge base's tree unpacks: ${x.stderr ?? ''}`).toBe(0);
  rmSync(tar, { force: true });
  layPlayerSets(tree, what);
  const target = join(dir, 'target');
  const args = ['build', '--locked', '--bin', 'deep-show', '--no-default-features', '--features', FULL];
  const env = { ...gitEnv(), CARGO_TARGET_DIR: target, CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0', CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0' };
  const r = spawnSync('cargo', args, { cwd: tree, env, encoding: 'utf8', maxBuffer: 64 << 20 });
  expect(r.status, `${what}: cargo ${args.join(' ')} builds at the merge base ${base}: ${(r.stderr ?? '').split('\n').filter((l) => !/Compiling|Blocking/.test(l)).join('\n').slice(-3000)}`).toBe(0);
  return { bin: join(target, 'debug', 'deep-show'), cwd: tree, base };
}

export interface Still { key: string; path: string; sha: string }

function fallbackManifest(out: string, r: WebReceipt, what: string): JsonObject {
  const f = r.files.find((x) => x.raw['fallback'] === 'manifest');
  expect(f, `${what}: the receipt marks one file fallback: "manifest" (the fallback page's manifest)`).toBeTruthy();
  const b = readFileSync(join(out, f!.path));
  const text = isGzip(b) ? inflated(b) : b;
  expect(typeof text, `${what}: the fallback page's manifest ${f!.path} inflates: ${String(text)}`).not.toBe('string');
  return obj(JSON.parse((text as Buffer).toString('utf8')) as JsonValue, `${what}: the fallback page's manifest`);
}

export function fallbackStills(out: string, r: WebReceipt, what: string): Map<string, Still> {
  const m = fallbackManifest(out, r, what);
  const stills = new Map<string, Still>();
  const add = (key: string, v: JsonValue | undefined): void => {
    const path = str(v, `${what}: the fallback page's ${key} still`);
    const at = join(out, path);
    expect(existsSync(at), `${what}: the fallback page's ${key} still ${path} is in the bundle`).toBe(true);
    stills.set(key, { key, path, sha: sha256(readFileSync(at)) });
  };
  for (const [i, v] of arr(m['states'], `${what}: the fallback page's states`).entries()) {
    const s = obj(v, `${what}: the fallback page's states[${i}]`);
    const id = str(s['id'], `${what}: the fallback page's states[${i}].id`);
    add(id, s['still']);
    for (const [list, word] of [['samples', 'sample'], ['orbit', 'orbit']] as const) {
      const xs = s[list];
      if (xs === undefined || xs === null) continue;
      for (const [k, x] of arr(xs, `${what}: ${id}.${list}`).entries()) add(`${id} ${word} ${k}`, obj(x, `${what}: ${id}.${list}[${k}]`)['still']);
    }
  }
  expect(stills.size, `${what}: the fallback page carries at least one still`).toBeGreaterThan(0);
  return stills;
}

export const describeStills = (stills: Map<string, Still>): string => [...stills.values()].map((s) => `${s.key} ${s.path}`).join(', ');

export interface Listed { was: string | null; now: string | null; reason: string }

export function listedStills(): Listed[] {
  const file = join(REPO, CHANGED_STILLS);
  if (!existsSync(file)) return [];
  const r = obj(JSON.parse(readFileSync(file, 'utf8')) as JsonValue, CHANGED_STILLS);
  const hash = (x: JsonValue | undefined): string | null => (typeof x === 'string' ? x : null);
  return arr(r['changed'], `${CHANGED_STILLS}: changed`).map((v, i) => {
    const e = obj(v, `${CHANGED_STILLS}: changed[${i}]`);
    return { was: hash(e['was']), now: hash(e['now']), reason: typeof e['reason'] === 'string' ? e['reason'] : '' };
  });
}

export function unlistedChanges(was: Map<string, Still>, now: Map<string, Still>, listed: Listed[]): string[] {
  const f: string[] = [];
  for (const key of [...new Set([...was.keys(), ...now.keys()])].sort()) {
    const a = was.get(key)?.sha ?? null; const b = now.get(key)?.sha ?? null;
    if (a === b) continue;
    const moved = `the still ${key} changed its bytes, ${a ?? 'none'} at the merge base and ${b ?? 'none'} now`;
    const entry = listed.find((e) => e.was === a && e.now === b);
    if (!entry) f.push(`${moved}, and ${CHANGED_STILLS} doesn't list it`);
    else if (!entry.reason.trim()) f.push(`${moved}, and ${CHANGED_STILLS} lists it with no reason`);
  }
  return f;
}
