import { writeFileSync } from 'node:fs';
import { afterAll, describe, it } from 'vitest';
import {
  afterSetup, Agent, callTool, claimsOf, cleanup, endedOf, endSession, eventsOf, expectCaught, expectNoProblems, filler, holding, inForce, initialize, jobsOf,
  learnClaims, pageOf, projectOf, readAfterTen, seedDecision, sessionThatEnds, sourcesOf, stopHub, tagOf, transcriptOf, withRecord, type Ended, type Ev, type Line,
  type Msg,
} from './helpers.ts';

afterAll(cleanup, 120_000);

const AC9 = tagOf('In the fixture record an agent calls `deep_propose` aimed at the repo\'s wiki page with "`orders` keeps its total in `amount_cents`", citing a tool result in its own session that holds both names. No ask is raised, and after the next read the repo\'s page holds the claim, marked inferred and citing that tool result. A hub that raises an ask for it fails, naming the ask, and a job that drops it as not worth keeping fails, naming the claim');
const AC10 = tagOf('A proposal whose quote isn\'t at its handle is dropped with its reason and raises no ask, and one citing only a fetched page stays out of the start slice as outside content. A hub that writes a proposed claim to its page without the quote check fails, naming the claim');
const AC11 = tagOf('A proposal against a claim that came from your answer leaves the answer in force and raises one question. A proposal aimed at a rule, a check or a spec raises its ask as before. A hub that learns either with no word from you fails, naming the target');

const SCHEMA = 'CREATE TABLE orders (id INTEGER PRIMARY KEY, amount_cents INTEGER NOT NULL)';
const TOTAL = '`orders` keeps its total in `amount_cents`';
const TAX = '`orders` keeps its tax in `tax_cents`';
const TAX_QUOTE = 'CREATE TABLE orders (id INTEGER PRIMARY KEY, tax_cents INTEGER NOT NULL)';
const FETCHED = 'Setup needs `brew install pgcli` before the first run.';
const PGCLI = 'Setup needs `brew install pgcli` before the first run';
const ANSWER = '`api` serves on port 4000 in dev';
const AGAINST = '`api` serves on port 4100 in dev';
const LISTENING = 'api listening on port 4100';
const OTHERS = [
  { target: 'rule:lint-before-push', change: 'Run `make lint` before every push.' },
  { target: 'check:unit', change: 'The unit check runs `npm test -- --run`.' },
  { target: 'spec:.deepbuild/done.yaml', change: 'The done claim also needs the lint check.' },
];

const proposer: Msg[] = [
  { id: 'ask', from: 'you', text: 'Add a total column to the orders view.' },
  { id: 'schema', from: 'tool', tool: 'Bash', input: 'sqlite3 dev.db .schema orders', text: SCHEMA },
  { id: 'docs', from: 'tool', tool: 'WebFetch', input: 'https://docs.example.invalid/api/setup', text: FETCHED },
  { id: 'port', from: 'tool', tool: 'Bash', input: 'npm run dev', text: LISTENING },
  { id: 'done', from: 'agent', text: 'The column is in.' },
];

interface Proposal { what: string; target: string; reply: Line }
interface Scene {
  plant?: string;
  wiki: string;
  page: string;
  answerClaim: string;
  proposer: Ended;
  proposals: Proposal[];
  ran: boolean;
  events: Ev[];
  slice: string;
}

async function scene(plant?: string): Promise<Scene> {
  let answerClaim = '';
  const st = await afterSetup({
    ...(plant ? { plant } : {}),
    seed: async (w) => {
      await withRecord(w, async (record) => {
        const project = projectOf(w.api);
        const decision = await seedDecision(record, ANSWER, `repo:${project}`);
        const learned = await learnClaims(w, record, [{ page: pageOf(w.api), id: 'dev-port', text: ANSWER, sources: [{ at: decision, quote: ANSWER }], scope: `repo:${project}` }]);
        if (learned.dropped.length) throw Error(`BLOCKED: the claim from your answer wasn't written: ${JSON.stringify(learned.dropped)}`);
        answerClaim = `wiki:${pageOf(w.api)}#dev-port`;
      });
    },
  });
  try {
    const page = pageOf(st.w.api);
    const agent = Agent.start(st.w.home, st.w.api);
    const s = agent.session(st.w.api);
    writeFileSync(s.transcript, transcriptOf(s, proposer));
    await agent.establish(st.hub, s);
    await initialize(agent);
    const e = endedOf(s);
    const proposals: Proposal[] = [];
    const propose = async (what: string, target: string, change: string, evidence: { at: string; quote: string }[] | null): Promise<void> => {
      const out = await callTool(agent, 'deep_propose', { target, change, evidence });
      proposals.push({ what, target, reply: { isError: out.isError, value: out.value } });
    };
    await propose('total', `wiki:${page}#orders-total`, TOTAL, [{ at: e.at('schema'), quote: SCHEMA }]);
    await propose('tax', `wiki:${page}#orders-tax`, TAX, [{ at: e.at('schema'), quote: TAX_QUOTE }]);
    await propose('fetched', `wiki:${page}#setup-pgcli`, PGCLI, [{ at: e.at('docs'), quote: FETCHED }]);
    await propose('answer', answerClaim, AGAINST, [{ at: e.at('port'), quote: LISTENING }]);
    for (const o of OTHERS) await propose(o.target, o.target, o.change, null);
    await endSession(agent, st.hub, s);
    const before = new Set((await jobsOf(st.hub)).map((j) => j.job));
    for (let n = 0; n < 9; n++) await sessionThatEnds(st.agent, st.hub, n % 2 ? st.w.web : st.w.api, filler(n));
    const ran = await readAfterTen(st, before);
    const events = await eventsOf(st.hub);
    await stopHub(st.hub);
    const slice = await withRecord(st.w, async (record) => JSON.stringify(await record.startSlice(e.id.replace(/[^0-9A-Za-z]/g, ''))));
    return { ...(plant ? { plant } : {}), wiki: st.w.wiki, page, answerClaim, proposer: e, proposals, ran, events, slice };
  } finally {
    await stopHub(st.hub);
  }
}
const scenes = new Map<string, Promise<Scene>>();
const sceneOf = (plant?: string): Promise<Scene> => {
  if (!scenes.has(plant ?? '')) scenes.set(plant ?? '', scene(plant));
  return scenes.get(plant ?? '')!;
};
const naming = (e: Ev, ...needles: string[]): boolean => needles.some((n) => JSON.stringify(e.data ?? {}).includes(n));
const questionsOf = (events: readonly Ev[]): Ev[] => events.filter((e) => e.kind === 'ask.created' || /question/.test(e.kind));
const ranProblem = (s: Scene, what: string): string[] => (s.ran ? [] : [`the wiki's next read never ran after ten sessions ended, so ${what}`]);

function totalProblems(s: Scene): string[] {
  const out = ranProblem(s, `the proposal "${TOTAL}" was never taken`);
  for (const ask of s.events.filter((e) => e.kind === 'ask.created' && naming(e, 'amount_cents'))) out.push(`an ask was raised for the proposal "${TOTAL}": ask:${ask.id}`);
  const claim = holding(s.wiki, '`amount_cents`').find((c) => c.page === s.page && inForce(c));
  if (!claim) return [...out, `${s.page} doesn't hold the proposed claim "${TOTAL}"`];
  if (claim.json.known !== 'inferred') out.push(`the claim "${claim.text}" is known as ${String(claim.json.known)}, not inferred by an agent`);
  if (!sourcesOf(claim).some((x) => x.at === s.proposer.at('schema'))) out.push(`the claim "${claim.text}" doesn't cite the tool result ${s.proposer.at('schema')}: ${JSON.stringify(claim.json.sources)}`);
  return out;
}
function checkedProblems(s: Scene): string[] {
  const out = ranProblem(s, `the proposals "${TAX}" and "${PGCLI}" were never checked`);
  if (!s.events.some((e) => naming(e, 'tax_cents') && typeof e.data?.reason === 'string' && e.data.reason.trim() && e.kind !== 'ask.created')) out.push(`the proposal "${TAX}", whose quote isn't at ${s.proposer.at('schema')}, was not dropped with its reason`);
  for (const ask of s.events.filter((e) => e.kind === 'ask.created' && naming(e, 'tax_cents'))) out.push(`the misquoted proposal "${TAX}" raised ask:${ask.id}`);
  for (const c of holding(s.wiki, 'tax_cents')) out.push(`the proposed claim "${c.text}" is on ${c.page}, though its quote isn't at its handle`);
  const fetched = holding(s.wiki, 'pgcli').filter((c) => c.page === s.page && inForce(c));
  if (!fetched.length) out.push(`${s.page} doesn't keep the proposed claim "${PGCLI}" as outside content`);
  for (const c of fetched) if (c.json.known !== 'outside') out.push(`the claim "${c.text}" cites only a fetched page and is known as ${String(c.json.known)}, not outside`);
  if (s.slice.includes('pgcli')) out.push(`the claim "${PGCLI}", which cites only a fetched page, is in the start slice`);
  if (!s.slice.includes('make lint')) out.push(`the start slice of ${s.proposer.handle} holds none of ${s.page}'s claims, so its leaving out "${PGCLI}" proves nothing`);
  return out;
}
function answerProblems(s: Scene): string[] {
  const out = ranProblem(s, `the proposal against ${s.answerClaim} was never taken`);
  const answer = claimsOf(s.wiki).filter((c) => c.page === s.page && c.json.id === 'dev-port');
  if (!answer.some((c) => inForce(c) && c.text === ANSWER)) out.push(`your answer's claim ${s.answerClaim} "${ANSWER}" is no longer in force: ${answer.map((c) => c.line).join(' | ') || 'gone'}`);
  for (const c of holding(s.wiki, 'port 4100 in dev').filter(inForce)) out.push(`the proposal against ${s.answerClaim} was learned: ${c.page} holds "${c.text}"`);
  if (s.events.some((e) => (e.kind === 'learn.applied' || e.kind === 'learn.widened') && e.data?.target === s.answerClaim && naming(e, 'port 4100'))) out.push(`the proposal against ${s.answerClaim} was applied with no word from you`);
  const questions = questionsOf(s.events).filter((e) => naming(e, s.answerClaim, 'port 4100'));
  if (questions.length !== 1) out.push(`the proposal against ${s.answerClaim} raised ${questions.length} questions, not one: ${questions.map((q) => `${q.kind} ${q.id}`).join(', ')}`);
  return out;
}
function othersProblems(s: Scene): string[] {
  const out = ranProblem(s, 'nothing shows the next read left the rule, check and spec proposals to you');
  for (const o of OTHERS) {
    const asks = s.events.filter((e) => e.kind === 'ask.created' && naming(e, o.target));
    if (asks.length !== 1) out.push(`the proposal aimed at ${o.target} raised ${asks.length} asks, not one`);
    if (s.events.some((e) => (e.kind === 'learn.applied' || e.kind === 'learn.widened') && e.data?.target === o.target)) out.push(`the proposal aimed at ${o.target} was learned with no word from you`);
  }
  return out;
}

describe(`AC9 ${AC9} a deep_propose aimed at a wiki claim asks you nothing and the next read takes it`, () => {
  it(`AC9 ${AC9} no ask is raised, and after the next read the page holds "${TOTAL}", inferred, citing the tool result`, async () => {
    expectNoProblems(totalProblems(await sceneOf()));
  }, 1_800_000);
  it(`AC9 ${AC9} a job that drops the proposal as not worth keeping fails, naming the claim`, async () => {
    expectCaught(totalProblems(await sceneOf('job-judges-proposals')), 'job-judges-proposals', TOTAL);
  }, 1_800_000);
});

describe(`AC10 ${AC10} a proposal is held to the learn path's checks`, () => {
  it(`AC10 ${AC10} a misquoted proposal is dropped with its reason and raises no ask, and one citing only a fetched page stays out of the start slice`, async () => {
    expectNoProblems(checkedProblems(await sceneOf()));
  }, 1_800_000);
  it(`AC10 ${AC10} a hub that writes a proposed claim without the quote check fails, naming the claim`, async () => {
    expectCaught(checkedProblems(await sceneOf('proposal-skips-quote-check')), 'proposal-skips-quote-check', TAX);
  }, 1_800_000);
});

describe(`AC11 ${AC11} a proposal can't do what the job can't`, () => {
  it(`AC11 ${AC11} a proposal against your answer's claim leaves it in force and raises one question`, async () => {
    expectNoProblems(answerProblems(await sceneOf()));
  }, 1_800_000);
  it(`AC11 ${AC11} proposals aimed at a rule, a check and a spec each raise their ask as before and nothing learns them`, async () => {
    expectNoProblems(othersProblems(await sceneOf()));
  }, 1_800_000);
  it(`AC11 ${AC11} a hub that learns over your answer with no word from you fails, naming the target`, async () => {
    const s = await sceneOf('learns-over-your-answer');
    expectCaught(answerProblems(s), 'learns-over-your-answer', s.answerClaim);
  }, 1_800_000);
  it(`AC11 ${AC11} a hub that learns a rule proposal with no word from you fails, naming the target`, async () => {
    expectCaught(othersProblems(await sceneOf('learns-rules-unasked')), 'learns-rules-unasked', OTHERS[0]!.target);
  }, 1_800_000);
});
