import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import {
  AC, LIMITS, PLUGIN, TIMEOUT, boneMapJob, boneMapTool, evidenceWith, failsNaming, install, isObject, judgeLimits, limitsIssues, listedData, none, openWorld, readProfile, readingOf, reprofiled, sha256, stored,
  type Job, type World,
} from './helpers.ts';
import { FOREARM, WALK_FOREARM_PEAK, humanoidGlb } from './rig.ts';

const NARROWED_MAX = WALK_FOREARM_PEAK.deg - 5;

async function mapped(w: World, tool: string, glbPath: string, what: string, failures: string[]): Promise<{ job: Job; map: Buffer | null }> {
  const job = await boneMapJob(w, tool, glbPath);
  const map = stored(w, job.outputs.bone_map ?? '');
  if (job.status !== 'done' || !map) failures.push(`${what}: ${job.status}, its bone map ${map ? 'held' : 'not held'} in the evidence store, not done: ${job.text}`);
  return { job, map };
}

async function profileChange(plant?: string): Promise<string[]> {
  const shipped = readProfile();
  const narrowed: [number, number] = [shipped.limits[FOREARM]!.swing[0], NARROWED_MAX];
  const w = await openWorld(plant);
  const installed = await install(w, PLUGIN);
  if (installed) return [`BLOCKED: ${installed}`];
  const tool = await boneMapTool(w);
  const glb = humanoidGlb();
  const glbPath = join(w.tmp, 'walker.glb');
  writeFileSync(glbPath, glb);
  const failures: string[] = [];
  const before = await mapped(w, tool, glbPath, 'the bone_map job with the shipped profile', failures);
  const listedBefore = await listedData(w, 'bone_map', 'profile.humanoid');
  if (listedBefore?.sha256 !== shipped.key) failures.push(`deep_kinds lists bone_map's data profile.humanoid as ${JSON.stringify(listedBefore).slice(0, 200)}, not {sha256: ${shipped.key}} before the change`);
  const copy = await reprofiled(w.tmp, FOREARM, narrowed);
  const changed = readProfile(copy);
  const reinstalled = await install(w, copy);
  if (reinstalled) return [...failures, `BLOCKED: asset-tools with ${FOREARM}'s swing range changed to [${narrowed.join(', ')}] and nothing else of its tools changed: ${reinstalled}`];
  const listedAfter = await listedData(w, 'bone_map', 'profile.humanoid');
  if (listedAfter?.sha256 !== changed.key) failures.push(`deep_kinds lists bone_map's data profile.humanoid as ${JSON.stringify(listedAfter).slice(0, 200)}, not {sha256: ${changed.key}} after the change`);
  const after = await mapped(w, tool, glbPath, 'the bone_map rerun after the change', failures);
  if (after.job.cache !== 'miss' || after.job.key === before.job.key) failures.push(`the bone_map rerun after ${FOREARM}'s range changed: cache ${after.job.cache} under key ${after.job.key}, the key before was ${before.job.key}; a key that leaves the profile out reuses the old result, so every ${LIMITS} run that reads its bone map reads the old range`);
  if (!before.map || !after.map) return failures;
  const { rows } = judgeLimits(evidenceWith(glb, before.map, after.map), sha256(glb), [{ item: 'before', clip: 'walk', from: sha256(before.map) }, { item: 'after', clip: 'walk', from: sha256(after.map) }]);
  for (const [item, key] of [['before', shipped.key], ['after', changed.key]] as const) {
    const reading = readingOf(rows.get(item)!, item);
    const read = reading && isObject(reading['profile']) ? reading['profile'] : {};
    if (read['key'] !== key) failures.push(`${LIMITS} on the bone map ${item} the change reads the profile key ${String(read['key'])}, not ${key}: ${JSON.stringify(reading).slice(0, 400)}`);
  }
  const old = rows.get('before')!;
  if (old.result !== 'PASS') failures.push(`${LIMITS} on the walk with the bone map before the change: ${old.result}, raising ${JSON.stringify(limitsIssues(old)).slice(0, 400)}, not PASS under the shipped range`);
  const now = rows.get('after')!;
  const named = limitsIssues(now).find((a) => a['bone'] === FOREARM && JSON.stringify(a['range']) === JSON.stringify(narrowed));
  if (now.result !== 'FAIL' || !named) failures.push(`${LIMITS} on the walk with the rerun's bone map: ${now.result}, raising ${JSON.stringify(limitsIssues(now)).slice(0, 400)}, not FAIL naming ${FOREARM} at ${WALK_FOREARM_PEAK.deg} degrees past the new range [${narrowed.join(', ')}]`);
  return failures;
}

describe(`${AC[3]} the humanoid profile's content key joins the key of every job and check that reads it`, () => {
  it(`${AC[3]} narrowing ${FOREARM}'s swing range in the profile changes the bone_map job's key, the rerun reads the new range, and ${LIMITS} on its bone map names the new profile key and fails the walk past it`, async () => {
    none(await profileChange(), `the profile's ${FOREARM} range changed between two bone_map runs`);
  }, TIMEOUT);

  it(`${AC[3]} planted job-key-no-data leaves the profile out of the job key, reuses the old result and fails, naming ${LIMITS}`, async () => {
    failsNaming(await profileChange('job-key-no-data'), [LIMITS], 'the planted job key that leaves the kind\'s data out');
  }, TIMEOUT);
});
