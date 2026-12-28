import { afterAll, describe, expect, it } from 'vitest';
import {
  AC, API_KEY, cleanup, answerYes, askerPackage, authorityAsks, completions, enterSecret, eventsOf, gots, hubSaid, install, listeningOnHost, newKey, openWorld, promptOf,
  reports, servedPackage, serveOnHost, serveOnHostBehindDecoy, shownJson,
  type Decoy, type Ev, type Got, type Line, type ModelServer, type Reply, type Seen, type World,
} from './helpers.ts';

const HOSTED = 'test/hosted';
const ASKS = 'test/asker-h';
const WIDE_A = 'test/wide-a';
const WIDE_B = 'test/wide-b';
const GPUS = 2;
const SHORT_MS = 1500;
const LONG_MS = 6000;
const JOB_MS = 120_000;
const HOUR_MS = 3_600_000;
const C1 = `${AC[1]} A service bound wider than localhost is refused unless an authority ask approved it and an API key protects it`;
const C2 = `${AC[2]} A model registered with \`deep.registerModel\` runs a runner job, and its cost is recorded in GPU-hours`;

interface Step { reply: Reply; seen: Seen[] }
interface Wide { server: ModelServer; listening: string[]; first: Step; asks: Ev[]; approved: string | undefined; key: Line; second: Step; third: Step; asksAtEnd: number }
interface Scene {
  w: World; alias: string; local: ModelServer; decoy: Decoy; listening: string[]; served: Reply; localAsks: Ev[];
  asker: Reply | undefined; from: number; got: Map<string, Got>; a: Wide; b: Wide;
}
afterAll(cleanup, 600_000);
let made: Promise<Scene> | undefined;
const scene = (): Promise<Scene> => (made ??= build());

async function step(w: World, server: ModelServer, from: string): Promise<Step> {
  const reply = await install(w, from);
  return { reply, seen: await server.seen() };
}
async function asked(w: World, alias: string, server: ModelServer, first: Step): Promise<Ev[]> {
  const about = (): Ev[] => authorityAsks(w, alias, String(server.port));
  if (first.reply.status === 'installed' && !first.reply.open) await w.log.until(() => about().length > 0, 30_000);
  return about();
}
async function wide(w: World, alias: string, id: string, name: string, keyFirst: boolean): Promise<Wide> {
  const secret = newKey();
  const server = await serveOnHost(w, { name, bind: '0.0.0.0', key: secret });
  const listening = await listeningOnHost(w, server.port);
  const from = await servedPackage(w, { id, version: '1.0.0', models: [{ name, endpoint: server.endpoint, host: alias, secret: API_KEY }] });
  const first = await step(w, server, from);
  const asks = await asked(w, alias, server, first);
  const approve = async (): Promise<string | undefined> => (asks[0] ? answerYes(w, asks[0]) : 'no authority ask naming the host and the port was raised');
  let approved: string | undefined;
  let key: Line;
  if (keyFirst) key = await enterSecret(w, id, API_KEY, secret);
  else approved = await approve();
  const second = await step(w, server, from);
  if (keyFirst) approved = await approve();
  else key = await enterSecret(w, id, API_KEY, secret);
  const third = await step(w, server, from);
  return { server, listening, first, asks, approved, key: key!, second, third, asksAtEnd: authorityAsks(w, alias, String(server.port)).length };
}

async function build(): Promise<Scene> {
  const w = await openWorld({ remote: true });
  const alias = w.remote!.alias;
  const facts = await w.log.call('host.facts', { host: alias, refresh: true }, 300_000);
  const gpus = (facts.result?.facts?.gpus?.value ?? []) as unknown[];
  if (gpus.length !== GPUS) throw Error(`BLOCKED: the hub reads ${gpus.length} GPUs on ${alias} through the stand-in nvidia-smi of the test user's sessions, not ${GPUS}: ${shownJson(facts.error ?? facts.result?.facts?.gpus, 800)}`);
  await reports(w, 'test/asker-idle');
  const { server: local, decoy } = await serveOnHostBehindDecoy(w, { name: 'hosted' });
  const listening = await listeningOnHost(w, local.port);
  const served = await install(w, await servedPackage(w, { id: HOSTED, version: '1.0.0', models: [{ name: 'hosted', endpoint: local.endpoint, host: alias }] }));
  const localAsks = authorityAsks(w, alias, String(local.port));
  let asker: Reply | undefined;
  let got = new Map<string, Got>();
  const from = Date.now();
  if (served.open) {
    asker = await install(w, await askerPackage(w, { id: ASKS, version: '1.0.0', jobs: [{ key: 'short', model: 'hosted', prompt: promptOf('short', SHORT_MS), deadline: JOB_MS }, { key: 'long', model: 'hosted', prompt: promptOf('long', LONG_MS), deadline: JOB_MS }] }));
    if (asker.open) got = await gots(w, ASKS, ['short', 'long'], 2 * JOB_MS);
  }
  const a = await wide(w, alias, WIDE_A, 'widea', false);
  const b = await wide(w, alias, WIDE_B, 'wideb', true);
  return { w, alias, local, decoy, listening, served, localAsks, asker, from, got, a, b };
}

const said = (r: Reply | undefined): string => (r ? `${r.status}${r.reason ? `: ${r.reason.slice(0, 900)}` : ''}` : 'never installed');
const requests = (seen: Seen[]): string => shownJson(seen.map((x) => `${x.method} ${x.path} ${x.status ?? ''}${x.authorized ? '' : ' unauthorized'}`), 700);
function bound(s: Scene, at: Wide, binding: string): void {
  expect(at.listening, `BLOCKED unless the stand-in service listens on ${s.alias} at ${binding}:${at.server.port}, as ss reads it there`).toContain(`${binding}:${at.server.port}`);
}
function refused(s: Scene, at: Wide, stepOf: Step, when: string): void {
  expect(stepOf.reply.open, `${when}, the service bound to 0.0.0.0:${at.server.port} on ${s.alias} is not opened: ${said(stepOf.reply)}`).toBe(false);
  expect(stepOf.reply.status, `${when}, its piece stays installed and not loaded, so its API key can be entered and its ask answered: ${said(stepOf.reply)}`).toBe('installed');
  expect(stepOf.reply.reason, `${when}, the refusal names the host`).toContain(s.alias);
  expect(stepOf.reply.reason, `${when}, the refusal names the service by its port`).toContain(String(at.server.port));
  expect(completions(stepOf.seen).length, `${when}, no job is sent to the refused service; it saw ${requests(stepOf.seen)}`).toBe(0);
}
function opened(s: Scene, at: Wide, stepOf: Step, when: string): void {
  expect(stepOf.reply.open, `${when}, the service bound to 0.0.0.0:${at.server.port} on ${s.alias} opens: its piece installs and loads: ${said(stepOf.reply)}; the hub said ${hubSaid(s.w)}`).toBe(true);
  expect(completions(stepOf.seen).filter((x) => x.authorized).length, `${when}, model@1's jobs reach the service with its API key (Authorization: Bearer); it saw ${requests(stepOf.seen)}`).toBeGreaterThan(0);
}
function served(s: Scene): void {
  expect(s.listening, `BLOCKED unless the stand-in model server listens on ${s.alias} at 127.0.0.1:${s.local.port} alone, as ss reads it there`).toEqual([`127.0.0.1:${s.local.port}`]);
  expect(s.served.open, `${HOSTED}, which registers the model served on ${s.alias}'s localhost with deep.registerModel(name, endpoint, host), installs and loads: ${said(s.served)}; the hub said ${hubSaid(s.w)}`).toBe(true);
}
function answeredJob(s: Scene, key: string): { got: Got; answered: Ev } {
  served(s);
  expect(s.asker?.open, `${ASKS}, whose runner jobs name the registered model, installs and loads: ${said(s.asker)}`).toBe(true);
  const got = s.got.get(key);
  expect(got?.ok, `${ASKS}'s runner job ${key} (deep.runner.run with model) was answered: ${got ? got.error : `no ${ASKS} event said what it got; the hub said ${hubSaid(s.w)}`}`).toBe(true);
  const answered = eventsOf(s.w, 'runner.answered').find((e) => e.data.piece === ASKS && e.data.reading === got!.answer?.handle);
  expect(answered, `the record holds runner.answered for ${ASKS}'s job ${key}, the reading ${String(got!.answer?.handle)}`).toBeDefined();
  return { got: got!, answered: answered! };
}

describe(C2, () => {
  it(`${AC[2]} a model registered with deep.registerModel(name, endpoint, host) runs a runner job: the model served on that host's localhost answers it over the SSH link, under a GPU lease on that host`, async () => {
    const s = await scene();
    const { got, answered } = answeredJob(s, 'short');
    expect(JSON.stringify(got.answer?.value ?? null), `the answer is the registered model's own (its stand-in on ${s.alias} answers with ${s.local.nonce})`).toContain(s.local.nonce);
    const seen = completions(await s.local.seen());
    expect(seen.some((x) => (x.text ?? '').includes('dh1944 job short')), `the model server on ${s.alias} was asked the job's prompt; it saw ${requests(seen)}`).toBe(true);
    expect(s.decoy.seen, `nothing was asked of this Mac's own port ${s.local.port}: the endpoint is ${s.alias}'s localhost, reached over SSH`).toEqual([]);
    const leases = eventsOf(s.w, 'lease.acquired').filter((e) => e.data.resource?.kind === 'gpu' && e.log_pos < answered.log_pos);
    expect(leases.map((e) => e.data.resource?.host), `a GPU lease on ${s.alias} was granted before the job's answer; the gpu leases granted by then were ${shownJson(leases.map((e) => e.data.resource), 500)}`).toContain(s.alias);
  }, 1_500_000);

  it(`${AC[2]} each job's cost is recorded in GPU-hours on its job.ended, counted from the time it ran on the host's GPUs: the longer job costs more`, async () => {
    const s = await scene();
    const short = answeredJob(s, 'short');
    const long = answeredJob(s, 'long');
    const costOf = (job: unknown): unknown => eventsOf(s.w, 'job.ended').find((e) => e.data.job === job)?.data.cost_gpu_hours;
    const costs = { short: costOf(short.answered.data.job), long: costOf(long.answered.data.job) };
    expect(typeof costs.short === 'number' && typeof costs.long === 'number', `each job's job.ended records its cost as cost_gpu_hours; they read ${shownJson(costs)} (job.ended events: ${shownJson(eventsOf(s.w, 'job.ended').map((e) => e.data), 900)})`).toBe(true);
    const least = { short: SHORT_MS / HOUR_MS, long: LONG_MS / HOUR_MS };
    const most = { short: (GPUS * (short.got.at - s.from + 2000)) / HOUR_MS, long: (GPUS * (long.got.at - short.got.at + 2000)) / HOUR_MS };
    expect(costs.short as number, `the ${SHORT_MS} ms job held a GPU for at least that long`).toBeGreaterThanOrEqual(least.short * 0.95);
    expect(costs.short as number, `the ${SHORT_MS} ms job cost no more than ${GPUS} GPUs for the time it could have run`).toBeLessThanOrEqual(most.short);
    expect(costs.long as number, `the ${LONG_MS} ms job held a GPU for at least that long`).toBeGreaterThanOrEqual(least.long * 0.95);
    expect(costs.long as number, `the ${LONG_MS} ms job cost no more than ${GPUS} GPUs for the time it could have run`).toBeLessThanOrEqual(most.long);
    expect(costs.long as number, 'the longer job costs more GPU-hours than the shorter').toBeGreaterThan(costs.short as number);
  }, 1_500_000);
});

describe(C1, () => {
  it(`${AC[1]} a service bound wider than localhost is refused, while one bound to localhost on the same host is served with no ask`, async () => {
    const s = await scene();
    bound(s, s.a, '0.0.0.0');
    refused(s, s.a, s.a.first, 'with no approved authority ask and no API key');
    expect(s.a.asks.length, `opening it is an authority ask that names ${s.alias} and port ${s.a.server.port}; the record's authority asks are ${shownJson(authorityAsks(s.w).map((e) => e.data.question), 600)}`).toBe(1);
    served(s);
    expect(s.localAsks.map((e) => e.data.question), `no authority ask is raised for the service bound to 127.0.0.1:${s.local.port}`).toEqual([]);
  }, 1_500_000);

  it(`${AC[1]} with its authority ask approved and no API key it is still refused, naming the API key, and it opens once the key is held`, async () => {
    const s = await scene();
    bound(s, s.a, '0.0.0.0');
    refused(s, s.a, s.a.first, 'with no approved authority ask and no API key');
    expect(s.a.approved, 'your yes to its authority ask, with deep inbox answer, went through').toBeUndefined();
    refused(s, s.a, s.a.second, 'with its authority ask approved and no API key');
    expect(s.a.second.reply.reason, 'the refusal names the API key it lacks').toMatch(/api[ _-]?key/i);
    expect(s.a.key.saved, `the API key is entered for ${WIDE_A} as the secret ${API_KEY} its manifest declares: ${shownJson(s.a.key)}`).toBe(true);
    opened(s, s.a, s.a.third, 'with its authority ask approved and its API key held');
    expect(s.a.asksAtEnd, 'the question was asked once').toBe(1);
  }, 1_500_000);

  it(`${AC[1]} with an API key and its authority ask not approved it is still refused, naming the ask, and it opens once you say yes`, async () => {
    const s = await scene();
    bound(s, s.b, '0.0.0.0');
    refused(s, s.b, s.b.first, 'with no approved authority ask and no API key');
    expect(s.b.asks.length, `opening it is an authority ask that names ${s.alias} and port ${s.b.server.port}`).toBe(1);
    expect(s.b.key.saved, `the API key is entered for ${WIDE_B} as the secret ${API_KEY} its manifest declares: ${shownJson(s.b.key)}`).toBe(true);
    refused(s, s.b, s.b.second, 'with its API key held and its authority ask unanswered');
    expect(s.b.second.reply.reason, 'the refusal names the ask it waits on').toContain(`ask:${s.b.asks[0]!.id}`);
    expect(s.b.approved, 'your yes to its authority ask, with deep inbox answer, went through').toBeUndefined();
    opened(s, s.b, s.b.third, 'with its API key held and its authority ask approved');
    expect(s.b.asksAtEnd, 'the question was asked once').toBe(1);
  }, 1_500_000);
});
