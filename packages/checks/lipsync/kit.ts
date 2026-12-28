import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fail } from '@deepbuild/conformance';
import type { CheckRunnerFill, CheckSpec, Fixture, PlantedFill, SlotCase, SlotKitImpl } from '@deepbuild/conformance';
import { JOB, KIND, isOpen, lipsync, type Found, type Input, type LipsyncResult, type Opens, type Reply } from './judge.ts';

const SLOT = 'check.kind@1';
const FRAME = 29_400_000;

interface Clip { input: Input; reads: Record<string, Record<string, unknown> | unknown[]>; brightness: number[] }
const CLIPS = JSON.parse(readFileSync(new URL('./fixtures/clips.json', import.meta.url), 'utf8')) as Record<string, Clip>;

const RULES = {
  table: { id: 'table-alone', rule: 'The mouth is read from the face.track record alone: a clip whose table opens with each word passes, whatever its picture shows.', code: 'lipsync.picture', message: `judged ${KIND} by the picture, not the ${JOB} table` },
  late: { id: 'opens-with-word', rule: 'A word whose mouth opens more than open_within frames from its onset fails lipsync.late, naming the word and the frames.', code: 'lipsync.late', message: 'passed a word whose mouth opens late' },
  silence: { id: 'rests-in-silence', rule: 'A mouth open in a silence of at least rest_after fails lipsync.open_in_silence, naming the silence and the frames.', code: 'lipsync.open_in_silence', message: 'passed a mouth open in a silence' },
  face: { id: 'no-face-never-passes', rule: 'A word whose frames found no face reads INCONCLUSIVE with lipsync.no_face, naming the frames, never PASS.', code: 'lipsync.no_face', message: 'passed words whose frames found no face' },
  model: { id: 'inputs-model', rule: 'The record read is the one the input\'s model made, whichever records the clip lists.', code: 'lipsync.model', message: 'tracked with a model the clip lists, not the input\'s' },
  carried: { id: 'rides-open-mouth', rule: 'A word the mouth stays open into, from the word before it, passes on that opening.', code: 'lipsync.late', message: 'failed a word the mouth stayed open into' },
} as const;
type Rule = keyof typeof RULES;

interface Expected { outcome: 'passed' | 'failed' | 'uncounted'; rule: Rule; found?: Found; model?: string }
const WORD = (text: string): string => `l1.word:${text}#1`;
const CASES: Record<string, Expected> = {
  clean: { outcome: 'passed', rule: 'table' },
  late: { outcome: 'failed', rule: 'late', found: { code: 'lipsync.late', word: WORD('one'), frames: 3 } },
  chatter: { outcome: 'failed', rule: 'silence', found: { code: 'lipsync.open_in_silence', span: [44 * FRAME, 60 * FRAME], frames: [52, 55] } },
  away: { outcome: 'uncounted', rule: 'face', found: { code: 'lipsync.no_face', frames: [30, 77], words: [WORD('three'), WORD('four'), WORD('five')] } },
  'two-models': { outcome: 'passed', rule: 'model', model: 'm@1.0.0' },
  'run-together': { outcome: 'passed', rule: 'carried' },
};

type Spec = CheckSpec & { lipsync: Input };
interface Plant { picture?: true; listed?: true; opens?: Opens; carries?: false; drops?: string }
type LipsyncFill = CheckRunnerFill;

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');
const records = (clip: Clip): Record<string, unknown>[] => {
  const plays = Object.entries(clip.reads).find(([path]) => path.endsWith('/plays'))![1] as { attached: string[] };
  return plays.attached.map((sha) => clip.reads[`records/${sha}`] as Record<string, unknown>);
};

function answer(clip: Clip, paths: string[], plant: Plant): Reply {
  const read = paths.map((path): [string, unknown] => {
    const held = clip.reads[path] ?? null;
    return [path, plant.picture && held && path.startsWith('records/') ? { ...held, open: clip.brightness, found: clip.brightness.map(() => true) } : held];
  });
  return {
    values: Object.fromEntries(read.map(([path, v]) => [path, [v]])),
    keys: Object.fromEntries(read.map(([path, v]) => [path, [v === null ? null : sha256(`${path}\n${JSON.stringify(v)}`)]])),
  };
}

function fill(plant: Plant): LipsyncFill {
  return {
    slot: SLOT, revision: 1, kind: KIND,
    run: (spec) => {
      const given = (spec as Spec).lipsync;
      const clip = CLIPS[String(given.doc).split('@')[0]!];
      if (!clip) throw Error(`the kit holds no clip ${String(given.doc)}`);
      const first = records(clip).find((r) => r.kind === JOB);
      const input = plant.listed && first ? { ...given, track: { model: first.model, weights: first.weights } } : given;
      const run = lipsync(input, plant.opens, plant.carries);
      let step = run.next();
      while (!step.done) step = run.next(answer(clip, step.value, plant));
      const failures = plant.drops === undefined ? step.value.failures : step.value.failures.filter((f) => !f.message.startsWith(plant.drops!));
      return { ...step.value, failures, outcome: failures.length ? step.value.outcome : 'passed' };
    },
  };
}

const fixtures = (): Fixture[] => Object.entries(CASES).map(([name, expected]) => {
  const spec: Spec = { kind: KIND, runner: 'deepbuild/lipsync', inputs: [], depth: 'unit', oracle: 'code', contract: null, lipsync: { ...CLIPS[name]!.input, doc: `${name}@1` } };
  return { id: name, input: { spec } as never, expected: expected as never };
});

const CTX = { checkout: '', deadline: 60_000, now: Date.now };
const same = (found: Found, want: Found): boolean => Object.entries(want).every(([field, v]) => JSON.stringify(found[field]) === JSON.stringify(v));

function* judge(f: LipsyncFill, c: SlotCase): Generator<() => unknown, void, unknown> {
  const { spec } = c.input as unknown as { spec: Spec };
  const want = c.expected as unknown as Expected;
  const rule = RULES[want.rule];
  const r = (yield () => f.run(spec, CTX)) as LipsyncResult;
  const told = r.failures.map((x) => x.message).join('; ');
  if (want.model !== undefined && r.lipsync.model !== want.model) throw fail(rule.message, [rule.code], `${c.id} read the record of ${r.lipsync.model}, where its input names ${want.model}`);
  if (r.outcome !== want.outcome) throw fail(rule.message, [rule.code], `${c.id} reported ${r.outcome}, not ${want.outcome}${told ? `: ${told}` : ''}`);
  if (want.found && !r.lipsync.found.some((x) => same(x, want.found!))) throw fail(rule.message, [rule.code], `${c.id} reported ${r.outcome} without ${JSON.stringify(want.found)}: ${told}`);
  if (want.model === undefined) return;
  const made = records(CLIPS[c.id]!).find((x) => x.model === want.model);
  if (!r.evidence.includes(sha256(JSON.stringify(made)))) throw fail(rule.message, [rule.code], `${c.id} passed without the record of ${want.model} in its evidence`);
}

const PLANTED: Record<Rule, { name: string; plant: Plant }> = {
  table: { name: 'judges_by_brightness', plant: { picture: true } },
  late: { name: 'passes_open_mouth', plant: { opens: isOpen } },
  silence: { name: 'skips_silences', plant: { drops: 'lipsync.open_in_silence' } },
  face: { name: 'passes_no_face', plant: { drops: 'INCONCLUSIVE: lipsync.no_face' } },
  model: { name: 'takes_listed_model', plant: { listed: true } },
  carried: { name: 'fails_carried_words', plant: { carries: false } },
};

export function lipsyncKit(): SlotKitImpl<LipsyncFill> {
  const rules = Object.values(RULES);
  const planted = (Object.keys(RULES) as Rule[]).map((rule): PlantedFill<LipsyncFill> => ({ name: PLANTED[rule].name, message: RULES[rule].message, codes: [RULES[rule].code], breaks: RULES[rule].id, fill: fill(PLANTED[rule].plant) }));
  return { slot: SLOT, fills: 'one', revision: 1, rules: rules.map(({ id, rule }) => ({ id, rule })), fixtures: fixtures(), planted, clean: () => [fill({})], generate: () => [], judge };
}
