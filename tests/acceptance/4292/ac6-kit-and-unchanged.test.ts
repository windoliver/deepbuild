import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, NATIVE, TIMEOUT, WASM32, ask, ballWorld, bakeRecord, capMotor, kitCalls, kitFailures, liftCapMotor, liftWorld, mergeBaseBin, none, onWasm32, prebuild,
  releaseBin, stallMotor, type JsonObject,
} from './helpers.ts';

prebuild(['release']);

const ID = AC[6];
const SECONDS = 2;

describe(`${ID} the stall motor's fixtures join the behavior kit once, pass on macOS arm64 and wasm32, and worlds without one bake as before`, () => {
  it(`${ID} the kit's data holds each fixture once, and the reference backend passes them on macOS arm64`, () => {
    const [fixtures, report] = ask(kitCalls());
    none(kitFailures(fixtures!, report!, NATIVE, 'this build'), 'the stall motor fixtures natively');
  }, TIMEOUT);

  it(`${ID} the reference backend passes them in the wasm32 build`, () => {
    const [fixtures, report] = onWasm32(kitCalls());
    none(kitFailures(fixtures!, report!, WASM32, 'wasm32'), 'the stall motor fixtures on wasm32');
  }, TIMEOUT);

  it(`${ID} a world with no stall motor gives step hashes and bake bytes equal to the merge base's, and one with a stall motor bakes other step hashes`, () => {
    const worlds: [string, JsonObject][] = [
      ['the ball turned by a motor capped at 0.8 N·m', ballWorld(capMotor())],
      ['the 2 kg weight lifted by a motor capped at 40 N', liftWorld(2, liftCapMotor())],
    ];
    const here = worlds.map(([what, w]) => bakeRecord(releaseBin(), w, SECONDS, `${what}, here`));
    const stall = bakeRecord(releaseBin(), ballWorld(stallMotor()), SECONDS, 'the ball turned by its stall motor, here');
    none([...here, stall].map((b) => b.problem).filter((p) => p !== ''), 'this build bakes the worlds');
    expect(stall.hashes, 'the stall motor changes the step hashes, so equal hashes below see the motor').not.toEqual(here[0]!.hashes);
    const dir = mkdtempSync(join(tmpdir(), 'deep-4292-base-'));
    try {
      const base = mergeBaseBin(dir);
      expect(base.error, `the merge base ${base.sha} builds its release deep-physics`).toBe('');
      const failures = worlds.flatMap(([what, w], i) => {
        const there = bakeRecord(base.bin, w, SECONDS, `${what}, on the merge base`);
        if (there.problem) return [there.problem];
        const mine = here[i]!;
        const out: string[] = [];
        if (mine.hashes.length === 0 || mine.hashes.join() !== there.hashes.join()) out.push(`${what}: its step hashes differ from the merge base ${base.sha}'s`);
        if (mine.key !== there.key || mine.digest !== there.digest) out.push(`${what}: its bake record (key ${mine.key}, sha256 ${mine.digest}) isn't the merge base's (key ${there.key}, sha256 ${there.digest})`);
        return out;
      });
      none(failures, 'worlds with no stall motor against the merge base');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, TIMEOUT);
});
