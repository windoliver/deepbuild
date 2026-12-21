import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { failsNaming, none, sha256 } from '../172/helpers.ts';
import { AC, GAME3D, HOURS, buildSets, readSets, scratchCheckout, setNamed, useScratch, type Scratch, type SetRecord } from './helpers.ts';

useScratch();

function builtFailures(a: { s: Scratch; files: Buffer[] }, b: { s: Scratch; files: Buffer[] }, recorded: SetRecord): string[] {
  const f: string[] = [];
  ['player_bg.wasm', 'player.js'].forEach((name, i) => {
    const [x, y] = [a.files[i]!, b.files[i]!];
    if (!x.equals(y)) f.push(`${GAME3D}'s ${name} differs between the two builds: ${sha256(x)} and ${sha256(y)}`);
    const want = i === 0 ? recorded.wasm.sha256 : recorded.glue.sha256;
    if (sha256(x) !== want) f.push(`${GAME3D}'s ${name} hashes to ${sha256(x)}, sets.json records ${want}`);
  });
  return f;
}

describe(`${AC[7]} two builds of game3d are byte-identical and are the record's`, () => {
  it(`${AC[7]} two builds of every set by scripts/player-wasm.mjs, in two checkouts at different paths, give a byte-identical ${GAME3D} with the hashes sets.json records; a ${GAME3D} with one byte changed fails, naming ${GAME3D} and both hashes`, () => {
    const recorded = setNamed(readSets(), GAME3D);
    const built = [scratchCheckout('first', 1), scratchCheckout('second', 3)].map((s) => {
      const sets = buildSets(s, `the checkout at depth ${s.root.split('/').length}`);
      const set = setNamed(sets, GAME3D);
      return { s, files: [readFileSync(join(s.root, set.wasm.path)), readFileSync(join(s.root, set.glue.path))] };
    });
    expect(built[0]!.s.root, 'the two checkouts are at different paths').not.toBe(built[1]!.s.root);
    none(builtFailures(built[0]!, built[1]!, recorded), `the two builds of ${GAME3D}`);

    const flipped = Buffer.from(built[1]!.files[0]!);
    flipped.writeUInt8(flipped.readUInt8(flipped.length >> 1) ^ 0x01, flipped.length >> 1);
    const failures = builtFailures(built[0]!, { s: built[1]!.s, files: [flipped, built[1]!.files[1]!] }, recorded);
    failsNaming(failures, GAME3D, `a second ${GAME3D} with one byte changed`);
    failsNaming(failures, sha256(flipped), `a second ${GAME3D} with one byte changed`);
  }, 6 * HOURS);
});
