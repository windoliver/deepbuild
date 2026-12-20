import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { characterGlb } from './character.ts';
import {
  AC18, MIRRORED, TIMEOUT, clipFacts, footstepsOf, none, placementId, raisedBy, reqId, rigIn, sceneDoc, stored, useBin, useDir, verdictRows,
  type Placed, type Rig,
} from './helpers.ts';

const show = useBin('deep-show');
const dir = useDir();
const RATE = 30;
const MIRROR: Placed = { item: MIRRORED, clip: 'walk', mirror: true, plants: true };

const evidenceIn = (out: string): string => { const evidence = join(out, 'evidence'); mkdirSync(evidence); return evidence; };
const mirroredDoc = (evidence: string, rig: Rig) => {
  stored(evidence, rig.glb);
  stored(evidence, rig.bones);
  return sceneDoc({ title: 'A mirrored walk', assetSha: rig.asset.sha, mapSha: rig.map.sha, fps: RATE, placed: [MIRROR] });
};

describe(`${AC18} the mirrored walk's contacts and its clip facts`, () => {
  it(`${AC18} the mirrored walk passes animation.contacts at 5 cm/s, its clip facts list a left-foot plant at each frame where the source's list a right-foot plant and pass anim.agree, and a planted facts job that keeps the source's sides fails anim.agree, naming the marker`, async () => {
    const out = dir();
    const evidence = evidenceIn(out);
    const rig = await rigIn(out, characterGlb());
    const source = footstepsOf(clipFacts(rig, { animation: 'walk', mirror: false, rate: RATE }), RATE, 'the source\'s facts');
    const mirroredFacts = clipFacts(rig, { animation: 'walk', mirror: true, rate: RATE });
    const mirrored = footstepsOf(mirroredFacts, RATE, 'the mirrored facts');
    const kept = clipFacts(rig, { animation: 'walk', mirror: true, rate: RATE }, 'facts_keep_sides');
    const rights = source.filter((f) => f.bone === 'foot_r');
    expect(rights.length, `the source's facts list a right-foot plant: ${JSON.stringify(source)}`).toBeGreaterThan(0);
    const swapped = rights.flatMap((f) => (mirrored.some((m) => m.bone === 'foot_l' && m.frame === f.frame) ? [] : [`the source lists a right-foot plant ${f.name} at frame ${f.frame}, and the mirrored facts list no left-foot plant there: ${JSON.stringify(mirrored)}`]));
    const contacts = { id: reqId(1), check: { kind: 'animation.contacts', item: MIRRORED, placement: placementId(MIRROR), bones: ['foot_l', 'foot_r'], speed: 0.05 } };
    const agree = (n: number, sha: string) => ({ id: reqId(n), check: { kind: 'anim.agree', item: MIRRORED, placement: placementId(MIRROR), facts: sha } });
    const clean = agree(2, stored(evidence, mirroredFacts.bytes));
    const planted = agree(3, stored(evidence, kept.bytes));
    const rows = verdictRows(show(), evidence, mirroredDoc(evidence, rig), [contacts, clean, planted]);
    const passes = (id: string, kind: string, what: string): string[] => {
      const row = rows.get(id)!;
      return row.result === 'PASS' && raisedBy(row, kind).length === 0 ? [] : [`${what} is ${row.result}, raising ${JSON.stringify(raisedBy(row, kind)).slice(0, 600)}: ${JSON.stringify(row.raw).slice(0, 800)}`];
    };
    const plantedRow = rows.get(planted.id)!;
    const markers = footstepsOf(kept, RATE, 'the planted facts').map((f) => f.name);
    const named = raisedBy(plantedRow, 'anim.agree').filter((i) => markers.some((m) => JSON.stringify(i).includes(m)));
    none([
      ...passes(contacts.id, 'animation.contacts', 'animation.contacts at 5 cm/s on the mirrored walk'),
      ...swapped,
      ...passes(clean.id, 'anim.agree', 'anim.agree with the mirrored facts'),
      ...(plantedRow.result === 'FAIL' && named.length > 0 ? [] : [`facts_keep_sides: anim.agree is ${plantedRow.result} and names none of the markers ${JSON.stringify(markers)}: ${JSON.stringify(plantedRow.raw).slice(0, 800)}`]),
    ], 'the mirrored walk\'s contacts and clip facts');
  }, TIMEOUT);
});
