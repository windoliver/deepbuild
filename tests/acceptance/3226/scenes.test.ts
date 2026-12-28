import { describe, expect, it } from 'vitest';
import { CASTLE_PACKS, TIMEOUT, audited, castle, issueKeys, mergeBaseShow, sceneCheck, useBuild, useFolders } from './helpers.ts';

const ID = '#3226.351e16fd';
const bin = useBuild();
const folder = useFolders();

describe(`${ID} the shipped scenes audited on the merge base and after`, () => {
  it(`${ID} the castle is audited on the merge base and after, and each item that newly fails is listed`, () => {
    const base = mergeBaseShow();
    const { doc, islands } = castle();
    const check = { ...sceneCheck(), support: { floating: islands } };
    const before = audited(base, folder(), { doc, check, packs: CASTLE_PACKS() }, 'the castle on the merge base');
    const after = audited(bin(), folder(), { doc, check, packs: CASTLE_PACKS() }, 'the castle after');
    for (const [row, when] of [[before, 'on the merge base'], [after, 'after']] as const) {
      expect(['PASS', 'FAIL'], `the castle's audit ${when} is decided: ${row.result}`).toContain(row.result);
    }
    const was = new Set(issueKeys(before));
    const newly = issueKeys(after).filter((k) => !was.has(k));
    console.log(`#3226 castle: ${newly.length} newly failing\n${newly.join('\n')}`);
  }, TIMEOUT);
});
