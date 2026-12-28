import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CRITERIA, REPO, bincodeOneIn, git } from './helpers.ts';

const ID = CRITERIA[1];
const SUITE_BASE = '9162d8f7b1c084abaab7fc2fe9c5ae1b9f8c076a';

describe(`${ID} bincode 1 is gone from the workspace's Cargo.lock`, () => {
  it(`${ID} the workspace's Cargo.lock resolves no bincode 1.x package`, () => {
    expect(bincodeOneIn(readFileSync(join(REPO, 'Cargo.lock'), 'utf8')), 'bincode 1.x packages in Cargo.lock').toEqual([]);
  });

  it(`${ID} (twin) the lock judge finds bincode 1.3.3 in the Cargo.lock this suite was written at`, () => {
    expect(bincodeOneIn(git(['show', `${SUITE_BASE}:Cargo.lock`]).toString()), 'bincode 1.x packages in the suite base\'s Cargo.lock').toEqual(['bincode 1.3.3']);
  });
});
