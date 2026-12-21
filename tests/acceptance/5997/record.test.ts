import { beforeAll, describe, expect, it } from 'vitest';
import { failsNaming, none } from '../172/helpers.ts';
import {
  AC, FULL_SET, GAME3D, RECORD, byModuleFailures, laySets, quarterUnderFailures, readRecordText, readSets, recordWith, setNamed, sizeFailures,
} from './helpers.ts';

beforeAll(() => { laySets(); });

describe(`${AC[1]} sets.json records game3d, at least a quarter under full`, () => {
  it(`${AC[1]} ${RECORD} records ${GAME3D} with its modules, digest, hashes and compressed size, measured from its laid files, at most 75% of ${FULL_SET}'s; a record with ${GAME3D} at 80% of ${FULL_SET} fails, naming ${GAME3D} and both sizes`, () => {
    const sets = readSets();
    const game3d = setNamed(sets, GAME3D);
    const full = setNamed(sets, FULL_SET);
    expect(game3d.modules.length, `${GAME3D} lists its modules`).toBeGreaterThan(0);
    expect(game3d.wasm.commit, `${GAME3D}'s player names the commit that holds it`).toMatch(/^[0-9a-f]{40}$/);
    expect(game3d.glue.commit, `${GAME3D}'s glue names the commit that holds it`).toMatch(/^[0-9a-f]{40}$/);
    none(sizeFailures(sets), `every set's laid files are the record's by hash, and Brotli 11 of them is its compressed size within 1%`);
    none(quarterUnderFailures(sets), `${GAME3D} is at least 25% under ${FULL_SET}`);

    const planted = recordWith(readRecordText(), (s) => { s[GAME3D]!['compressed'] = Math.round(0.8 * full.compressed); });
    const failures = quarterUnderFailures(planted);
    failsNaming(failures, GAME3D, `a record with ${GAME3D} at 80% of ${FULL_SET}`);
    failsNaming(failures, String(full.compressed), `a record with ${GAME3D} at 80% of ${FULL_SET}`);
    failsNaming(failures, String(Math.round(0.8 * full.compressed)), `a record with ${GAME3D} at 80% of ${FULL_SET}`);
  });
});

describe(`${AC[5]} each set's code bytes by module`, () => {
  it(`${AC[5]} each set's code_by_module sums to its player's code bytes within 1% and names its modules and core; ${FULL_SET}'s modules less ${GAME3D}'s are what ${GAME3D}'s record leaves out; a record leaving out a module fails, naming it`, () => {
    const sets = readSets();
    const game3d = setNamed(sets, GAME3D);
    none(byModuleFailures(sets), 'every set\'s record by module');
    const dropped = game3d.modules.find((m) => (game3d.code_by_module?.[m] ?? 0) > 0) ?? game3d.modules[0]!;
    const planted = recordWith(readRecordText(), (s) => { delete (s[GAME3D]!['code_by_module'] as Record<string, number>)[dropped]; });
    failsNaming(byModuleFailures(planted), dropped, `a record whose ${GAME3D} code_by_module leaves out ${dropped}`);
  });
});
