import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  GODOT_FOLDER, GODOT_ID, GODOT_LABEL, GODOT_VERSION, askWord, census, clone, commitAll, failNamingFailures, godotReference, godotTree, installGodot, obj,
  passFailures, readCensusOf, runShow, show, useShow, useTemp, writeJson, type JsonObject,
} from './helpers.ts';

const AC4 = '#2890.fcaf8064';
const bin = useShow();
const temp = useTemp();

describe(`${AC4} deep_kinds answers an open class name of the engine from the pack's census`, () => {
  it(`${AC4} deep_kinds on a class name whose row is open returns open with the pack's name`, () => {
    const c = readCensusOf(GODOT_FOLDER);
    const open = c.rows.find((r) => r['state'] === 'open');
    expect(open, `${GODOT_FOLDER}'s census has an open row`).toBeDefined();
    const word = String(open!['name']);
    const evidence = join(temp(), 'evidence');
    mkdirSync(evidence, { recursive: true });
    const [installed, answer] = runShow(bin(), { evidence, calls: [installGodot, askWord(word)] });
    expect(installed!['outcome'], `${GODOT_ID}@${GODOT_VERSION} installs with its census: ${show(installed, 3000)}`).toBe('installed');
    expect([answer!['state'], answer!['pack']], `deep_kinds word ${word}, open in the census: ${show(answer)}`).toEqual(['open', `${GODOT_ID}@${GODOT_VERSION}`]);
  }, 3_600_000);

  it(`${AC4} a planted census whose totals are one off its rows fails, naming the pack`, () => {
    const ref = godotReference();
    const t = godotTree(temp(), ref);
    commitAll(t.tree);
    expect(passFailures(census(['--check'], t.tree, t.home), `census.mjs --check on a copy of ${GODOT_FOLDER}`), 'the copy').toEqual([]);
    const planted = clone(ref.census.census);
    const names = obj(obj(planted['totals'], 'totals')['names'], 'totals.names') as JsonObject;
    names['open'] = Number(names['open']) + 1;
    writeJson(join(t.pack, String(ref.census.manifest['census'])), planted);
    expect(failNamingFailures(census(['--check'], t.tree, t.home), GODOT_LABEL, 'a planted census whose open total is one more than its open rows'), 'the planted totals').toEqual([]);
  }, 600_000);
});
