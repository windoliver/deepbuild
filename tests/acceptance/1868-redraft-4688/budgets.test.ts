import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'vitest';
import { appClient, built, folder, isObject, resultOf, sessionStart, settle, short, standIn, startHub, type Client, type Hub, type Json, type JsonObject, type StandIn } from './hub.ts';
import { ASKS, CLAIMS, READINGS, RUNS_PER_CLAIM, seedCanvas, seedStatus } from './seed.ts';
import { judgeRatio, onReference, type Timed } from './timing.ts';

const LIMIT = 1.2;
const TEST_MS = 600_000;
const CELLS_CALL: JsonObject = { call: 'cells', session: '18680000-0000-4000-8000-00000000c311', tab: 'terminal' };
const SESSION = '18680000-0000-4000-8000-000000000001';
const OTHER = '18680000-0000-4000-8000-000000000002';
const LONG_RUN_EVENTS = 200_000;
const SHORT_RUN_EVENTS = 1_000;

interface Held { hubs: Hub[]; agents: StandIn[]; clients: Client[]; folders: string[] }
const held = (): Held => ({ hubs: [], agents: [], clients: [], folders: [] });
async function letGo(h: Held): Promise<void> {
  for (const c of h.clients) c.close();
  for (const a of h.agents) await a.stop();
  for (const hub of h.hubs) await hub.stop();
  for (const f of h.folders) rmSync(f, { recursive: true, force: true });
}

function timed(label: string, client: Client, method: string, params: JsonObject, what: string): Timed {
  return {
    label,
    once: async (): Promise<number> => {
      const at = performance.now();
      const line = await client.call(method, params);
      const ms = performance.now() - at;
      resultOf(line, what);
      return ms;
    },
  };
}

async function hubOn(h: Held, home: string): Promise<Hub> {
  const work = join(home, 'work');
  mkdirSync(work, { recursive: true });
  const hub = await startHub(home, work);
  h.hubs.push(hub);
  await settle(hub);
  return hub;
}

async function cellsSide(h: Held, seeded: boolean, label: string): Promise<Timed> {
  const home = folder();
  h.folders.push(home);
  if (seeded) await seedCanvas(join(home, '.deepbuild'));
  const hub = await hubOn(h, home);
  const app = await appClient(hub);
  h.clients.push(app);
  const reply = resultOf(await app.call('canvas.user', { call: CELLS_CALL }), `canvas.user cells on ${label}`);
  console.log(`canvas.user ${short(CELLS_CALL)} on ${label} answers ${short(reply, 300)}`);
  return timed(label, app, 'canvas.user', { call: CELLS_CALL }, `canvas.user cells on ${label}`);
}

function holdsTheClaims(reply: JsonObject): boolean {
  const claims: Json | undefined = reply['claims'];
  if (reply['session'] !== SESSION || !Array.isArray(claims) || claims.length !== CLAIMS) return false;
  return claims.every((c) => {
    const runs = isObject(c) ? c['runs'] : undefined;
    return Array.isArray(runs) && runs.length === RUNS_PER_CLAIM;
  });
}

async function statusSide(h: Held, runEvents: number, label: string): Promise<Timed> {
  const home = folder();
  h.folders.push(home);
  await seedStatus(join(home, '.deepbuild'), SESSION, OTHER, runEvents);
  const hub = await hubOn(h, home);
  const transcripts = join(home, '.claude', 'projects', 'work');
  mkdirSync(transcripts, { recursive: true });
  const transcript = join(transcripts, `${SESSION}.jsonl`);
  writeFileSync(transcript, '');
  const agent = standIn(hub.socket);
  h.agents.push(agent);
  await sessionStart(hub, agent.pid, SESSION, transcript, join(home, 'work'));
  const mcp = await agent.mcp(join(home, 'work'));
  h.clients.push(mcp);
  if (mcp.role !== `mcp:${SESSION}`) throw Error(`BLOCKED: the stand-in agent's MCP connection on ${label} bound as ${mcp.role}, not mcp:${SESSION}`);
  const params: JsonObject = { tool: 'deep_status', arguments: {} };
  const reply = resultOf(await mcp.call('mcp.call', params), `deep_status on ${label}`);
  if (!holdsTheClaims(reply)) throw Error(`BLOCKED: deep_status on ${label} doesn't list the session's ${CLAIMS} claims with ${RUNS_PER_CLAIM} runs each: ${short(reply, 1500)}`);
  return timed(label, mcp, 'mcp.call', params, `deep_status on ${label}`);
}

describe('#1868 canvas and deep_status calls on a long record, against a short one, judged on each run\'s idle cores', () => {
  it('#1868.f34f3f9c with 200,000 reading.recorded events and 5,000 asks in the record, a canvas.user cells call answers within 20% of its time with an empty record, on the reference Mac', async (ctx) => {
    await onReference(ctx, 'the canvas.user cells call');
    await built();
    const h = held();
    try {
      const long = await cellsSide(h, true, `the record of ${READINGS} reading.recorded events and ${ASKS} asks`);
      const empty = await cellsSide(h, false, 'the empty record');
      await judgeRatio(ctx, 'a canvas.user cells call on the long record over the same call on the empty record', LIMIT, long, empty);
    } finally {
      await letGo(h);
    }
  },
  // deadline: the release builds, the seeded record, two hubs and the timed runs, bounded so a hang fails the test
  TEST_MS);

  it('#1868.bf84aa8b with 200,000 run events in the record, one deep_status call for a session with 10 claims answers within 20% of its time with 1,000 run events, on the reference Mac', async (ctx) => {
    await onReference(ctx, 'the deep_status call');
    await built();
    const h = held();
    try {
      const long = await statusSide(h, LONG_RUN_EVENTS, `the record of ${LONG_RUN_EVENTS} run events`);
      const short1000 = await statusSide(h, SHORT_RUN_EVENTS, `the record of ${SHORT_RUN_EVENTS} run events`);
      await judgeRatio(ctx, `a deep_status call for the session of ${CLAIMS} claims on ${LONG_RUN_EVENTS} run events over the same call on ${SHORT_RUN_EVENTS}`, LIMIT, long, short1000);
    } finally {
      await letGo(h);
    }
  },
  // deadline: the release builds, two seeded records, two hubs and the timed runs, bounded so a hang fails the test
  TEST_MS);
});
