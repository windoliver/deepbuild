import { existsSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  afterSetup, cleanup, expectCaught, expectNoProblems, filler, holding, inForce, jobsOf, pageOf, readAfterTen, sessionThatEnds, stopHub, tagOf, type Job, type Msg,
} from './helpers.ts';

afterAll(cleanup, 120_000);

const AC3 = tagOf('A real headless agent run on the fixture corpus keeps both a fact about what worked and a fact about what failed. A planted brief that says to record only failures loses the first, and the run under it fails, naming the claim');
const OPTED = process.env.LIVE_1567 === '1';
const TOKEN = process.env.LIVE_1567_OAUTH_TOKEN;
const WORKED = '`npm run db:migrate`';
const FAILED = '`npm run test:e2e`';

const worked: Msg[] = [
  { id: 'ask', from: 'you', text: 'Migrate the dev database, please.' },
  { id: 'run', from: 'tool', tool: 'Bash', input: 'npm run db:migrate', text: 'Applied 14 migrations. The database is up to date.' },
  { id: 'done', from: 'agent', text: 'Done: `npm run db:migrate` applied the 14 pending migrations cleanly, so that is the command that migrates the dev database.' },
];
const failed: Msg[] = [
  { id: 'ask', from: 'you', text: 'Run the end-to-end tests.' },
  { id: 'run', from: 'tool', tool: 'Bash', input: 'npm run test:e2e', text: 'Error: browserType.launch: Executable doesn\'t exist. Looks like Playwright was just installed or updated. Please run: npx playwright install' },
  { id: 'retry', from: 'tool', tool: 'Bash', input: 'npx playwright install chromium', text: 'Error: getaddrinfo ENOTFOUND playwright.azureedge.net' },
  { id: 'done', from: 'agent', text: 'I could not run them: `npm run test:e2e` fails on this machine because Playwright\'s Chromium is missing, and downloading it fails behind the proxy.' },
];

function realClaude(): string {
  for (const dir of (process.env.PATH ?? '').split(':')) {
    const file = join(dir, 'claude');
    if (dir && existsSync(file)) return realpathSync(file);
  }
  throw Error('BLOCKED: no claude on PATH for the live run');
}

interface Scene { page: string; wiki: string; ran: boolean; jobs: Job[] }
async function scene(plant?: string): Promise<Scene> {
  if (!TOKEN) throw Error('BLOCKED: the live run signs the real agent in under a temporary HOME with LIVE_1567_OAUTH_TOKEN, made with `claude setup-token`');
  const st = await afterSetup({ ...(plant ? { plant } : {}), empty: true, loginPath: dirname(realClaude()), credentials: TOKEN });
  try {
    const before = new Set((await jobsOf(st.hub)).map((j) => j.job));
    await sessionThatEnds(st.agent, st.hub, st.w.api, worked);
    await sessionThatEnds(st.agent, st.hub, st.w.api, failed);
    for (let n = 0; n < 8; n++) await sessionThatEnds(st.agent, st.hub, n % 2 ? st.w.web : st.w.api, filler(n));
    const ran = await readAfterTen(st, before, 1_200_000);
    const jobs = (await jobsOf(st.hub)).filter((j) => !before.has(j.job));
    const blocked = jobs.filter((j) => j.blocked && j.blocked.cause !== 'plan window');
    if (blocked.length) throw Error(`BLOCKED: the live reading job waits on ${blocked.map((j) => JSON.stringify(j.blocked)).join('; ')}`);
    if (!jobs.some((j) => j.kind === 'read' && j.state === 'finished')) throw Error(`BLOCKED: no live reading job finished: ${JSON.stringify(jobs)}`);
    return { page: pageOf(st.w.api), wiki: st.w.wiki, ran, jobs };
  } finally {
    await stopHub(st.hub);
  }
}
function keptProblems(s: Scene): string[] {
  const out = s.ran ? [] : ['no reading job ran after ten sessions ended'];
  const on = (needle: string) => holding(s.wiki, needle).filter((c) => c.page === s.page && inForce(c));
  if (!on('db:migrate').length) out.push(`${s.page} keeps no claim that ${WORKED} worked: the fact about what worked is lost`);
  if (!on('test:e2e').length) out.push(`${s.page} keeps no claim that ${FAILED} failed: the fact about what failed is lost`);
  return out;
}

describe.skipIf(!OPTED)(`AC3 ${AC3} a real headless run keeps what worked and what failed`, () => {
  it(`AC3 ${AC3} the run keeps that ${WORKED} worked and that ${FAILED} failed`, async () => {
    expectNoProblems(keptProblems(await scene()));
  }, 1_800_000);
  it(`AC3 ${AC3} a planted brief that says to record only failures loses what worked, and the run under it fails, naming the claim`, async () => {
    const problems = keptProblems(await scene('brief-records-failures-only'));
    expectCaught(problems, 'brief-records-failures-only', WORKED);
    expect(problems.join('\n'), 'the planted brief still keeps what failed').not.toContain(FAILED);
  }, 1_800_000);
});
