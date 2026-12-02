import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, joined, record, recordUntil, world, type World } from '../1338/helpers.ts';
import { Agent, callTool, cleanup as stopAgents, doneYaml, initialize, valueOf, type Session } from '../26/helpers.ts';
import { openRecordReader } from '../../../packages/record/src/index.ts';

afterAll(async () => {
  await stopAgents();
  await cleanup();
}, 120_000);

const PLANT = 'drops-shared-quote';
const lettersOf = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');
type Quote = { at: string; quote: string };

function writeTranscript(s: Session, said: string): void {
  const lines = [
    { type: 'user', uuid: 'm1', sessionId: s.id, cwd: s.cwd, message: { role: 'user', content: said } },
    { type: 'assistant', uuid: 'm2', sessionId: s.id, cwd: s.cwd, message: { role: 'assistant', content: [{ type: 'text', text: 'noted' }] } },
  ];
  writeFileSync(s.transcript, `${lines.map((l) => JSON.stringify(l)).join('\n')}\n`);
}

async function shareSessionThroughArchive(w: World, quote: string): Promise<string> {
  const agent = Agent.start(w.maya, w.shop);
  const s = agent.session(w.shop);
  writeTranscript(s, `remember this for the shop: ${quote}`);
  await agent.establish(w.hub as never, s);
  await agent.end(w.hub as never, s);
  const link = `session:${lettersOf(s.id)}`;
  const events = await recordUntil(w, (evs) => evs.some((e) => e.kind === 'transcript.archived' && e.data?.session === link), 60_000);
  if (!events.some((e) => e.kind === 'transcript.archived' && e.data?.session === link)) throw Error(`BLOCKED: the record never linked ${link}'s archived transcript after its SessionEnd on the hub's machine`);
  return `${link}#m1`;
}

async function proposeFromLiveSession(w: World, evidence: Quote[], marker: string): Promise<string> {
  const agent = Agent.start(w.maya, w.shop);
  const s = agent.session(w.shop);
  await agent.establish(w.hub as never, s);
  await initialize(agent);
  w.link.cut();
  const proposed = valueOf(await callTool(agent, 'deep_propose', { target: `slice:shop-api-${marker}`, change: `the shop api starts with npm run dev:api (${marker})`, evidence }), 'the agent\'s deep_propose citing the shared session');
  const handle = String(proposed?.proposal ?? '');
  if (!/^doc:[0-9A-Za-z]+$/.test(handle)) throw Error(`BLOCKED: deep_propose named no proposal handle: ${JSON.stringify(proposed)}`);
  return handle;
}

async function historyOf(w: World, change: string): Promise<{ state: string; reason: string; evidence: Quote[] } | undefined> {
  const reader = openRecordReader({ path: join(w.hub.root, 'ledger.db') });
  try {
    const all = (await reader.raw('SELECT state, reason, evidence FROM learned_layer WHERE id = ? OR handle = ?', [change.slice('doc:'.length), change])) as { state: unknown; reason: unknown; evidence: unknown }[];
    const row = all[0];
    if (!row) return undefined;
    return { state: String(row.state ?? ''), reason: String(row.reason ?? ''), evidence: JSON.parse(String(row.evidence ?? '[]')) as Quote[] };
  } finally {
    reader.close();
  }
}

async function sharedSessionQuoteIsReadAtAppend(plant: string | undefined): Promise<string> {
  const w = await world(plant === undefined ? {} : { plant });
  await joined(w, 'dev');
  mkdirSync(join(w.shop, '.deepbuild'), { recursive: true });
  writeFileSync(join(w.shop, '.deepbuild', 'done.yaml'), doneYaml());
  const marker = `q${randomBytes(4).toString('hex')}`;
  const quote = `the shop api starts with npm run dev:api on port 4${marker.slice(1, 4)}`;
  const at = await shareSessionThroughArchive(w, quote);
  const change = await proposeFromLiveSession(w, [{ at, quote }], marker);

  const events = await record(w);
  const proposed = events.find((e) => e.kind === 'learn.proposed' && `doc:${e.id}` === change);
  expect(proposed, `the record holds ${change} as a learn.proposed`).toBeDefined();
  const kept = ((proposed!.data?.evidence ?? []) as Quote[]).find((q) => q.at === at);
  expect(kept?.quote, `the record keeps ${change}'s quote at ${at}, read from the shared transcript at append`).toBe(quote);

  const row = await historyOf(w, change);
  expect(row, `the history lists ${change}`).toBeDefined();
  expect(['proposed', 'applied'], `${change} is decided at append with every other machine unreachable, not held or refused (state ${row!.state}, reason: ${row!.reason})`).toContain(row!.state);
  expect(row!.evidence.find((q) => q.at === at)?.quote, `the history lists ${change} with its quote at ${at}`).toBe(quote);
  return change;
}

describe('#3396.404547b0 a shared session\'s quote is read by the hub at append and the history lists it', () => {
  it('#3396.404547b0 a change citing a quote in a session whose archived transcript the record links is kept with its quote, with every other machine cut off, and the history lists it with its quote', async () => {
    await sharedSessionQuoteIsReadAtAppend(process.env.DEEP_HUB_PLANT || undefined);
  }, 600_000);

  it('#3396.404547b0 a planted hub that drops the quote of a shared session fails, naming the change', async () => {
    let failure = '';
    let change = '';
    try {
      change = await sharedSessionQuoteIsReadAtAppend(PLANT);
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    expect(failure, `the hub planted with ${PLANT} must fail the shared-session check${change ? `; it passed for ${change}` : ''}`).toMatch(/doc:[0-9A-Za-z]+/);
    expect(failure, 'the planted hub fails on the check itself, not on setup').not.toMatch(/BLOCKED/);
  }, 600_000);
});
