import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { LANE_FILE } from '../scripts/lanes.mjs';

const issue = fc.integer({ min: 1, max: 99999 }).map(String);
const word = (most) => fc.stringMatching(new RegExp(`^[a-z0-9-]{1,${most}}$`));
const folder = fc.record({ issue, suffix: fc.option(word(24), { nil: undefined }), sub: fc.option(word(12), { nil: undefined }) });
const pathOf = ({ issue: n, suffix, sub }) => `tests/acceptance/${n}${suffix === undefined ? '' : `-${suffix}`}/${sub === undefined ? '' : `${sub}/`}lane.json`;

test('a lane file in any numbered suite folder, with any lowercase suffix and at most one subfolder, is read with its issue, suffix and subfolder', () => {
  fc.assert(fc.property(folder, (place) => {
    const found = LANE_FILE.exec(pathOf(place));
    assert.ok(found, pathOf(place));
    assert.deepEqual([found[1], found[2], found[3]], [place.issue, place.suffix === undefined ? undefined : `-${place.suffix}`, place.sub]);
  }), { includeErrorInReport: true });
});

test('a lane file named otherwise, folded to capitals, nested deeper or outside a numbered suite is not read', () => {
  const wrong = fc.oneof(
    folder.map((place) => pathOf(place).replace(/lane\.json$/, 'Lane.json')),
    folder.filter((place) => place.suffix !== undefined).map((place) => pathOf({ ...place, suffix: `${place.suffix}X` })),
    fc.tuple(folder, word(8), word(8)).map(([place, a, b]) => pathOf({ ...place, sub: `${a}/${b}` })),
    fc.tuple(folder, fc.stringMatching(/^[a-z][a-z0-9-]{0,7}$/)).map(([place, root]) => pathOf(place).replace(/^tests\/acceptance\/\d+/, `tests/acceptance/${root}`)),
    folder.map((place) => pathOf(place).replace(/^tests\//, 'test/')),
  );
  fc.assert(fc.property(wrong, (path) => {
    assert.equal(LANE_FILE.test(path), false, path);
  }), { includeErrorInReport: true });
});
