import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import {
  DOC, INSTALLED_GALLERY, REPO, answered, arr, corpusRun, examplesFrom, homeAsTilde, kinds, ladderOf, listingOf, obj, once, present, runShow, show, showBin, stage, str, useTemp,
  type CorpusRun, type Example, type JsonObject, type JsonValue, type KindEntry, type Row, type World,
} from '../945/helpers.ts';
import { isObject } from '../945/judges.ts';
import { MODULE, listedBodyKinds, physicsLadderFailures, worldRateOf, worldsOf, type PartEntry, type WorldSteps } from './judges.ts';

export const PLANTED_PHYSICS_FEATURE = 'test-physics-ladder-kind';
export const PLANTED_PHYSICS_KIND = 'physics.unused@1';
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

export function plantedPhysicsShow(): string {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) && !(process.env['PATH'] ?? '').split(':').includes(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  const args = ['build', '--locked', '--bin', 'deep-show', '--features', PLANTED_PHYSICS_FEATURE];
  const built = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: BUILD_DEADLINE_MS, killSignal: 'SIGKILL', env });
  const said = built.error ? built.error.message : homeAsTilde(built.stderr ?? '').split('\n').filter((line) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(line)).join('\n').slice(-3000);
  expect(built.status, `deep-show builds with the Cargo feature ${PLANTED_PHYSICS_FEATURE} (README: Planted program): cargo ${args.join(' ')}: ${said}`).toBe(0);
  const path = join(temp('planted'), `deep-show-${PLANTED_PHYSICS_FEATURE}`);
  copyFileSync(join(TARGET_DIR, 'debug', 'deep-show'), path);
  return path;
}

export const physicsRows = once((): Row[] => {
  const rows = ladderOf(world(), 'the installed gallery');
  const names = rows.map((row) => row.name);
  expect(physicsLadderFailures(names), `the installed ladder's ${MODULE} examples (the ladder holds ${names.join(', ')})`).toEqual([]);
  return rows.filter((row) => row.ladder.module === MODULE);
});

export const physicsExamples = once((): Example[] => examplesFrom(physicsRows(), INSTALLED_GALLERY, world(), `the installed gallery's ${MODULE} examples`));

export function physicsGallery(dir: string, names: readonly string[]): string {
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

export const physicsCorpus = once((): CorpusRun => {
  const names = physicsExamples().map((e) => e.name);
  const ran = corpusRun(world({ gallery: physicsGallery(temp('gallery'), names) }), {}, `the ${MODULE} examples`);
  expect(ran.moduleSet, 'the corpus run is on this core\'s module-set digest, as deep_kinds list gives it').toBe(listingOf(world(), 'the installed build').moduleSet);
  return ran;
});

export interface PhysicsListing { moduleSet: string; modules: string[]; kinds: KindEntry[]; bodies: string[] }

export function physicsKindsOf(at: World, what: string): PhysicsListing {
  const listing = listingOf(at, what);
  const [reply] = runShow([kinds('list')], at, `${what}: deep_kinds list, the ${MODULE} module's row`);
  const head = answered(reply, `${what}: deep_kinds list`);
  const row = arr(head['modules'], `${what}: list.modules`).filter(isObject).find((m) => m['name'] === MODULE);
  return {
    moduleSet: listing.moduleSet, modules: listing.modules,
    kinds: listing.kinds.filter((k) => k.module === MODULE),
    bodies: listedBodyKinds(row && Array.isArray(row['lists']) ? row['lists'] : []),
  };
}

export const availablePhysicsKinds = (listing: PhysicsListing): string[] => [...new Set([...listing.kinds.filter((k) => k.available).map((k) => k.name), ...listing.bodies])].sort();

export interface PhysicsCoverage {
  moduleSet: string; part: JsonValue | undefined; issue: JsonValue | undefined; verdict: JsonValue | undefined;
  uncovered: string[]; entries: PartEntry[];
}

export function physicsCoverageOf(at: World, what: string): PhysicsCoverage {
  const [reply] = runShow([kinds('coverage', { part: MODULE })], at, `${what}: the ${MODULE} part's coverage report (deep_kinds coverage, part ${MODULE})`);
  const r = answered(reply, `${what}: the ${MODULE} part's coverage report`);
  return {
    moduleSet: str(r['module_set'], `${what}: coverage.module_set`), part: r['part'], issue: r['issue'], verdict: r['verdict'],
    uncovered: arr(r['uncovered'], `${what}: coverage.uncovered`).map((e, k) => str(e, `${what}: coverage.uncovered[${k}]`)),
    entries: arr(r['entries'], `${what}: coverage.entries`).map((e, k) => { const row = obj(e, `${what}: coverage.entries[${k}]`); return { entry: str(row['entry'], `${what}: coverage.entries[${k}].entry`), examples: row['examples'] }; }),
  };
}

export const asViewer = (track: readonly JsonObject[]): JsonObject[] => track.map((entry) => ({ ...entry, writer: 'you' }));

export function exportWeb(example: Example, track: JsonObject[]): string {
  const out = join(temp('bundle'), 'web');
  stage(example);
  const replies = runShow([present(example.document), { call: 'export', doc: DOC, out, video: { codec: 'web' }, track }], world(), `${example.name}'s web export`);
  expect(replies[0]!['outcome'], `the app presents ${example.name}: ${show(replies[0], 1500)}`).toBe('presented');
  expect(replies[1]!['outcome'], `${example.name} exports to the web player: ${show(replies[1], 1500)}`).toBe('exported');
  return out;
}

export function worldBakes(example: Example, track: JsonObject[]): WorldSteps[] {
  const worlds = worldsOf(example.document);
  if (worlds.length === 0) return [];
  stage(example);
  const replies = runShow([present(example.document), ...worlds.map(([id]) => ({ call: 'physics_bake', doc: DOC, world: id, track }))], world(), `the app's bake of ${example.name}'s worlds`);
  expect(replies[0]!['outcome'], `the app presents ${example.name}: ${show(replies[0], 1500)}`).toBe('presented');
  return worlds.map(([id, w], k) => {
    const baked = answered(replies[k + 1], `the app's bake of ${example.name}'s world ${id} (physics_bake)`);
    expect(baked['ok'], `the app bakes ${example.name}'s world ${id}: ${show(baked, 1500)}`).toBe(true);
    return { id, rate: worldRateOf(w), stepHashes: arr(baked['step_hashes'], `${example.name}'s world ${id}: physics_bake.step_hashes`).map((h, i) => str(h, `${example.name}'s world ${id}: step_hashes[${i}]`)) };
  });
}
