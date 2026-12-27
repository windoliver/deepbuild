import { describe, it } from 'vitest';
import {
  AC, RECIPE, TIMEOUT, blendDoc, failsNaming, isObject, none, paceProgram, presentedFailures, putEvidence, runShow, showCall, showScenario, useBin, useDir,
  type JsonObject, type JsonValue, type Point,
} from './helpers.ts';
import { CLIPS, blendRigGlb } from './rig.ts';

const LISTED = new Set(['instance', 'kind', 'pack', 'key', 'seeds', 'broken_out', 'derived', 'channels', 'placements', 'drivers']);
const EMPTY_IF_LISTED = ['seeds', 'broken_out', 'derived', 'channels'];
const entriesOf = (v: JsonValue | undefined): JsonValue[] => (Array.isArray(v) ? v : isObject(v) ? Object.values(v) : []);

function expansionFailures(reply: JsonObject): string[] {
  const rows = Array.isArray(reply['expansions']) ? reply['expansions'].filter(isObject) : [];
  const row = rows.find((r) => r['instance'] === RECIPE);
  if (!row) return [`deep_show lists no expansion of the recipe placement ${RECIPE}: ${JSON.stringify(reply['expansions'] ?? null).slice(0, 1500)}`];
  const out: string[] = [];
  if (!String(row['kind'] ?? '').includes('blend2')) out.push(`the expansion of ${RECIPE} is listed as kind ${JSON.stringify(row['kind'])}, not blend2`);
  for (const [key, value] of Object.entries(row)) {
    if (!LISTED.has(key)) out.push(`the expansion of ${RECIPE} lists ${key} beside its placements and drivers: ${JSON.stringify(value).slice(0, 600)}`);
    else if (EMPTY_IF_LISTED.includes(key) && entriesOf(value).length) out.push(`the expansion of ${RECIPE} lists ${key} beside its placements and drivers: ${JSON.stringify(value).slice(0, 600)}`);
  }
  const placements = entriesOf(row['placements']).filter(isObject);
  const clips = placements.map((p) => String(p['clip'])).sort();
  if (JSON.stringify(clips) !== JSON.stringify([...CLIPS].sort())) out.push(`the expansion of ${RECIPE} lists placements of the clips ${JSON.stringify(clips)}, not one each of ${JSON.stringify(CLIPS)}`);
  const drivers = entriesOf(row['drivers']);
  if (drivers.length !== CLIPS.length) out.push(`the expansion of ${RECIPE} lists ${drivers.length} drivers, not one per influence of its ${CLIPS.length} clips: ${JSON.stringify(drivers).slice(0, 600)}`);
  return out;
}

function shownExpansion(show: string, evidence: string, planted?: string): JsonObject {
  const p = paceProgram('still', [[0.5, 0.5] as Point], 0);
  putEvidence(evidence, p.bytes);
  const doc = blendDoc({ title: 'Five clips blended by a still point', span: '2s', fps: 30, rig: putEvidence(evidence, blendRigGlb()), program: p }, 'agent');
  const [reply] = runShow(show, showScenario(evidence, [showCall(doc)], planted));
  return reply!;
}

describe(`${AC[8]} what blend2 expands into, as deep_show lists it`, () => {
  const show = useBin('deep-show');
  const dir = useDir();

  it(`${AC[8]} the recipe expands into five placements, one per clip, and five drivers, one per influence, and nothing else, as deep_show lists them`, () => {
    const reply = shownExpansion(show(), dir());
    none([...presentedFailures(reply, 'the blend'), ...expansionFailures(reply)], 'blend2 as deep_show lists it');
  }, TIMEOUT);

  it(`${AC[8]} planted blend2_adds_evaluator adds an evaluator to the expansion and fails the list`, () => {
    const reply = shownExpansion(show(), dir(), 'blend2_adds_evaluator');
    none(presentedFailures(reply, 'the blend under blend2_adds_evaluator'), 'blend2_adds_evaluator presents the blend');
    failsNaming(expansionFailures(reply), [`the expansion of ${RECIPE} lists`], 'blend2 under blend2_adds_evaluator');
  }, TIMEOUT);
});
