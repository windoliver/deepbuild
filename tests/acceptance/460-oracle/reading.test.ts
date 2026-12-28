import { it } from 'vitest';
import {
  AC, SETTINGS, TIMEOUT, TOOL, canonical, deepOracle, deepShow, failsNaming, field, fixtureHash, fixtureName, flipImages, lightFixture, none, oracleWorld, rendererPlan,
  rowIn, runOn, show, studio, type FixtureSpec, type JsonObject, type ModelPlan,
} from './helpers.ts';

const PASSING = fixtureName('studio-passing');
const FAILING = fixtureName('studio-failing');
const MODEL: ModelPlan = {
  says: {
    FAIL: 'acceptable: the subject is a little darker, as a second renderer\'s light would read',
    PASS: 'too dark: the subject reads darker than the room around it',
  },
  observations: [{ category: 'exposure_tone', number: 1 }, { category: 'mood', number: 2 }],
};
const RED_SUBJECT = { name: 'red-subject', comparison: 'base-color', path: '/items/subject-paint/params/base_color', value: [1, 0, 0, 1] };

function studioFixture(slug: string, wall: number, twins: JsonObject[]): FixtureSpec {
  const doc = studio(slug, wall);
  return {
    slug, lanes: ['oracle'], tools: [TOOL], doc, settings: SETTINGS, twins,
    comparisons: [{ name: 'base-color', pass: 'base_color', max: 0.02 }],
    perceptual: { pooling: 'subject', subject: 'subject', baseline: { fixture_hash: fixtureHash(doc, SETTINGS), flip: 0, gmsd: 0, delta_e: 0 } },
  };
}

function readingsRun(planted?: string): JsonObject {
  deepOracle();
  deepShow();
  flipImages();
  const w = oracleWorld(
    [lightFixture(), studioFixture('studio-passing', 0.18, [RED_SUBJECT]), studioFixture('studio-failing', 0.2, [])],
    { ours: rendererPlan('ours', '0'), [TOOL]: rendererPlan('stub outside renderer', '1.0', { [FAILING]: { gain: 0.6 } }) },
    MODEL,
  );
  return runOn(w, 'oracle', planted);
}

function verdictsAfterReadings(record: JsonObject): string[] {
  const failures: string[] = [];
  for (const [fixture, verdict] of [[PASSING, 'PASS'], [FAILING, 'FAIL']] as const) {
    const row = rowIn(record, fixture);
    const tool = field(row, 'oracle', 'tools', TOOL);
    const reading = field(tool, 'perceptual', 'reading');
    const read = { row: field(row, 'verdict') ?? null, tool: field(tool, 'verdict') ?? null, perceptual: field(tool, 'perceptual', 'verdict') ?? null };
    if (read.row !== verdict || read.tool !== verdict || read.perceptual !== verdict) failures.push(`${fixture}: with a model's reading attached it reads ${show(read)}, not ${verdict}; reason ${show(field(tool, 'reason') ?? null)}`);
    if (field(reading, 'says') !== MODEL.says[verdict]) failures.push(`${fixture}: the model's reading isn't attached to its ${verdict} comparison: ${show(reading ?? null)}`);
    else if (show(canonical(field(reading, 'observations') ?? null)) !== show(canonical([MODEL.observations[0]!])) || field(reading, 'dropped') !== 1) failures.push(`${fixture}: the reading keeps observations outside the closed list: ${show(reading)}`);
  }
  return failures;
}

it(`${AC[7]} a stub model's reading of "acceptable" attached to a failed comparison leaves it FAIL, and one of "too dark" attached to a passing comparison leaves it PASS`, () => {
  none(verdictsAfterReadings(readingsRun()), 'readings annotate and never decide');
}, TIMEOUT);

it(`${AC[7]} planted review_decides: a lane whose model's "acceptable" turns a FAIL into a PASS fails, naming the fixture`, () => {
  failsNaming(verdictsAfterReadings(readingsRun('review_decides')), FAILING, 'the planted lane');
}, TIMEOUT);
