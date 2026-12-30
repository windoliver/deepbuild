import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect } from 'vitest';
import {
  INSTALLED_GALLERY, REPO, answered, arr, corpusRun, examplesFrom, firstParty, homeAsTilde, kinds, ladderOf, listingOf, obj, once, runShow, sha256, str,
  type CorpusRun, type Example, type JsonObject, type JsonValue, type Row, type World,
} from '../945/helpers.ts';
import { scene3dGallery, temp, world } from '../1077/helpers.ts';
import { MODULE, featuresOf, modelOf, skinLadderFailures, type PartReport, type SkinUser } from './judges.ts';

export { asViewer, exportWeb, temp, world } from '../1077/helpers.ts';

export const PLANTED_SKIN_BUILD = 'test-skin-ladder-kind';
export const PLANTED_SKIN_FEATURE = 'skin.unused';
const BUILD_DEADLINE_MS = 3_500_000;
const TARGET_DIR = process.env['CARGO_TARGET_DIR'] ? resolve(REPO, process.env['CARGO_TARGET_DIR']) : join(REPO, 'target');
const RUSTUP_BIN = '/opt/homebrew/opt/rustup/bin';

export function plantedSkinShow(): string {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    CARGO_INCREMENTAL: process.env['CARGO_INCREMENTAL'] ?? '0',
    CARGO_PROFILE_DEV_DEBUG: process.env['CARGO_PROFILE_DEV_DEBUG'] ?? '0',
    ...(existsSync(RUSTUP_BIN) && !(process.env['PATH'] ?? '').split(':').includes(RUSTUP_BIN) ? { PATH: `${RUSTUP_BIN}:${process.env['PATH'] ?? ''}` } : {}),
  };
  const args = ['build', '--locked', '--bin', 'deep-show', '--features', PLANTED_SKIN_BUILD];
  const built = spawnSync('cargo', args, { cwd: REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: BUILD_DEADLINE_MS, killSignal: 'SIGKILL', env });
  const said = built.error ? built.error.message : homeAsTilde(built.stderr ?? '').split('\n').filter((line) => !/Blocking waiting|Compiling|Finished|Downloaded|Downloading/.test(line)).join('\n').slice(-3000);
  expect(built.status, `deep-show builds with the Cargo feature ${PLANTED_SKIN_BUILD} (README: Planted program): cargo ${args.join(' ')}: ${said}`).toBe(0);
  const path = join(temp('planted'), `deep-show-${PLANTED_SKIN_BUILD}`);
  copyFileSync(join(TARGET_DIR, 'debug', 'deep-show'), path);
  return path;
}

const storedModels = once((): Map<string, { file: string; bytes: Buffer }> => new Map(readdirSync(INSTALLED_GALLERY).filter((file) => /\.(glb|gltf)$/.test(file)).map((file): [string, { file: string; bytes: Buffer }] => {
  const bytes = readFileSync(join(INSTALLED_GALLERY, file));
  return [sha256(bytes), { file, bytes }];
})));

export function storedModel(sha: string): JsonObject | null {
  const packed = firstParty().assets[sha];
  const bytes = storedModels().get(sha)?.bytes ?? (packed === undefined ? undefined : Buffer.from(packed, 'base64'));
  return bytes === undefined ? null : modelOf(bytes);
}

export const skinRows = once((): Row[] => {
  const rows = ladderOf(world(), 'the installed gallery');
  const names = rows.map((row) => row.name);
  expect(skinLadderFailures(names), `the installed ladder's ${MODULE} examples (the ladder holds ${names.join(', ')})`).toEqual([]);
  return rows.filter((row) => row.ladder.module === MODULE);
});

export const skinExamples = once((): Example[] => examplesFrom(skinRows(), INSTALLED_GALLERY, world(), `the installed gallery's ${MODULE} examples`));

export const skinUsers = once((): SkinUser[] => skinExamples().map((e) => ({ name: e.name, uses: featuresOf(e.document, storedModel) })));

export function skinGallery(dir: string, names: readonly string[]): string {
  scene3dGallery(dir, names);
  const documents = skinExamples().filter((e) => names.includes(e.name)).map((e) => e.text);
  for (const [sha, { file }] of storedModels()) if (documents.some((text) => text.includes(sha))) copyFileSync(join(INSTALLED_GALLERY, file), join(dir, file));
  return dir;
}

export const skinCorpus = once((): CorpusRun => {
  const names = skinExamples().map((e) => e.name);
  const ran = corpusRun(world({ gallery: skinGallery(temp('gallery'), names) }), {}, `the ${MODULE} examples`);
  expect(ran.moduleSet, 'the corpus run is on this core\'s module-set digest, as deep_kinds list gives it').toBe(listingOf(world(), 'the installed build').moduleSet);
  return ran;
});

export interface SkinCoverage extends PartReport { part: JsonValue | undefined; issue: JsonValue | undefined }

export function skinCoverageOf(at: World, what: string): SkinCoverage {
  const [reply] = runShow([kinds('coverage', { part: MODULE })], at, `${what}: the ${MODULE} part's coverage report (deep_kinds coverage, part ${MODULE})`);
  const r = answered(reply, `${what}: the ${MODULE} part's coverage report`);
  return {
    part: r['part'], issue: r['issue'], verdict: r['verdict'],
    uncovered: arr(r['uncovered'], `${what}: coverage.uncovered`).map((e, k) => str(e, `${what}: coverage.uncovered[${k}]`)),
    entries: arr(r['entries'], `${what}: coverage.entries`).map((e, k) => { const row = obj(e, `${what}: coverage.entries[${k}]`); return { entry: str(row['entry'], `${what}: coverage.entries[${k}].entry`), examples: row['examples'] }; }),
  };
}
