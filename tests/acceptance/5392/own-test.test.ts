import { describe, expect, it } from 'vitest';
import { AC, TIMEOUT, cargoTests, ownTestFailures } from './helpers.ts';

describe('deep-player has a test that plays a bundle with a heightmap plate', () => {
  it(`${AC.ownTest} cargo test -p deep-player heightmap runs at least one test and every one passes`, () => {
    const t = cargoTests('heightmap');
    expect(ownTestFailures(t), `cargo test --locked -p deep-player heightmap:\n${t.tail}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC.ownTest} planted twin: a filter no deep-player test matches runs no test and the judge fails it`, () => {
    const t = cargoTests('no_test_is_named_this_5392');
    expect(t.status, `cargo test runs:\n${t.tail}`).toBe(0);
    expect(ownTestFailures(t), 'the judge fails a run of no test').toEqual(['it runs no test whose name contains heightmap']);
  }, TIMEOUT);
});
