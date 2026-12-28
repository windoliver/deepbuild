import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  SCENE_FOLDER, SCENE_ID, SCENE_LABEL, SCENE_VERSION, askWord, census, clone, commitAll, failNamingFailures, sceneReference, sceneTree, installScene, obj,
  passFailures, readCensusOf, runShow, show, useShow, useTemp, writeJson, type JsonObject,
} from './helpers.ts';

const AC4 = '#2890.fcaf8064';
const bin = useShow();
const temp = useTemp();

describe(`${AC4} deep_kinds answers an open class name of the engine from the pack's census`, () => {
  it(`${AC4} deep_kinds on a class name whose row is open returns open with the pack's name`, () => {
    const c = readCensusOf(SCENE_FOLDER);
    const open = c.rows.find((r) => r['state'] === 'open');
    expect(open, `${SCENE_FOLDER}'s census has an open row`).toBeDefined();
    const word = String(open!['name']);
    const evidence = join(temp(), 'evidence');
    mkdirSync(evidence, { recursive: true });
    const [installed, answer] = runShow(bin(), { evidence, calls: [installScene, askWord(word)] });
    expect(installed!['outcome'], `${SCENE_ID}@${SCENE_VERSION} installs with its census: ${show(installed, 3000)}`).toBe('installed');
    expect([answer!['state'], answer!['pack']], `deep_kinds word ${word}, open in the census: ${show(answer)}`).toEqual(['open', `${SCENE_ID}@${SCENE_VERSION}`]);
  }, 3_600_000);

  it(`${AC4} a planted census whose totals are one off its rows fails, naming the pack`, () => {
    const ref = sceneReference();
    const t = sceneTree(temp(), ref);
    commitAll(t.tree);
    expect(passFailures(census(['--check'], t.tree, t.home), `census.mjs --check on a copy of ${SCENE_FOLDER}`), 'the copy').toEqual([]);
    const planted = clone(ref.census.census);
    const names = obj(obj(planted['totals'], 'totals')['names'], 'totals.names') as JsonObject;
    names['open'] = Number(names['open']) + 1;
    writeJson(join(t.pack, String(ref.census.manifest['census'])), planted);
    expect(failNamingFailures(census(['--check'], t.tree, t.home), SCENE_LABEL, 'a planted census whose open total is one more than its open rows'), 'the planted totals').toEqual([]);
  }, 600_000);
});
