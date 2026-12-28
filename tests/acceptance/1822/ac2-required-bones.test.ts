import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { AC, PLUGIN, REQUIRED_CHECK, TIMEOUT, boneMapJob, boneMapTool, failsNaming, install, none, openWorld, stored } from './helpers.ts';
import { humanoidGlb } from './rig.ts';

async function rigs(plant?: string): Promise<string[]> {
  const w = await openWorld(plant);
  const installed = await install(w, PLUGIN);
  if (installed) return [`BLOCKED: ${installed}`];
  const tool = await boneMapTool(w);
  const footless = join(w.tmp, 'footless.glb');
  const whole = join(w.tmp, 'whole.glb');
  writeFileSync(footless, humanoidGlb(undefined, ['foot_l', 'toes_l']));
  writeFileSync(whole, humanoidGlb());
  const failures: string[] = [];
  const lacking = await boneMapJob(w, tool, footless);
  const kept = Object.values(lacking.outputs).filter((sha) => stored(w, sha) !== null);
  if (lacking.status !== 'failed' || lacking.check !== REQUIRED_CHECK || !lacking.reason.includes('foot_l') || !/\bprofile humanoid\b/.test(lacking.reason) || kept.length) {
    failures.push(`the bone_map job on the rig with no left foot: ${lacking.status}${lacking.check ? ` by ${lacking.check}` : ''}, keeping ${kept.length} outputs, not failed by ${REQUIRED_CHECK} naming foot_l and the profile humanoid with nothing kept: ${lacking.text}`);
  }
  const all = await boneMapJob(w, tool, whole);
  const map = stored(w, all.outputs.bone_map ?? '');
  if (all.status !== 'done' || !map || !(JSON.parse(map.toString('utf8')) as { bones?: Record<string, unknown> }).bones?.foot_l) failures.push(`the bone_map job on the same rig with every required bone: ${all.status}, its bone map ${map ? 'held' : 'not held'} in the evidence store, not done with a bone map that maps foot_l: ${all.text}`);
  return failures;
}

describe(`${AC[2]} a bone_map job requires every bone the humanoid profile marks required`, () => {
  it(`${AC[2]} a bone_map job on a rig with no left foot fails, naming foot_l and the profile humanoid, and the same rig with every required bone passes`, async () => {
    none(await rigs(), 'bone_map jobs on the rig with no left foot and on the whole rig');
  }, TIMEOUT);

  it(`${AC[2]} planted bone-map-require-only requires only the job's require, passes the rig with no left foot and fails, naming foot_l`, async () => {
    failsNaming(await rigs('bone-map-require-only'), ['foot_l'], `the planted ${REQUIRED_CHECK} that requires only the job's require`);
  }, TIMEOUT);
});
