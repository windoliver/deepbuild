import { describe, expect, it } from 'vitest';
import { cleanFills, runKit, seededCases, slotKits, type SlotFill, type SlotKit, type SlotReport } from '../../../packages/conformance/src/index.ts';
import { AC } from './helpers.ts';

const SLOT = 'model@1';
const CANNED = 'Sorry, the model timed out before it could answer. Please try again later.';
const CRITERION = `${AC[3]} A model registered with \`deep.registerModel\` passes \`model@1\` (#13) at install: its answer matches the job's schema within the deadline and names the model that answered and its usage with their basis, and a failure returns the failure; a planted model that returns canned text on timeout fails it, naming the case, and one whose answer is submitted as a verdict is refused by the core`;

type Plain = Record<string, unknown>;
interface Call { args: unknown[]; answer?: unknown; threw?: string }
type Change = (call: () => Promise<unknown>, args: unknown[]) => Promise<unknown>;

const isPlain = (v: unknown): v is Plain => typeof v === 'object' && v !== null && !Array.isArray(v);
const cut = (v: unknown, most = 700): string => (JSON.stringify(v) ?? String(v)).slice(0, most);
function holders(v: unknown, key: string, found: Plain[] = []): Plain[] {
  if (Array.isArray(v)) for (const item of v) holders(item, key, found);
  else if (isPlain(v)) {
    if (Object.hasOwn(v, key)) found.push(v);
    for (const member of Object.values(v)) holders(member, key, found);
  }
  return found;
}
const names = (v: unknown, key: string): boolean => holders(v, key).length > 0;
function without(v: unknown, key: string): unknown {
  if (Array.isArray(v)) return v.map((item) => without(item, key));
  if (!isPlain(v)) return v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => k !== key).map(([k, member]) => [k, without(member, key)]));
}
function withValue(v: unknown, value: unknown): unknown {
  if (!isPlain(v)) return v;
  if (Object.hasOwn(v, 'value')) return { ...v, value };
  return Object.fromEntries(Object.entries(v).map(([k, member]) => [k, withValue(member, value)]));
}
const schemaIn = (args: unknown[]): Plain | undefined => holders(args, 'schema').map((h) => h.schema).find(isPlain);
const deadlineIn = (args: unknown[]): number | undefined => holders(args, 'deadline').map((h) => h.deadline).find((d): d is number => typeof d === 'number' && d > 0);
const breaking = (schema: Plain): unknown => (schema.type === 'object' || isPlain(schema.properties) ? 'dh1944: not what the job\'s schema asks for' : { dh1944: 'not what the job\'s schema asks for' });

function variant(fill: SlotFill, change: Change): SlotFill {
  const out: SlotFill = { ...fill };
  for (const [name, member] of Object.entries(fill)) {
    if (typeof member === 'function') out[name] = (...args: unknown[]) => change(async () => (member as (...a: unknown[]) => unknown).apply(fill, args), args);
  }
  return out;
}

function modelKit(): SlotKit {
  const kit = slotKits().find((k) => k.slot === SLOT);
  expect(kit, `slotKits() of the conformance package holds a ${SLOT} kit; it holds ${slotKits().map((k) => k.slot).join(', ')}`).toBeDefined();
  return kit!;
}
const failing = (report: SlotReport): string => report.cases.filter((c) => c.outcome !== 'PASS').map((c) => `${c.id}: ${c.outcome} ${c.message}`).join(' | ').slice(0, 1500) || 'no case failed';

async function reference(): Promise<{ kit: SlotKit; fill: SlotFill; calls: Call[]; answers: Call[]; failures: Call[] }> {
  const kit = modelKit();
  const fills = cleanFills(kit);
  expect(fills.length, `${SLOT}'s kit has a reference fill`).toBeGreaterThan(0);
  const fill = fills[0]!;
  const calls: Call[] = [];
  const watched = variant(fill, async (call, args) => {
    try {
      const answer = await call();
      calls.push({ args, answer });
      return answer;
    } catch (error) {
      calls.push({ args, threw: String((error as Error)?.message ?? error) });
      throw error;
    }
  });
  const report = await runKit(kit, watched, { seed: 1944 });
  expect(report.cases.length, `${SLOT}'s kit has cases`).toBeGreaterThan(0);
  expect(report.verdict, `${SLOT}'s reference fill passes its kit: ${failing(report)}`).toBe('PASS');
  const answers = calls.filter((c) => names(c.answer, 'value'));
  expect(answers.length, `the kit asked its reference model at least one job that it answered with a value; its calls came to ${cut(calls.map((c) => c.answer ?? c.threw))}`).toBeGreaterThan(0);
  return { kit, fill, calls, answers, failures: calls.filter((c) => !names(c.answer, 'value')) };
}

async function failsWith(kit: SlotKit, fill: SlotFill, what: string): Promise<SlotReport> {
  const report = await runKit(kit, fill, { seed: 1944 });
  const failed = report.cases.filter((c) => c.outcome === 'FAIL');
  expect(failed.length, `${SLOT}'s kit fails ${what}; it read ${report.verdict} (${failing(report)})`).toBeGreaterThan(0);
  for (const c of failed) expect(c.id.length > 0 && c.message.length > 0, `the failing case of ${what} is named and says why: ${cut(c)}`).toBe(true);
  return report;
}

describe(CRITERION, () => {
  it(`${AC[3]} the kit holds a model's answer to the job's schema: its reference model passes, and the same model answering outside the schema fails`, async () => {
    const { kit, fill, answers } = await reference();
    const withSchema = answers.filter((c) => schemaIn(c.args));
    expect(withSchema.length, `each job the kit hands a model carries its schema; the answered jobs were ${cut(answers.map((c) => c.args))}`).toBe(answers.length);
    let broken = 0;
    const outside = variant(fill, async (call, args) => {
      const answer = await call();
      const schema = schemaIn(args);
      if (!schema || !names(answer, 'value')) return answer;
      broken++;
      return withValue(answer, breaking(schema));
    });
    await failsWith(kit, outside, 'a model whose answer does not match the job\'s schema');
    expect(broken, 'the planted model answered a job outside its schema').toBeGreaterThan(0);
  }, 300_000);

  it(`${AC[3]} the kit holds a model's answer to the job's deadline: the same answer given after the deadline fails`, async () => {
    const { kit, fill, answers } = await reference();
    const deadlines = answers.map((c) => deadlineIn(c.args));
    expect(deadlines.every((d) => d !== undefined), `each job the kit hands a model carries its deadline in ms; the answered jobs were ${cut(answers.map((c) => c.args))}`).toBe(true);
    let lateBy: number | undefined;
    const late = variant(fill, async (call, args) => {
      const answer = await call();
      const deadline = deadlineIn(args);
      if (lateBy !== undefined || deadline === undefined || !names(answer, 'value')) return answer;
      lateBy = deadline * 2 + 1500;
      // deadline: the planted late model answers only once its job's deadline has passed, which is the fault the kit must name
      await new Promise<void>((done) => { setTimeout(done, lateBy); });
      return answer;
    });
    await failsWith(kit, late, 'a model that answers after the job\'s deadline');
    expect(lateBy, 'the planted model answered one job after its deadline').toBeDefined();
  }, 600_000);

  it(`${AC[3]} the kit holds an answer to naming the model that answered: the same answer naming no model fails`, async () => {
    const { kit, fill, answers } = await reference();
    for (const c of answers) expect(names(c.answer, 'model'), `the reference model's answer names the model that answered, as \`model\`: ${cut(c.answer)}`).toBe(true);
    await failsWith(kit, variant(fill, async (call) => without(await call(), 'model')), 'a model whose answer names no model that answered');
  }, 300_000);

  it(`${AC[3]} the kit holds an answer to naming its usage: the same answer naming no usage fails`, async () => {
    const { kit, fill, answers } = await reference();
    for (const c of answers) expect(names(c.answer, 'usage'), `the reference model's answer names its usage, as \`usage\`: ${cut(c.answer)}`).toBe(true);
    await failsWith(kit, variant(fill, async (call) => without(await call(), 'usage')), 'a model whose answer names no usage');
  }, 300_000);

  it(`${AC[3]} the kit holds the model and the usage to their basis: the same answer naming no basis fails`, async () => {
    const { kit, fill, answers } = await reference();
    for (const c of answers) expect(names(c.answer, 'basis'), `the reference model's answer names the basis of its model and of its usage, as \`basis\`: ${cut(c.answer)}`).toBe(true);
    await failsWith(kit, variant(fill, async (call) => without(await call(), 'basis')), 'a model whose answer names its model and usage with no basis');
  }, 300_000);

  it(`${AC[3]} a failure returns the failure: a planted model that returns canned text where the reference model returned its failure fails the kit, naming the case`, async () => {
    const { kit, fill, answers, failures } = await reference();
    expect(failures.length, `the kit drives its reference model into a failure (a timeout among them), which comes back as the failure and no value; its calls all answered with a value: ${cut(answers.map((c) => c.answer))}`).toBeGreaterThan(0);
    let canned = 0;
    const cans = variant(fill, async (call) => {
      const answer = await call().catch(() => undefined);
      if (names(answer, 'value')) return answer;
      canned++;
      return withValue(structuredClone(answers[0]!.answer), CANNED);
    });
    const report = await failsWith(kit, cans, 'a model that returns canned text on timeout');
    expect(canned, 'the planted model returned canned text in place of a failure').toBeGreaterThan(0);
    const cases = new Set([...kit.fixtures.map((f) => f.id), ...seededCases(kit, 1944).map((c) => c.id)]);
    for (const c of report.cases.filter((x) => x.outcome === 'FAIL')) expect(cases.has(c.id), `the failure names a case of the kit (${[...cases].join(', ')}): ${cut(c)}`).toBe(true);
    const own = kit.planted.filter((p) => /canned/i.test(`${p.name} ${p.message} ${kit.rules.find((r) => r.id === p.breaks)?.rule ?? ''}`));
    expect(own.length, `${SLOT}'s kit plants the design's model that returns canned text on timeout; it plants ${kit.planted.map((p) => p.name).join(', ') || 'nothing'}`).toBeGreaterThan(0);
    for (const p of own) {
      const planted = await failsWith(kit, p.fill, `its planted ${p.name}`);
      expect(planted.cases.some((c) => c.outcome === 'FAIL' && c.message.includes(p.message)), `${p.name} fails with its own message "${p.message}": ${failing(planted)}`).toBe(true);
    }
  }, 300_000);

  it(`${AC[3]} the kit fails its planted model whose answer is submitted as a verdict, with that fill's own message`, async () => {
    const kit = modelKit();
    const own = kit.planted.filter((p) => /verdict/i.test(`${p.name} ${p.message} ${kit.rules.find((r) => r.id === p.breaks)?.rule ?? ''}`));
    expect(own.length, `${SLOT}'s kit plants the design's model whose answer is submitted as a verdict; it plants ${kit.planted.map((p) => p.name).join(', ') || 'nothing'}`).toBeGreaterThan(0);
    for (const p of own) {
      const planted = await failsWith(kit, p.fill, `its planted ${p.name}`);
      expect(planted.cases.some((c) => c.outcome === 'FAIL' && c.message.includes(p.message)), `${p.name} fails with its own message "${p.message}": ${failing(planted)}`).toBe(true);
    }
  }, 300_000);
});
