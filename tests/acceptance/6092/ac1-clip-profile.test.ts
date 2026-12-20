import { describe, it } from 'vitest';
import { failsNaming, job, meshArgs, none, onMesh, openWorld, shaOf, statusOf, type World } from '../125/jobs/helpers.ts';
import { AC1, ASSET_TOOLS, CHECK, DROPPED, TIMEOUT, assetToolsWithBoneOptional, clipWithoutHeadJoint, installed, profileKey, runOf, type Run } from './helpers.ts';

const ACTION = { action: 'walks four steps and waves', duration: 4, loop: false, root: 'travel' };
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const servedKey = (r: Run): string => String(r.data['profile.humanoid'] ?? '');

async function animateAcrossProfileChange(plant?: string): Promise<string[]> {
  const out: string[] = [];
  let w: World;
  try { w = await openWorld(plant ? { plant } : {}); } catch (e) { return [message(e)]; }
  const shipped = await installed(w, ASSET_TOOLS);
  if (shipped) return [`BLOCKED: ${shipped}`];
  const hoodless = clipWithoutHeadJoint();
  const shippedScript = w.provider.script;
  w.provider.script = (stage, body) => (stage === 'animate' ? { files: { glb: hoodless } } : shippedScript(stage, body));
  const made = await job(w, meshArgs('a hiker with a backpack'));
  if (statusOf(made) !== 'done') return [`BLOCKED: the mesh run that makes the character isn't done: ${made.text.slice(0, 900)}`];
  const args = onMesh('animate', { motion: ACTION }, { sha256: shaOf(made, 'mesh') });
  const before = runOf(await job(w, args));
  if (before.status !== 'failed' || before.check !== CHECK || !before.reason.includes(DROPPED)) out.push(`animate on a clip with no head joint under the shipped profile, which marks ${DROPPED} required: ${before.status} ${before.check}, not failed by ${CHECK} naming ${DROPPED}: ${before.text}`);
  if (servedKey(before) !== profileKey(ASSET_TOOLS)) out.push(`the animate job's key names the profile ${servedKey(before) || 'nowhere'}, not the shipped humanoid.json ${profileKey(ASSET_TOOLS)}: ${JSON.stringify(before.data)}`);
  const copy = await assetToolsWithBoneOptional(w.base.tmp, DROPPED);
  const reinstalled = await installed(w, copy);
  if (reinstalled) return [...out, `BLOCKED: asset-tools with only ${DROPPED} no longer required in its profile: ${reinstalled}`];
  const after = runOf(await job(w, args));
  if (after.status !== 'done') out.push(`the rerun of animate after the profile stopped requiring ${DROPPED}: ${after.status} ${after.check}, not done; its clip.profile still requires ${DROPPED}, the old list: ${after.reason || after.text}`);
  if (!before.key || after.key === before.key) out.push(`the animate job's key is ${after.key || 'missing'} after the profile changed, and was ${before.key || 'missing'} before: the key names no profile, so a rerun can reuse an old answer`);
  if (servedKey(after) !== profileKey(copy)) out.push(`after the change the animate job's key names the profile ${servedKey(after) || 'nowhere'}, not the changed humanoid.json ${profileKey(copy)}: ${JSON.stringify(after.data)}`);
  return out;
}

describe(`${AC1} meshgen's clip check reads the served humanoid profile's required bones, and the profile joins the animate job's key`, () => {
  it(`${AC1} a clip with no head joint fails ${CHECK} naming ${DROPPED} under the shipped profile, and is done under a profile that no longer requires ${DROPPED}, with the animate job's key changed`, async () => {
    none(await animateAcrossProfileChange(), 'animate across a change to the profile\'s required bones');
  }, TIMEOUT);

  it(`${AC1} planted clip-profile-copy keeps its own copy of the required bones and fails, naming ${DROPPED}`, async () => {
    failsNaming(await animateAcrossProfileChange('clip-profile-copy'), new RegExp(`^the rerun of animate.*${CHECK}.*no joint for .*\\b${DROPPED}\\b`, 's'), 'the planted clip check that keeps its own copy of the required bones');
  }, TIMEOUT);
});
