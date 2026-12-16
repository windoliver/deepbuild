import { describe, expect, it } from 'vitest';
import { CELL, PALETTE, bestShare, opaqueCount, resultOf, sword } from './fixtures.ts';
import {
  AC, PLANTS, TIMEOUT, editMade, failsNaming, hostEdit, inconclusive, linuxEdit, none, outsideDiffers, ranEdit, sha256, shaOf, show, storedFrame, takenAsDrawn,
  type Ran,
} from './helpers.ts';

const REGION = [37, 17, 9, 2];

function judged(ran: Ran): string[] {
  const { frame, failures } = storedFrame(ran);
  if (!frame) return [...ran.failures, ...failures];
  const out = [...ran.failures, ...failures];
  const outside = outsideDiffers(ran, frame, ran.e.taken);
  if (outside.count) out.push(`${outside.count} cells outside the region differ from the source's, first ${outside.first}`);
  out.push(...takenAsDrawn(ran, frame, ran.e.taken));
  const made = editMade(ran.r);
  const found = Number(made['found']);
  const kept = Number(made['kept']);
  if (made['of'] !== ran.source.sha) out.push(`made_by.edit.of is ${show(made['of'])}, not the source ${ran.source.sha}`);
  if (!(Math.abs(found - 0.97) < 0.005)) out.push(`made_by.edit.found is ${show(made['found'])}, not 0.97`);
  if (!(kept > 0.9 && kept <= 1)) out.push(`made_by.edit.kept is ${show(made['kept'])}, not over 0.9`);
  if (show(made['region']) !== show(REGION)) out.push(`made_by.edit.region is ${show(made['region'])}, not the blade and the hand gripping it, ${show(REGION)}`);
  console.log(`${AC[1]}: frame.0 ${shaOf(ran.r, 'frame.0')}, made_by.edit ${show(made)}`);
  return out;
}

describe(`${AC[1]} a raised sword in a room of 6 cells on the right keeps every cell outside the change`, () => {
  it(`${AC[1]} the recorded result in which 97% of the source's cells came back equal and a blade stands in the room stores a frame equal to the source byte for byte outside the region, the blade's cells from the result, found 0.97 and kept over 0.9, and editOf gives those same bytes on macOS arm64 and Linux x86_64`, async () => {
    const e = sword();
    expect([bestShare(e.source, resultOf(e), e.room, e.key), opaqueCount(e.source), e.outside.length], 'the fixture: 97% of the source cells come back equal at the best place, 668 opaque cells, 42 of the differing cells away from the blade').toEqual([0.97, 668, 42]);
    const ran = await ranEdit(e);
    const failures = judged(ran);
    const frame = shaOf(ran.r, 'frame.0');
    const opts = { frame: 0, room: e.room, palette: PALETTE, cell: CELL };
    const unrun: string[] = [];
    const bytes: Record<string, string> = {};
    try {
      const mac = await hostEdit(ran.source.bytes, ran.result, opts);
      bytes[`${mac['platform']}-${mac['arch']}`] = sha256(Buffer.from(String(mac['bytes'] ?? ''), 'base64'));
      if (`${mac['platform']}-${mac['arch']}` !== 'darwin-arm64') unrun.push(`this host is ${mac['platform']}-${mac['arch']}, not macOS arm64`);
    } catch (err) {
      failures.push(`editOf can't be run from packages/jobs/meshgen/tool/sprite-edit.mjs on this host: ${(err as Error).message.slice(0, 600)}`);
    }
    const linux = linuxEdit(ran.source.bytes, ran.result, opts);
    if ('absent' in linux) unrun.push(`Linux x86_64 wasn't run: ${linux.absent}`);
    else if ('failed' in linux) failures.push(linux.failed);
    else {
      if (linux.ran['arch'] !== 'x64' || linux.ran['platform'] !== 'linux') failures.push(`the Linux run reports ${show(linux.ran['platform'])}-${show(linux.ran['arch'])}, not linux-x64`);
      bytes['linux-x64'] = sha256(Buffer.from(String(linux.ran['bytes'] ?? ''), 'base64'));
    }
    for (const [where, sha] of Object.entries(bytes)) if (sha !== frame) failures.push(`editOf on ${where} gives ${sha}, not the job's stored frame.0 ${frame || '(none)'}`);
    console.log(`${AC[1]}: stored frame.0 ${frame}; editOf ${show(bytes)}`);
    none(failures, 'the sword edit');
    if (unrun.length) inconclusive(unrun.join('; '));
  }, TIMEOUT);

  it(`${AC[1]} planted ${PLANTS.wholeResult} stores the whole result, and its frame differs from the source in cells outside the region, the failure naming their count`, async () => {
    const failures = judged(await ranEdit(sword(), { plant: PLANTS.wholeResult }));
    failsNaming(failures, /^42 cells outside the region differ from the source's/, PLANTS.wholeResult);
  }, TIMEOUT);
});
