import { describe, expect, it } from 'vitest';
import {
  MODEL, PROMPT, TIMEOUT, VERSION, brief, cleanFrames, isSha, kitOf, kitReplies, kitRun, kitRunOf, namesEveryPlant, none, plantsOn,
  proof, readEvidence, requireMetal, reviewKit, run, same, scenarioOf, sha256, tableFailures, useFolders, useShow,
  type Frame, type JsonObject, type JsonValue, type Kit, type KitReplies, type KitRun,
} from './helpers.ts';

const AC2 = '#3227.9164746d';
const AC4 = '#3227.13116a1c';
const show = useShow();
const folder = useFolders();

let kept: Kit | undefined;
function listing(): Kit {
  kept ??= kitOf(run(show(), scenarioOf(folder(), { calls: [reviewKit()] }))[0]!, 'review_kit');
  return kept;
}
function kitRunWith(replies: KitReplies, evidence: string, what: string): KitRun {
  return kitRunOf(run(show(), scenarioOf(evidence, { calls: [kitRun()], model: { kit: replies } }))[0]!, what);
}
function firstNumber(f: Frame): number {
  expect(f.numbers.length, `frame ${f.id}'s ID view numbers an item for the stub to name`).toBeGreaterThan(0);
  return f.numbers[0]!.n;
}

function recordFailures(run: KitRun, kit: Kit, replies: KitReplies, evidence: string): string[] {
  const failures: string[] = [];
  const k = run.key;
  if (k['model'] !== MODEL) failures.push(`the key's model is ${brief(k['model'])}, not ${MODEL}`);
  if (k['version'] !== VERSION) failures.push(`the key's version is ${brief(k['version'])}, not ${VERSION}`);
  if (k['prompt'] !== sha256(PROMPT)) failures.push(`the key's prompt is ${brief(k['prompt'])}, not the prompt's SHA-256 ${sha256(PROMPT)}`);
  if (k['kit'] !== kit.sha256) failures.push(`the key's kit is ${brief(k['kit'])}, not the kit's hash ${kit.sha256}`);
  if (!Array.isArray(k['views']) || k['views'].length === 0) failures.push(`the key names no views: ${brief(k)}`);
  if (!isSha(k['sha256'])) failures.push(`the key's own hash ${brief(k['sha256'])} is no SHA-256`);
  if (run.replies.length !== 2 * kit.frames.length) failures.push(`the run records ${run.replies.length} replies, not two for each of the kit's ${kit.frames.length} frames`);
  for (const f of kit.frames) for (const order of [1, 2]) {
    const got = run.replies.filter((r) => r.frame === f.id && r.order === order);
    if (got.length !== 1) { failures.push(`frame ${f.id} has ${got.length} replies in order ${order}, not one`); continue; }
    const bytes = readEvidence(evidence, got[0]!.sha256);
    const parsed = bytes && sha256(bytes) === got[0]!.sha256 ? (JSON.parse(bytes.toString('utf8')) as JsonValue) : null;
    if (!same(parsed, replies[f.id]![order - 1])) failures.push(`frame ${f.id}, order ${order}: the reply recorded under ${got[0]!.sha256} is ${brief(parsed, 300)}, not the model's`);
  }
  return failures;
}

describe(`${AC2} a stub that names every plant and nothing else reads every category`, () => {
  it(`AC2 ${AC2} with a stub that names every plant and nothing else, every category is read and the kit run records hit 1, false 0 and agree 1 for each`, () => {
    requireMetal('the kit run');
    const kit = listing();
    const evidence = folder();
    const replies = namesEveryPlant(kit);
    const r = kitRunWith(replies, evidence, 'kit_run, a stub naming every plant');
    const failures = tableFailures(r, () => ({ hit: 1, false: 0, agree: 1, status: 'read', failed: [] }), 'a stub naming every plant');
    if (r.notRead.length !== 0) failures.push(`the run lists ${r.notRead.join(', ')} as not read`);
    none([...failures, ...recordFailures(r, kit, replies, evidence)], 'every category is read with hit 1, false 0 and agree 1, by a key of the model, its version, its prompt, its views and the kit');
    proof('table, a stub naming every plant', { key: r.key, table: r.table as unknown as JsonObject });
  }, TIMEOUT);
});

describe(`${AC4} a stub that reports on clean frames, or answers by the frames' order, leaves its category not_read, named with the reading that failed`, () => {
  it(`AC4 ${AC4} a stub that reports extra_item on 2 of 10 clean frames reads false 0.2 and leaves extra_item not_read, named with false`, () => {
    requireMetal('the kit run');
    const kit = listing();
    const clean = cleanFrames(kit);
    const picked = new Set(clean.filter((_, k) => k % 10 === 0 || k % 10 === 5).map((f) => f.id));
    const replies = kitReplies(kit, (f) => [...plantsOn(kit, f), ...(picked.has(f.id) ? [{ category: 'extra_item', item: firstNumber(f) }] : [])]);
    const r = kitRunWith(replies, folder(), 'kit_run, a stub reporting extra_item on clean frames');
    const share = picked.size / clean.length;
    const failures = tableFailures(r, (c) => (c === 'extra_item' ? { hit: 1, false: share, agree: 1, status: 'not_read', failed: ['false'] } : {}), `extra_item reported on ${picked.size} of ${clean.length} clean frames`);
    if (!r.notRead.includes('extra_item')) failures.push(`the run's not_read ${brief(r.notRead)} doesn't list extra_item`);
    none(failures, 'extra_item reads false as its share of clean frames and is not_read for it');
    proof('table, a stub reporting extra_item on ' + picked.size + ' of ' + clean.length + ' clean frames', r.table as unknown as JsonObject);
  }, TIMEOUT);

  it(`AC4 ${AC4} a stub whose color_cast observations change with the frames' order reads agree under 0.9 and leaves color_cast not_read, named with agree`, () => {
    requireMetal('the kit run');
    const kit = listing();
    const replies = kitReplies(kit, (f, order) => {
      const plants = plantsOn(kit, f);
      const another = plants.length > 0 && plants.every((o) => o['category'] !== 'color_cast');
      return order === 1 && another ? [...plants, { category: 'color_cast', item: firstNumber(f) }] : plants;
    });
    const r = kitRunWith(replies, folder(), 'kit_run, a stub answering by order');
    const failures = tableFailures(r, (c) => (c === 'color_cast' ? { hit: 1, false: 0, status: 'not_read', failed: ['agree'] } : {}), 'color_cast observed on other plants in the second order only');
    const agree = r.table['color_cast']?.agree ?? NaN;
    if (!(agree < 0.9)) failures.push(`color_cast's agree reads ${agree}, not under 0.9`);
    if (!r.notRead.includes('color_cast')) failures.push(`the run's not_read ${brief(r.notRead)} doesn't list color_cast`);
    none(failures, 'color_cast reads agree under 0.9 and is not_read for it');
    proof('table, a stub answering by order', r.table as unknown as JsonObject);
  }, TIMEOUT);
});
