import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC, BASE_COMMIT, REPO, basisFailures, gitShow } from './helpers.ts';

const MANIFEST = join('crates', 'deep-codecs', 'Cargo.toml');

describe(`${AC[1]} the C++ reference transcoder crate and its cc build are gone from Cargo.lock`, () => {
  it(`${AC[1]} Cargo.lock holds no basisu_c_sys and no wasm libc++ vendor of it, no package of deep-codecs's closure builds the transcoder's C or C++ through cc, and crates/deep-codecs/Cargo.toml names no basisu_c_sys`, () => {
    const failures = basisFailures(readFileSync(join(REPO, 'Cargo.lock'), 'utf8'), readFileSync(join(REPO, MANIFEST), 'utf8'));
    expect(failures, 'Cargo.lock and crates/deep-codecs/Cargo.toml are free of the C++ reference transcoder').toEqual([]);
  });

  it(`${AC[1]} wrong program: the base commit's Cargo.lock still holding basisu_c_sys fails the same check, naming it`, () => {
    const failures = basisFailures(gitShow(BASE_COMMIT, 'Cargo.lock'), gitShow(BASE_COMMIT, MANIFEST));
    expect(failures.join('\n'), `the base commit ${BASE_COMMIT} fails the check`).toMatch(/basisu_c_sys/);
  });
});
