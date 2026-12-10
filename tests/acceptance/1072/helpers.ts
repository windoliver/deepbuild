import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import {
  INSTALLED_GALLERY, REPO, answered, arr, corpusRun, examplesFrom, homeAsTilde, kinds, ladderOf, listingOf, obj, once, runShow, showBin, str, useTemp,
  type CorpusRun, type Example, type JsonObject, type JsonValue, type Row, type World,
} from '../945/helpers.ts';
import { isObject } from '../945/judges.ts';
import { CONTROL_REGISTRY, KIND_REGISTRY, MODULE, inputLadderFailures, type PartEntry } from './judges.ts';

export const AC = {
  1: 'AC1 #1072.182d7b42',
  2: 'AC2 #1072.e01a1221',
} as const;

export const PLANTED_INPUT_FEATURE = 'test-input-ladder-kind';
export const PLANTED_INPUT_KIND = 'input.unused';
const BUILD_DEADLINE_MS = 3_500_000;
const TARGET_DIR = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

export const temp = useTemp();

export const shipped = once((): string => {
  const path = join(temp('bin'), 'deep-show');
  copyFileSync(showBin(), path);
  return path;
});
export const world = (more: World = {}): World => ({ bin: shipped(), ...more });

export function plantedInputShow(): string {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) && !(process.env['PATH'] ?? '').split(':').includes(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  const args = ['build', '--locked', '--bin', 'deep-show', '--features', PLANTED_INPUT_FEATURE];
  // deadline: bounds a cargo build that hangs, so it fails instead of holding the lane
  const built = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: BUILD_DEADLINE_MS, killSignal: 'SIGKILL', env });
  const said = built.error ? built.error.message : homeAsTilde(built.stderr ?? '').split('\n').filter((line) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(line)).join('\n').slice(-3000);
  expect(built.status, `deep-show builds with the Cargo feature ${PLANTED_INPUT_FEATURE} (README: Planted programs): cargo ${args.join(' ')}: ${said}`).toBe(0);
  const path = join(temp('planted'), `deep-show-${PLANTED_INPUT_FEATURE}`);
  copyFileSync(join(TARGET_DIR, 'debug', 'deep-show'), path);
  return path;
}

export const inputRows = once((): Row[] => {
  const rows = ladderOf(world(), 'the installed gallery');
  const names = rows.map((row) => row.name);
  expect(inputLadderFailures(names), `the installed ladder's ${MODULE} examples (the ladder holds ${names.join(', ')})`).toEqual([]);
  return rows.filter((row) => row.ladder.module === MODULE);
});

export const inputExamples = once((): Example[] => examplesFrom(inputRows(), INSTALLED_GALLERY, world(), `the installed gallery's ${MODULE} examples`));

export function inputGallery(dir: string, names: readonly string[]): string {
  const index = obj(JSON.parse(readFileSync(join(INSTALLED_GALLERY, 'gallery.json'), 'utf8')) as JsonValue, 'the installed gallery.json');
  const entries = arr(index['examples'], 'the installed gallery.json\'s examples').filter(isObject).filter((e) => typeof e['name'] === 'string' && names.includes(e['name']));
  expect(entries.map((e) => e['name']).sort(), `the installed gallery.json holds an entry for each of ${names.join(', ')}`).toEqual([...names].sort());
  const files = readdirSync(INSTALLED_GALLERY);
  for (const entry of entries) {
    const name = str(entry['name'], 'an entry\'s name');
    const own = [entry['file'], entry['source']].filter((f): f is string => typeof f === 'string');
    for (const file of files) if (file.startsWith(`${name}.`) || own.includes(file)) copyFileSync(join(INSTALLED_GALLERY, file), join(dir, file));
  }
  writeFileSync(join(dir, 'gallery.json'), `${JSON.stringify({ examples: entries, guides: [], ...(index['batches'] === undefined ? {} : { batches: index['batches'] }) }, null, 2)}\n`);
  return dir;
}

export const inputCorpus = once((): CorpusRun => {
  const names = inputExamples().map((e) => e.name);
  const ran = corpusRun(world({ gallery: inputGallery(temp('gallery'), names) }), {}, `the ${MODULE} examples`);
  expect(ran.moduleSet, 'the corpus run is on this core\'s module-set digest, as deep_kinds list gives it').toBe(listingOf(world(), 'the installed build').moduleSet);
  return ran;
});

export interface InputKind { name: string; registry: string; module: string; available: boolean }
export interface InputListing { moduleSet: string; modules: string[]; kinds: InputKind[] }

export function inputKindsOf(at: World, what: string): InputListing {
  const rows: JsonObject[] = [];
  let head: JsonObject | undefined;
  let cursor: string | undefined;
  for (let page = 0; page < 400; page++) {
    const [reply] = runShow([kinds('list', cursor ? { cursor } : {})], at, `${what}: deep_kinds list`);
    const r = answered(reply, `${what}: deep_kinds list`);
    head ??= r;
    rows.push(...arr(r['registries'], `${what}: list.registries`).filter(isObject));
    if (typeof r['next'] !== 'string') break;
    cursor = r['next'];
  }
  const found: InputKind[] = [];
  for (const row of rows) {
    const registry = row['name'];
    if (registry !== CONTROL_REGISTRY && registry !== KIND_REGISTRY) continue;
    for (const e of arr(row['entries'], `${what}: ${String(registry)}'s entries`).filter(isObject)) {
      if (e['module'] !== MODULE) continue;
      found.push({ name: str(e['name'], `${what}: an entry's name in ${String(registry)}`), registry, module: MODULE, available: e['available'] === true });
    }
  }
  return {
    moduleSet: str(head!['module_set'], `${what}: list.module_set`),
    modules: arr(head!['modules'], `${what}: list.modules`).map((m, k) => str(obj(m, `${what}: list.modules[${k}]`)['name'], `${what}: list.modules[${k}].name`)),
    kinds: found,
  };
}

export const availableInputKinds = (listing: InputListing): string[] => [...new Set(listing.kinds.filter((k) => k.available).map((k) => k.name))].sort();

export interface InputCoverage {
  moduleSet: string; part: JsonValue | undefined; issue: JsonValue | undefined; verdict: JsonValue | undefined;
  uncovered: string[]; entries: PartEntry[];
}

export function inputCoverageOf(at: World, what: string): InputCoverage {
  const [reply] = runShow([kinds('coverage', { part: MODULE })], at, `${what}: the ${MODULE} part's coverage report (deep_kinds coverage, part ${MODULE})`);
  const r = answered(reply, `${what}: the ${MODULE} part's coverage report`);
  return {
    moduleSet: str(r['module_set'], `${what}: coverage.module_set`), part: r['part'], issue: r['issue'], verdict: r['verdict'],
    uncovered: arr(r['uncovered'], `${what}: coverage.uncovered`).map((e, k) => str(e, `${what}: coverage.uncovered[${k}]`)),
    entries: arr(r['entries'], `${what}: coverage.entries`).map((e, k) => { const row = obj(e, `${what}: coverage.entries[${k}]`); return { entry: str(row['entry'], `${what}: coverage.entries[${k}].entry`), examples: row['examples'] }; }),
  };
}
