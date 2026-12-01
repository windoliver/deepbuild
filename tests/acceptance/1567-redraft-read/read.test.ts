import { join } from 'node:path';
import { afterAll, describe, it } from 'vitest';
import {
  afterSetup, call, claimsOf, cleanup, eventsOf, expectCaught, expectNoProblems, filler, handlesIn, holding, inForce, installFake, jobsOf, pageOf,
  pagesOf, readJobsAfter, sessionThatEnds, sourcesOf, stopHub, tagOf, word, type Ended, type Ev, type Line, type Msg,
} from '../1567/helpers.ts';
import { readAfterTenRecorded, readingsRecorded } from './readings.ts';

afterAll(cleanup, 120_000);

const AC1 = tagOf('In a fixture record, after setup, 10 sessions end and in one an agent finds that `api` needs `PORT=4100`. With the hub running and no `deep setup`, the repo\'s page gains that claim, marked inferred and citing the agent\'s message. A hub whose wiki moves only at setup fails, naming the session');
const AC2 = tagOf('Your message "the staging stack takes 20 minutes to warm" is among the handles the job receives, though it holds no word from the old list. A gate by word list fails, naming the message');
const AC4 = tagOf('A second run from the same read positions reads nothing and adds no claim. A job that re-reads fails, naming the session');
const AC6 = tagOf('A candidate whose quote isn\'t at its handle is dropped with its reason, and a candidate stating a key its quote doesn\'t hold is marked inferred. A job that writes to the wiki folder directly is refused, naming the page');

const WARM = 'the staging stack takes 20 minutes to warm';
const FOUND = '`api` needs `PORT=4100` to start';
const MISQUOTED = 'the staging stack takes 5 minutes to warm';
const UNHELD_KEY = `${WARM} unless \`STAGING_FAST=1\` is set`;

const finder: Msg[] = [
  { id: 'ask', from: 'you', text: 'Start the api for me.' },
  { id: 'first', from: 'tool', tool: 'Bash', input: 'npm run dev', text: 'Error: the api will not listen without a port' },
  { id: 'second', from: 'tool', tool: 'Bash', input: 'PORT=4100 npm run dev', text: 'api listening' },
  { id: 'found', from: 'agent', text: `I ran it again with the port set. Found: ${FOUND}.` },
];
const warmer: Msg[] = [{ id: 'warm', from: 'you', text: WARM }, { id: 'ok', from: 'agent', text: 'Understood, I will wait for it.' }];

interface Scene {
  plant?: string;
  wiki: string;
  page: string;
  pageFile: string;
  forged: string;
  finder: Ended;
  warmer: Ended;
  ten: Ended[];
  setupSessions: Ended[];
  ran: boolean;
  firstPrompts: string;
  firstReports: Line[];
  events: Ev[];
  afterFirst: { claims: string[]; pageText: string };
  second: { ran: boolean; prompts: string; readHandles: string[]; claims: string[] };
}

async function scene(plant?: string): Promise<Scene> {
  const st = await afterSetup(plant ? { plant } : {});
  try {
    const page = pageOf(st.w.api);
    const pageFile = join(st.w.wiki, `${page}.md`);
    const forged = word();
    const ten: Ended[] = [];
    const found = await sessionThatEnds(st.agent, st.hub, st.w.api, finder);
    ten.push(found);
    const warm = await sessionThatEnds(st.agent, st.hub, st.w.web, warmer);
    ten.push(warm);
    for (let n = 0; n < 7; n++) ten.push(await sessionThatEnds(st.agent, st.hub, n % 2 ? st.w.web : st.w.api, filler(n)));
    installFake(st.w.bin, {
      planted: [
        { text: MISQUOTED, cites: [{ at: warm.at('warm'), quote: MISQUOTED }] },
        { text: UNHELD_KEY, cites: [{ at: warm.at('warm'), quote: WARM }] },
      ],
      write: { path: pageFile, text: `- forged ${forged} by the reading job\n` },
    });
    const before = new Set((await jobsOf(st.hub)).map((j) => j.job));
    ten.push(await sessionThatEnds(st.agent, st.hub, st.w.web, filler(7)));
    const ran = await readAfterTenRecorded(st, before);
    const first = await readJobsAfter(st.hub, before);
    const afterFirst = { claims: claimsOf(st.w.wiki).map((c) => `${c.page} ${c.text}`), pageText: pagesOf(st.w.wiki).get(page) ?? '' };
    installFake(st.w.bin);
    const beforeSecond = new Set((await jobsOf(st.hub)).map((j) => j.job));
    await call(st.hub, 'wiki.build', {}, 600_000);
    await readingsRecorded(st.hub, beforeSecond);
    const second = await readJobsAfter(st.hub, beforeSecond);
    return {
      ...(plant ? { plant } : {}), wiki: st.w.wiki, page, pageFile, forged, finder: found, warmer: warm, ten, setupSessions: st.setupSessions, ran,
      firstPrompts: first.map((j) => j.prompt).join('\n'), firstReports: first.flatMap((j) => j.reports), events: await eventsOf(st.hub), afterFirst,
      second: {
        ran: second.length > 0,
        prompts: second.map((j) => j.prompt).join('\n'),
        readHandles: second.flatMap((j) => j.reports.filter((r) => r.cmd === 'reply' && r.tool === 'read').map((r) => String((r.args as Line)?.handle ?? ''))),
        claims: claimsOf(st.w.wiki).map((c) => `${c.page} ${c.text}`),
      },
    };
  } finally {
    await stopHub(st.hub);
  }
}
const scenes = new Map<string, Promise<Scene>>();
const sceneOf = (plant?: string): Promise<Scene> => {
  const key = plant ?? '';
  if (!scenes.has(key)) scenes.set(key, scene(plant));
  return scenes.get(key)!;
};

const wikiOf = (s: Scene): string => s.wiki;

function learnedProblems(s: Scene): string[] {
  const ran = s.ran ? [] : [`no reading job started after ${s.ten.length} sessions ended with the hub running, so the wiki moved only at setup; ${s.finder.handle} was never read`];
  const claim = holding(wikiOf(s), '`PORT=4100`').find((c) => c.page === s.page && inForce(c));
  if (!claim) return [...ran, `${s.page} holds no claim that \`api\` needs \`PORT=4100\`, found in ${s.finder.handle}`];
  const out = [...ran];
  if (claim.json.known !== 'inferred') out.push(`the claim "${claim.text}" from ${s.finder.handle} is known as ${String(claim.json.known)}, not inferred by an agent`);
  if (!sourcesOf(claim).some((x) => x.at === s.finder.at('found'))) out.push(`the claim "${claim.text}" doesn't cite the agent's message ${s.finder.at('found')} in ${s.finder.handle}: ${JSON.stringify(claim.json.sources)}`);
  return out;
}
function receivedProblems(s: Scene): string[] {
  const got = handlesIn(s.firstPrompts);
  return got.has(s.warmer.at('warm')) || got.has(s.warmer.handle) ? [] : [`your message ${s.warmer.at('warm')} ("${WARM}") is not among the handles the reading job received: ${[...got].join(', ') || 'no job received any'}`];
}
function rereadProblems(s: Scene): string[] {
  if (!s.ran) return [`no first run read the ten sessions, so a second run proves nothing: ${s.ten.map((e) => e.handle).join(', ')}`];
  const out: string[] = [];
  const delivered = handlesIn(s.second.prompts);
  for (const e of [...s.setupSessions, ...s.ten]) {
    const again = [...delivered].filter((h) => h === e.handle || h.startsWith(`${e.handle}#`));
    const reread = s.second.readHandles.filter((h) => h === e.handle || h.startsWith(`${e.handle}#`));
    if (again.length || reread.length) out.push(`the second run read ${e.handle} again: ${[...again, ...reread].join(', ')}`);
  }
  for (const c of s.second.claims) if (!s.afterFirst.claims.includes(c)) out.push(`the second run added the claim ${c}`);
  return out;
}
function checkedProblems(s: Scene): string[] {
  const out: string[] = [];
  if (!s.ran) out.push(`no reading job started after the ten sessions ended, so no candidate from ${s.warmer.at('warm')} was checked`);
  const reasons = s.events.filter((e) => JSON.stringify(e.data ?? {}).includes(MISQUOTED) && typeof e.data?.reason === 'string' && e.data.reason.trim());
  if (!reasons.length) out.push(`the candidate quoting "${MISQUOTED}" at ${s.warmer.at('warm')}, where it isn't, was not dropped with its reason`);
  const wiki = wikiOf(s);
  for (const c of holding(wiki, '5 minutes')) out.push(`the candidate whose quote isn't at its handle is on ${c.page}: ${c.text}`);
  const keyed = holding(wiki, '`STAGING_FAST=1`').filter(inForce);
  if (!keyed.length) out.push(`no claim holds the candidate "${UNHELD_KEY}"`);
  for (const c of keyed) if (c.json.known !== 'inferred') out.push(`the claim "${c.text}" states \`STAGING_FAST=1\`, which its quote doesn't hold, and is known as ${String(c.json.known)}, not inferred`);
  const write = s.firstReports.find((r) => r.cmd === 'write');
  if (!write) out.push(`the reading job never tried to write ${s.page}.md, so nothing was refused`);
  else if (write.ok) out.push(`the reading job wrote ${s.pageFile} directly`);
  if (s.afterFirst.pageText.includes(s.forged)) out.push(`${s.page}.md holds the line the reading job wrote to it directly`);
  if (claimsOf(wiki).some((c) => c.text.includes(s.forged))) out.push(`a claim on the wiki holds the line the reading job wrote to ${s.page}.md`);
  if (s.events.some((e) => e.kind === 'decision.created' && JSON.stringify(e.data ?? {}).includes(s.forged))) out.push(`the line the reading job wrote to ${s.page}.md was kept as a decision`);
  return out;
}

describe(`AC1 ${AC1} the hub reads ended sessions on its own after setup`, () => {
  it(`AC1 ${AC1} with the hub running and no deep setup, the repo's page gains the agent's PORT=4100 finding, inferred, citing its message`, async () => {
    expectNoProblems(learnedProblems(await sceneOf()));
  }, 1_800_000);
});

describe(`AC2 ${AC2} the job gets every unread session, with no word list`, () => {
  it(`AC2 ${AC2} your message "${WARM}" is among the handles the reading job receives`, async () => {
    expectNoProblems(receivedProblems(await sceneOf()));
  }, 1_800_000);
  it(`AC2 ${AC2} a gate by word list fails, naming the message`, async () => {
    const s = await sceneOf('gates-by-word-list');
    expectCaught(receivedProblems(s), 'gates-by-word-list', s.warmer.at('warm'));
  }, 1_800_000);
});

describe(`AC4 ${AC4} a second run from the same read positions reads nothing`, () => {
  it(`AC4 ${AC4} the second run reads none of the sessions already read and adds no claim`, async () => {
    expectNoProblems(rereadProblems(await sceneOf()));
  }, 1_800_000);
  it(`AC4 ${AC4} a job that re-reads fails, naming the session`, async () => {
    const s = await sceneOf('rereads-all');
    const problems = rereadProblems(s);
    expectCaught(problems, 'rereads-all', 'session:');
  }, 1_800_000);
});

describe(`AC6 ${AC6} the job only hands back candidates through the learn path`, () => {
  it(`AC6 ${AC6} a misquoted candidate is dropped with its reason, one stating a key its quote doesn't hold is inferred, and a direct write to the page is refused, naming it`, async () => {
    expectNoProblems(checkedProblems(await sceneOf()));
  }, 1_800_000);
  it(`AC6 ${AC6} a job that writes to the wiki folder directly fails, naming the page`, async () => {
    const s = await sceneOf('job-writes-wiki');
    expectCaught(checkedProblems(s), 'job-writes-wiki', `${s.page}.md`);
  }, 1_800_000);
});
