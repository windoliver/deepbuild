import { describe, expect, test } from 'vitest';
import {
  AC, BASE_TIMEOUT, STEPS, TIMEOUT, ask, askBase, editedTurnAt, followRead, hashesOf, platformBake, prebuild, show,
  storeDir, turnAt, turnBake, withBase, type JsonObject,
} from './helpers.ts';

prebuild(['release']);
withBase();

const EDITED_END = 270;
const dir = storeDir();

describe(`${AC[3]} a position-only follow is unchanged, and the rotation a follow reads keys the bake`, () => {
  test(`${AC[3]} a world whose follow names a position gives step hashes byte-identical to the merge base's`, () => {
    const here = ask([platformBake()]);
    expect(here.problem, `${here.what} answers`).toBe('');
    const there = askBase([platformBake()]);
    expect(there.problem, `${there.what} answers`).toBe('');
    const mine = hashesOf(here.replies[0]!, STEPS + 1, 'the platform bake here');
    const theirs = hashesOf(there.replies[0]!, STEPS + 1, `the platform bake at the merge base ${there.sha.slice(0, 12)}`);
    expect(typeof mine === 'string' ? mine : '', 'the platform bake here gives its step hashes').toBe('');
    expect(typeof theirs === 'string' ? theirs : '', 'the platform bake at the merge base gives its step hashes').toBe('');
    const k = (mine as string[]).findIndex((h, i) => h !== (theirs as string[])[i]);
    console.log(`the position-only follow's ${STEPS + 1} step hashes here and at ${there.sha.slice(0, 12)}: ${k < 0 ? 'identical' : `first differ after step ${k}`}`);
    expect(k, `the position-only follow's step hash after step ${k} differs from the merge base's`).toBe(-1);
  }, BASE_TIMEOUT);

  test(`${AC[3]} editing one key of the rotation the disc follows changes the bake's key and replays the new turn`, () => {
    const run = ask([
      turnBake(false, { store: dir }),
      turnBake(false, { store: dir }),
      turnBake(false, { store: dir }, EDITED_END),
    ]);
    expect(run.problem, `${run.what} answers`).toBe('');
    const [first, again, edited] = run.replies as [JsonObject, JsonObject, JsonObject];
    for (const [r, w] of [[first, 'the first bake'], [again, 'the same bake again'], [edited, 'the edited bake']] as const) {
      expect(r['ok'], `${w} is baked: ${show(r)}`).toBe(true);
      expect(typeof r['key'] === 'string' && r['key'] !== '', `${w} has a key: ${show(r['key'])}`).toBe(true);
    }
    expect(again['key'], 'the same document bakes under the same key').toBe(first['key']);
    expect(again['reused'], 'the same document is reused from the store').toBe(true);
    console.log(`the bake's key ${String(first['key'])}; with the key at 6 s edited from 450° to ${EDITED_END}°, ${String(edited['key'])}`);
    expect(edited['key'], 'editing one key of the rotation channel changes the bake\'s key').not.toBe(first['key']);
    expect(edited['reused'], 'the edited document is not taken from the store but replayed').toBe(false);
    const old = followRead(first, turnAt, 'the first turn');
    const read = followRead(edited, editedTurnAt(EDITED_END), 'the edited turn');
    expect(old.failures, `the first turn is followed:\n  ${old.failures.join('\n  ')}`).toEqual([]);
    expect(read.failures, `the edited turn is replayed:\n  ${read.failures.join('\n  ')}`).toEqual([]);
  }, TIMEOUT);
});
