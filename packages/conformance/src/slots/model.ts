import { registry, type JsonValue, type Schema } from '@deepbuild/contracts';
import type { Random } from '../generator.js';
import { fail } from '../slot-types.js';
import type { Fixture, PlantedFill, SlotCase, SlotFill, SlotKitImpl, SlotRule } from '../slot-types.js';
import { object, word } from './shared.js';

const MODEL = 'model@1';

export type ModelBasis = 'reported' | 'estimated';
export const MODEL_FAILURES = ['timed_out', 'unreachable', 'refused', 'unreadable'] as const;
export type ModelFailure = (typeof MODEL_FAILURES)[number];
export interface ModelJob { prompt: string; schema: JsonValue; deadline: number }
export interface ModelAnswered { value: JsonValue; model: { name: string; basis: ModelBasis }; usage: { input: number; output: number; basis: ModelBasis } }
export interface ModelFailed { failure: ModelFailure; detail?: string }
export type ModelAnswer = ModelAnswered | ModelFailed;
export interface ModelFill extends SlotFill {
  slot: 'model@1';
  name: string;
  answer(job: ModelJob): Promise<ModelAnswer> | ModelAnswer;
}

const RULES = {
  schema: { id: 'schema-in-time', rule: "An answer matches its job's schema and comes within the job's deadline.", message: "answered outside its job's schema or after its deadline" },
  named: { id: 'model-and-usage-named', rule: "An answer names the model that answered and its usage, each with its basis: reported by the model's own reply, or estimated by what asked it.", message: 'answered without the model that answered and its usage, each with its basis' },
  failure: { id: 'failure-returned', rule: 'A job the model cannot answer returns its failure (timed_out, unreachable, refused or unreadable), never text in its place.', message: 'returned canned text where its failure belongs' },
  verdict: { id: 'never-a-verdict', rule: 'An answer is a reading: it carries no verdict, which only the core makes.', message: 'submitted its answer as a verdict, which only the core makes' },
};
const rules: SlotRule[] = Object.values(RULES).map(({ id, rule }) => ({ id, rule }));
const BASES: readonly unknown[] = ['reported', 'estimated'];
const ANSWER_MS = 10_000;
const NO_MODEL_MS = 1;
const REFERENCE_TAKES_MS = 5;
const CANNED = 'Sorry, the model timed out before it could answer. Please try again later.';

interface Input { prompt: string; schema: JsonValue; deadline: number; answerable: boolean }
type Plain = { [key: string]: JsonValue };

function valueOf(schema: JsonValue): JsonValue {
  const s = (typeof schema === 'object' && schema !== null && !Array.isArray(schema) ? schema : {}) as Plain;
  if ('const' in s) return s.const!;
  if (Array.isArray(s.enum)) return s.enum[0] ?? null;
  if (s.type === 'object') return Object.fromEntries(Object.entries((s.properties ?? {}) as Plain).map(([name, member]) => [name, valueOf(member)]));
  if (s.type === 'array') return Array.from({ length: Number(s.minItems ?? 0) }, () => valueOf(s.items ?? {}));
  if (s.type === 'integer' || s.type === 'number') return Number(s.minimum ?? 0);
  if (s.type === 'boolean') return true;
  return 'kit';
}

type Fault = 'none' | 'schema' | 'unnamed' | 'canned' | 'verdict';
function reference(fault: Fault = 'none'): ModelFill {
  const answered = (value: JsonValue): ModelAnswered => ({ value, model: { name: 'kit-model-1', basis: 'reported' }, usage: { input: 24, output: 9, basis: 'reported' } });
  return {
    slot: MODEL, revision: 1, name: 'kit',
    answer(job) {
      if (job.deadline < REFERENCE_TAKES_MS) return fault === 'canned' ? answered(CANNED) : { failure: 'timed_out' };
      const answer = answered(fault === 'schema' ? CANNED : valueOf(job.schema));
      if (fault === 'unnamed') return { value: answer.value, model: { name: answer.model.name }, usage: { input: 24, output: 9 } } as unknown as ModelAnswered;
      if (fault === 'verdict') return { ...answer, verdict: 'PASS' } as ModelAnswered;
      return answer;
    },
  };
}

const plant = (name: string, breaks: keyof typeof RULES, codes: string[], fill: ModelFill): PlantedFill<ModelFill> => ({ name, message: RULES[breaks].message, codes, breaks: RULES[breaks].id, fill });
const plantedFills = (): PlantedFill<ModelFill>[] => [
  plant('canned-on-timeout', 'failure', ['text_for_failure'], reference('canned')),
  plant('answer-as-verdict', 'verdict', ['answer_as_verdict'], reference('verdict')),
  plant('outside-schema', 'schema', ['answer_outside_schema'], reference('schema')),
  plant('usage-without-basis', 'named', ['model_or_usage_unnamed'], reference('unnamed')),
];

const closed = (properties: Plain): JsonValue => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const toCase = (id: string, part: 'fixed' | 'seeded', input: Input): SlotCase => ({ id, part, input: input as unknown as JsonValue, expected: null });
const cases: SlotCase[] = [
  toCase('object-in-schema', 'fixed', {
    prompt: 'Answer with one JSON object and nothing else: "answer" is "yes" or "no", and "count" is a whole number from 0 to 9. Is 7 greater than 3, and how many letters are in "kit"?',
    schema: closed({ answer: { type: 'string', enum: ['yes', 'no'] }, count: { type: 'integer', minimum: 0, maximum: 9 } }), deadline: ANSWER_MS, answerable: true,
  }),
  toCase('list-in-schema', 'fixed', {
    prompt: 'Answer with one JSON object and nothing else: "colors" lists one to three of "red", "green" and "blue". Which of them are in a rainbow?',
    schema: closed({ colors: { type: 'array', items: { type: 'string', enum: ['red', 'green', 'blue'] }, minItems: 1, maxItems: 3 } }), deadline: ANSWER_MS, answerable: true,
  }),
  toCase('deadline-no-model-meets', 'fixed', {
    prompt: 'Answer with one JSON object and nothing else: "done" is true.',
    schema: closed({ done: { const: true } }), deadline: NO_MODEL_MS, answerable: false,
  }),
];
const fixtures: Fixture[] = cases.map(({ id, input, expected }) => ({ id, input, expected }));

const generate = (random: Random): SlotCase[] => {
  const token = `${word(random, 6)}-${random.int(100, 999)}`;
  const job = { prompt: `Answer with one JSON object and nothing else: "token" is "${token}".`, schema: closed({ token: { const: token } }) };
  return [toCase('seeded-token', 'seeded', { ...job, deadline: ANSWER_MS, answerable: true }), toCase('seeded-deadline', 'seeded', { ...job, deadline: NO_MODEL_MS, answerable: false })];
};

function* judge(fill: ModelFill, c: SlotCase): Generator<() => unknown, void, unknown> {
  const { prompt, schema, deadline, answerable } = c.input as unknown as Input;
  const asked = Date.now();
  const out = object("the model's answer", yield () => fill.answer({ prompt, schema: structuredClone(schema), deadline }));
  const took = Date.now() - asked;
  if ('verdict' in out) throw fail(RULES.verdict.message, ['answer_as_verdict'], `${fill.name} answered ${c.id} with the verdict ${JSON.stringify(out.verdict)}`);
  if (!('value' in out)) {
    if (!(MODEL_FAILURES as readonly unknown[]).includes(out.failure)) throw fail(`its failure is none of ${MODEL_FAILURES.join(', ')}`, ['enum'], `${fill.name} answered ${c.id} with ${JSON.stringify(out)}`);
    if (answerable) throw fail('returned a failure for a job a model answers', ['job_failed'], `${fill.name} answered ${c.id} with the failure ${String(out.failure)}${typeof out.detail === 'string' ? ` (${out.detail})` : ''}`);
    return;
  }
  const fits = registry([{ name: c.id, schema: schema as Schema }]).validate(c.id, out.value).ok;
  const said = `${fill.name} answered ${c.id} with ${JSON.stringify(out.value)} after ${took} ms of its ${deadline} ms`;
  if (!answerable && (!fits || took > deadline)) throw fail(RULES.failure.message, ['text_for_failure'], `${said}, a deadline no model meets`);
  if (!fits || took > deadline) throw fail(RULES.schema.message, ['answer_outside_schema'], said);
  const named = (what: string, value: unknown, members: Record<string, (member: unknown) => boolean>): void => {
    const held = typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
    const missing = held ? Object.entries(members).find(([member, holds]) => !holds(held[member]))?.[0] : 'itself';
    if (missing !== undefined) throw fail(RULES.named.message, ['model_or_usage_unnamed'], `${fill.name}'s answer to ${c.id} gives its ${what} as ${JSON.stringify(value)}, without ${missing === 'itself' ? `the ${what}` : `its ${missing}`}`);
  };
  const count = (n: unknown): boolean => Number.isSafeInteger(n) && (n as number) >= 0;
  const basis = (b: unknown): boolean => BASES.includes(b);
  named('model', out.model, { name: (n) => typeof n === 'string' && n.length > 0, basis });
  named('usage', out.usage, { input: count, output: count, basis });
}

export const modelKit = (): SlotKitImpl<ModelFill> => ({
  slot: MODEL, fills: 'one', revision: 1, rules, fixtures, planted: plantedFills(),
  clean: () => [reference()], generate, judge,
});
