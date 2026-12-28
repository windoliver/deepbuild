import { describe, expect, it } from 'vitest';
import {
  AC, EIGHT_KINDS, INSTALLED_GALLERY, PLANTED, batchesOf, coverageOf, examplesOf, expectedEntries, failsNaming, firstParty, listingOf, none, once, show,
  useTemp, writeFixtureGallery, type Example,
} from './helpers.ts';
import {
  FIRST_MODULES, LEFT_OUT_MODULES, MODULE_STATES, PART_MODULES, countedModules, firstTwelveFailures, moduleStateFailures, smallestFailures, smallestOf,
  usedFailures, type Stored,
} from './judges.ts';

const temp = useTemp();
const twelve = once((): Example[] => {
  const examples = examplesOf(INSTALLED_GALLERY, {}, 'the installed gallery');
  none(firstTwelveFailures(examples.map((e) => e.name)), 'the installed ladder');
  return examples;
});
const stored = (name: string, lines: number, kinds: string[]): Stored => ({ name, hash: name, lines, uses: { kinds, exports: [] } });
const WIDE = stored('logic_01_wide', 90, ['logic@1', 'rect@1']);
const SMALL = stored('logic_02_small', 40, ['logic@1']);
const CLOSED = { logic: { issue: 531, closed: true }, marks2d: { issue: 310, closed: true } };

describe(`${AC[4]} coverage: every counted kind and every first-party library export has an example, and each entry names its smallest`, () => {
  it(`${AC[4]} every available kind of the modules on this core's digest that have a closed batch issue, no ladder part of their own and a place in the ladder, and every export of a first-party library interface, is used by at least one example, by the examples' own stored bytes`, () => {
    failsNaming(usedFailures(['logic@1', 'star@1'], [WIDE, SMALL], [{ entry: 'logic@1', examples: [WIDE.name, SMALL.name], smallest: SMALL.name }, { entry: 'star@1', examples: [], smallest: null }]), ['star@1', 'no example uses it'], 'a planted kind no example uses');
    failsNaming(usedFailures(['logic@1'], [WIDE, SMALL], [{ entry: 'logic@1', examples: [WIDE.name, SMALL.name], smallest: SMALL.name }, { entry: 'graph@1', examples: [], smallest: null }]), ['graph@1', 'counts it'], 'a planted report that counts a module the ladder leaves out');
    failsNaming(usedFailures(['logic@1'], [], [{ entry: 'logic@1', examples: [], smallest: null }]), ['logic@1', 'no example uses it'], 'a planted listing with no examples');
    failsNaming(moduleStateFailures(['logic', 'graph', 'physics'], [{ name: 'logic', state: 'counted', issue: undefined }, { name: 'graph', state: 'counted', issue: undefined }, { name: 'physics', state: 'part', issue: 1075 }], { logic: { closed: true } }), ['graph', 'left out'], 'a planted report that counts graph');

    const examples = twelve();
    const listing = listingOf({}, 'the installed build');
    const batches = batchesOf(INSTALLED_GALLERY);
    const report = coverageOf({}, 'the installed ladder');
    expect(report.moduleSet, 'the coverage report is on this core\'s module-set digest').toBe(listing.moduleSet);
    none(moduleStateFailures(listing.modules, report.modules, batches), 'each module\'s state in the coverage report');
    const counted = countedModules(listing.modules, batches);
    expect(counted, 'logic and marks2d, the modules of this issue\'s examples, are counted').toEqual(expect.arrayContaining([...FIRST_MODULES]));
    const expected = expectedEntries(listing, batches, firstParty());
    for (const module of FIRST_MODULES) expect(listing.kinds.filter((k) => k.available && k.module === module).length, `the listing holds available kinds of ${module}`).toBeGreaterThan(0);
    expect(expected.exports.length, 'the first-party library interfaces hold exports').toBeGreaterThan(0);
    none(usedFailures(expected.all, examples, report.entries), 'each counted entry, against the examples that use it');
    expect([report.verdict, report.uncovered], 'the coverage report passes with nothing uncovered').toEqual(['PASS', []]);
  });

  it(`${AC[4]} deep_kinds names each entry's smallest example, by line count and then by number`, () => {
    expect(smallestOf([{ name: 'logic_01_wide', lines: 90 }, { name: 'logic_02_small', lines: 40 }]), 'the smaller of two planted examples is the one with fewer lines').toEqual(['logic_02_small']);
    expect(smallestOf([{ name: 'logic_04_d', lines: 40 }, { name: 'logic_02_b', lines: 40 }, { name: 'logic_03_c', lines: 41 }]), 'on equal line counts the lower number is the smaller').toEqual(['logic_02_b']);
    failsNaming(smallestFailures(['logic@1'], [WIDE, SMALL], [{ entry: 'logic@1', examples: [WIDE.name, SMALL.name], smallest: WIDE.name }]), ['logic@1', SMALL.name], 'a planted report that names the lowest-numbered example');
    const examples = twelve();
    const listing = listingOf({}, 'the installed build');
    const expected = expectedEntries(listing, batchesOf(INSTALLED_GALLERY), firstParty());
    const report = coverageOf({}, 'the installed ladder');
    expect(expected.all.length, 'the listing and the first-party packs give entries to name a smallest example for').toBeGreaterThan(0);
    none(smallestFailures(expected.all, examples, report.entries), 'each entry\'s smallest example');
  });

  it(`${AC[4]} a planted listing that names an entry's lowest-numbered example in place of its smallest fails, naming the entry`, () => {
    const gallery = writeFixtureGallery(temp('smallest'), [{ name: 'logic_91_wide', title: 'A wide counter', lines: 90 }, { name: 'logic_92_small', title: 'A small counter' }], { batches: CLOSED });
    const world = { gallery: gallery.dir };
    const examples = examplesOf(gallery.dir, world, 'the two fixture examples');
    const [wide, small] = [examples.find((e) => e.name === 'logic_91_wide')!, examples.find((e) => e.name === 'logic_92_small')!];
    expect(wide.lines > small.lines && wide.ladder.number < small.ladder.number, 'the lower-numbered fixture example is the longer one').toBe(true);
    const honest = coverageOf(world, 'the two fixture examples');
    none(smallestFailures(['logic@1'], examples, honest.entries), 'logic@1\'s smallest example, as the report names it');
    expect(honest.entries.find((e) => e.entry === 'logic@1')?.smallest, 'the report names the shorter example').toBe(small.name);
    const planted = coverageOf({ ...world, startupPlanted: PLANTED.smallestByNumber }, 'the two fixture examples, by the planted listing');
    expect(planted.entries.find((e) => e.entry === 'logic@1')?.smallest, 'the planted listing names the lowest-numbered example').toBe(wide.name);
    failsNaming(smallestFailures(['logic@1'], examples, planted.entries), ['logic@1', small.name], 'the listing that names an entry\'s lowest-numbered example');
  });
});

describe('Scope: which modules coverage counts', () => {
  it('Scope: a module with no batch issue closed yet is listed as "no examples" and is never covered; a module with its own ladder part under Follow-ups is covered by that part, and the modules this ladder leaves out are never counted', () => {
    const gallery = writeFixtureGallery(temp('batches'), [
      { name: 'logic_91_counter', title: 'A counter' },
      { name: 'marks2d_91_eight', title: 'Eight kinds', marks: EIGHT_KINDS.slice(2) },
    ], { batches: { logic: { issue: 531, closed: true }, marks2d: { issue: 310, closed: false } } });
    const world = { gallery: gallery.dir };
    const listing = listingOf(world, 'the build, over the fixture gallery');
    const batches = batchesOf(gallery.dir);
    const report = coverageOf(world, 'the fixture gallery whose index says marks2d\'s batch issue is open');
    none(moduleStateFailures(listing.modules, report.modules, batches), 'each module\'s state');
    const state = (name: string): unknown => report.modules.find((m) => m.name === name)?.state;
    expect([state('logic'), state('marks2d')], 'logic is counted, and marks2d is listed as "no examples"').toEqual([MODULE_STATES.counted, MODULE_STATES.none]);
    const marks = listing.kinds.filter((k) => k.module === 'marks2d').map((k) => k.name);
    expect(marks.length, 'the listing holds kinds of marks2d').toBeGreaterThan(0);
    expect(report.entries.filter((e) => marks.includes(e.entry)).map((e) => e.entry), 'no kind of marks2d is covered or counted, though an example uses them').toEqual([]);
    expect(report.uncovered.filter((e) => marks.includes(e)), 'and none is reported uncovered').toEqual([]);
    const set = new Set([...Object.keys(PART_MODULES), ...LEFT_OUT_MODULES]);
    const others = listing.kinds.filter((k) => set.has(k.module)).map((k) => k.name);
    expect(report.entries.filter((e) => others.includes(e.entry)).map((e) => e.entry), `no kind of a module with a part of its own or left out of the ladder is counted: ${show(report.entries.map((e) => e.entry), 400)}`).toEqual([]);
    expect(report.entries.find((e) => e.entry === 'logic@1')?.examples, 'logic@1, of a counted module, is covered by the fixture examples that use it').toEqual(['logic_91_counter', 'marks2d_91_eight']);
  });
});
