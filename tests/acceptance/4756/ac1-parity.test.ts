// #4756.44c3b87b: a 2D world of contacts, hits, rests, wakes and a speed cap bakes to the merge base's step hashes, occurrence
// list, body series (the 2D world's outputs: a 2D world refuses the `outputs` section at the base, README) and bake key,
// each part equal to what the base answered, by SHA-256 of its canonical JSON (fixtures/base-2d.json, recorded by record.mjs
// on the merge base). Two planted wrong programs that change a 2D step's rows are each told apart by the same comparison.
import { describe, expect, it } from 'vitest';
import { CRITERIA, TIMEOUT, STEPS, answersOf, bake, bin, coverageFailures, fixture, parityFailures, physics, prebuild, show, type Planted } from './helpers.ts';

prebuild(null);

const ID = CRITERIA[1];
const none = (failures: string[], what: string): void => expect(failures, `${what}:\n  ${failures.join('\n  ')}`).toEqual([]);

function run(planted?: Planted): { failures: string[]; coverage: string[] } {
  const want = fixture();
  const reply = physics(bin(null), [bake(STEPS)], planted)[0]!;
  expect(reply['ok'], `the 2D world bakes: ${show(reply)}`).toBe(true);
  const got = answersOf(reply, 'the bake');
  return { failures: parityFailures(got, reply, want), coverage: coverageFailures(got) };
}

describe(`${ID} the 2D step keeps the merge base's hashes, rows, series and key`, () => {
  it(`${ID} every step hash, occurrence row, body series and the bake key equal the merge base's, on a world that exercises contacts, hits, rests, wakes and the speed cap`, () => {
    const { failures, coverage } = run();
    none(coverage, 'the world exercises what the comparison needs');
    none(failures, 'the bake equals the merge base byte for byte');
  }, TIMEOUT);

  it(`${ID} a planted step that reads each body's velocity after the solve, not before, writes other hit rows and is caught`, () => {
    const { failures } = run('flat_hit_speed_after_solve');
    expect(failures.length, 'the comparison finds the planted flat_hit_speed_after_solve').toBeGreaterThan(0);
    expect(failures.join('\n'), 'it names the occurrence list').toContain('occurrences');
  }, TIMEOUT);

  it(`${ID} a planted step whose touching pairs are never cleared between steps writes other contact rows and is caught`, () => {
    const { failures } = run('flat_touching_never_cleared');
    expect(failures.length, 'the comparison finds the planted flat_touching_never_cleared').toBeGreaterThan(0);
    expect(failures.join('\n'), 'it names the occurrence list').toContain('occurrences');
  }, TIMEOUT);
});
