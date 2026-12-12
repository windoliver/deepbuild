import { expect, it } from 'vitest';
import {
  AC, SETTINGS, TIMEOUT, TOOL, asksOf, failsNaming, fixtureHash, fixtureName, isPng, none, perceptualOracleBuilt, perceptualRow, perceptualWorld,
  reasonOf, runOracleLane, show, softTool, storeFile, studioDoc, studioPicture, writeWorld, type JsonObject, type PerceptualWorld,
} from './helpers.ts';

const CLEAN = fixtureName('clean');
const SHADOW = fixtureName('shadow-differs');
const PAST = fixtureName('past-ceiling');
const SUBJECT = { pooling: 'subject', subject: 'subject' };
const docs = { clean: studioDoc('clean'), shadow: studioDoc('shadow-differs'), past: studioDoc('past-ceiling') };
const hashes = { clean: fixtureHash(docs.clean, SETTINGS), shadow: fixtureHash(docs.shadow, SETTINGS), past: fixtureHash(docs.past, SETTINGS) };

function askWorld(): PerceptualWorld {
  const w = perceptualWorld();
  writeWorld(w, [
    perceptualRow(w, { slug: 'clean', doc: docs.clean, perceptual: SUBJECT }),
    perceptualRow(w, { slug: 'shadow-differs', doc: docs.shadow, perceptual: SUBJECT }),
    perceptualRow(w, { slug: 'past-ceiling', doc: docs.past, perceptual: { ...SUBJECT, ceiling: 0.01 } }),
  ], {
    ours: {
      [CLEAN]: studioPicture({ patches: [{ box: [16, 16, 24, 48], color: [0.3, 0.3, 0.3] }] }),
      [SHADOW]: studioPicture({ passes: { shadow: 0.2 } }),
      [PAST]: studioPicture({ patches: [{ box: [16, 16, 32, 48], color: [0.1, 0.8, 0.1] }] }),
    },
    tool: { [CLEAN]: studioPicture(), [SHADOW]: studioPicture(), [PAST]: studioPicture() },
  });
  return w;
}

const baselineAsks = (record: JsonObject): JsonObject[] => asksOf(record).filter((a) => String(a['id']).startsWith('oracle:baseline:'));
const asksNaming = (record: JsonObject, name: string, hash: string): JsonObject[] =>
  baselineAsks(record).filter((a) => String(a['id']).includes(hash) || a['fixture_hash'] === hash || (Array.isArray(a['fixtures']) && a['fixtures'].includes(name)));

function firstBaselineAskFaults(w: PerceptualWorld, record: JsonObject): string[] {
  const failures: string[] = [];
  const clean = softTool(record, CLEAN);
  if (clean['verdict'] !== 'BLOCKED' || !reasonOf(clean).startsWith('no_baseline')) failures.push(`${CLEAN}: reads ${String(clean['verdict'])} (${reasonOf(clean)}), not BLOCKED no_baseline`);
  const asked = asksNaming(record, CLEAN, hashes.clean);
  if (asked.length !== 1) failures.push(`${CLEAN}: ${asked.length} first-baseline asks, not one: ${show(asked as never, 900)}`);
  for (const ask of asked) {
    if (ask['id'] !== `oracle:baseline:${hashes.clean}` || ask['fixture_hash'] !== hashes.clean) failures.push(`${CLEAN}: the ask isn't keyed by the fixture's hash ${hashes.clean}: ${show(ask, 600)}`);
    if (ask['tool'] !== TOOL || JSON.stringify(ask['fixtures']) !== JSON.stringify([CLEAN])) failures.push(`${CLEAN}: the ask names ${show(ask['tool'])} and ${show(ask['fixtures'])}`);
    const numbers = (ask['numbers'] ?? {}) as JsonObject;
    for (const key of ['flip', 'gmsd', 'delta_e', 'crushed']) if (numbers[key] === undefined || numbers[key] === null) failures.push(`${CLEAN}: the ask's numbers lack ${key}`);
    const shows = (ask['shows'] ?? {}) as JsonObject;
    for (const key of ['oracle', 'ours', 'flip_map']) {
      const file = storeFile(w, shows[key]);
      if (!file.startsWith(w.store) || !isPng(file)) failures.push(`${CLEAN}: the ask's ${key} isn't a PNG written under the store: ${show(shows[key])}`);
    }
  }
  const shadow = softTool(record, SHADOW);
  if (shadow['verdict'] !== 'FAIL' || shadow['first_differs'] !== 'shadow' || !reasonOf(shadow).startsWith('first_differs: shadow')) failures.push(`${SHADOW}: reads ${String(shadow['verdict'])} (${reasonOf(shadow)}), first_differs ${show(shadow['first_differs'])}, not FAIL naming the shadow pass`);
  if (asksNaming(record, SHADOW, hashes.shadow).length) failures.push(`${SHADOW}: a first baseline was asked for though its shadow pass differs: ${show(asksNaming(record, SHADOW, hashes.shadow) as never, 600)}`);
  const past = softTool(record, PAST);
  const failed = ((past['perceptual'] ?? {}) as JsonObject)['failed'];
  if (past['verdict'] !== 'FAIL' || !Array.isArray(failed) || !failed.includes('ceiling')) failures.push(`${PAST}: reads ${String(past['verdict'])} (${reasonOf(past)}), failed ${show(failed)}, not FAIL past its ceiling`);
  if (asksNaming(record, PAST, hashes.past).length) failures.push(`${PAST}: a first baseline was asked for though its FLIP is past the ceiling`);
  return failures;
}

it(`${AC[9]} a first baseline is asked for once, keyed by the fixture's hash and showing the oracle's frame, ours and the FLIP map, only when every pass before the frame passes and its FLIP is under the ceiling; the shadow pass that differs is named and raises no ask`, () => {
  const w = askWorld();
  perceptualOracleBuilt();
  none(firstBaselineAskFaults(w, runOracleLane(w)), 'the first run');
  const again = runOracleLane(w);
  expect(softTool(again, CLEAN)['verdict']).toBe('BLOCKED');
  expect(asksNaming(again, CLEAN, hashes.clean), 'one fixture hash raises one ask, ever').toEqual([]);
}, TIMEOUT);

it(`${AC[9]} planted asks_on_final_alone: a lane that asks for a first baseline on the final frame alone raises one for the fixture whose shadow pass differs and fails this test`, () => {
  const w = askWorld();
  perceptualOracleBuilt();
  failsNaming(firstBaselineAskFaults(w, runOracleLane(w, { planted: 'asks_on_final_alone' })), SHADOW, 'the planted lane');
}, TIMEOUT);
