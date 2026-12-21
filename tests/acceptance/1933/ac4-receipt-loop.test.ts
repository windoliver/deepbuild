import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMEOUT, none, useBuild, useFolders } from '../1938/helpers.ts';
import { shown } from '../435/import/helpers.ts';
import { validate } from '../434/export/helpers.ts';
import {
  AC, CONSTRAINT_PATHS, KEYS, animationsOf, bakedOf, characterDoc, exportCall, exportDoc, exportedBytes, jointsClip, keyFailures, keyTimes, oneMatches,
  readGlb, roundtripIssues, type JsonObject, type Planted,
} from './helpers.ts';

const show = useBuild();
const folder = useFolders();

const exportBoth = (planted?: Planted) => {
  const store = folder();
  return exportDoc(show(), store, characterDoc(store, true), { clips: { act: jointsClip('hold', false), cycle: jointsClip('hold', true) } }, planted, [exportCall(join(store, 'plain.glb'), {})]);
};
const extensionsOf = (bytes: Buffer): string[] => {
  const used = readGlb(bytes).json['extensionsUsed'];
  return Array.isArray(used) ? used.map(String) : [];
};

describe(`${AC[4]} the receipt's baked entry, the validator, and a looping clip's 240 keys`, () => {
  it(`${AC[4]} the receipt lists samples 241 and both constraint paths for the arm's clip, the Khronos validator reports no error and the bake adds no extension, and the looping 2 s clip at 120 Hz writes 240 keys with none at 2 s`, async () => {
    const e = exportBoth();
    const bytes = exportedBytes(e, 'the arm and its looping clip');
    const baked = bakedOf(e, 'the arm and its looping clip');
    const failures: string[] = [];
    const act = baked['act'] as JsonObject | undefined;
    if (act?.['samples'] !== KEYS) failures.push(`baked.act.samples is ${shown(act?.['samples'] ?? null)}, not ${KEYS}`);
    if (JSON.stringify(act?.['constraints']) !== JSON.stringify(CONSTRAINT_PATHS)) failures.push(`baked.act.constraints is ${shown(act?.['constraints'] ?? null)}, not ${shown(CONSTRAINT_PATHS)}`);
    if ((baked['cycle'] as JsonObject | undefined)?.['samples'] !== KEYS - 1) failures.push(`baked.cycle.samples is ${shown((baked['cycle'] as JsonObject | undefined)?.['samples'] ?? null)}, not ${KEYS - 1}`);
    const own = await validate(bytes, 'act.glb');
    if (own.errors !== 0) failures.push(`the pinned Khronos validator reads ${own.errors} errors: ${shown(own.messages.filter((m) => m['severity'] === 0))}`);
    expect(e.more[0]?.['outcome'], `the same figure exported with no clip: ${shown(e.more[0])}`).toBe('exported');
    const plain = extensionsOf(readFileSync(join(dirname(e.out), 'plain.glb')));
    for (const x of extensionsOf(bytes)) if (!plain.includes(x)) failures.push(`the baked file uses ${x}, which the same figure exported with no clip doesn't`);
    const g = readGlb(bytes);
    for (const a of animationsOf(g)) for (const c of (Array.isArray(a['channels']) ? a['channels'] : [])) {
      const target = (c as JsonObject)['target'] as JsonObject;
      if (target['extensions'] !== undefined || !['rotation', 'translation'].includes(String(target['path']))) failures.push(`animation ${String(a['name'])} has a channel on ${shown(target)}, not glTF's own rotation or translation`);
    }
    failures.push(...keyFailures(g, 'act', keyTimes(KEYS), []), ...keyFailures(g, 'cycle', keyTimes(KEYS - 1), []));
    none(failures, 'the receipt, the validator and the looping clip');
  }, TIMEOUT);

  it(`${AC[4]} a planted writer that drops the closing key of the non-looping clip writes 240 and fails asset.roundtrip, naming the clip and the count`, () => {
    const issues = roundtripIssues(exportBoth('drops_closing_key'), 'the arm under drops_closing_key', 'roundtrip.keys');
    oneMatches(issues, 'drops_closing_key', (i) => i['clip'] === 'act' && i['keys'] === KEYS - 1, `naming act and ${KEYS - 1} keys`);
  }, TIMEOUT);
});
