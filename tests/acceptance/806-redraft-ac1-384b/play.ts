import { join } from 'node:path';
import { expect } from 'vitest';
import {
  App, Stand, World, deepShow, evidenceRoot, hubCall, makeHome, putPng, readEvidence, sleep, startHub, t26, t384, t393, tempDir, threadOf, uuidOf,
  type JsonObject, type JsonValue,
} from '../806/helpers.ts';

export const SESSION = uuidOf('384-replay-alpha');
export const PATCH_GAP_MS = 150;
const FLICKS_PER_SECOND = 705_600_000;
const HEX64 = /^[0-9a-f]{64}$/;
const CLOCK_FIELDS = ['arrived', 'checked', 'current'];

export type Build = (evidence: string, shot: string) => JsonObject;

export function withHubSession(scenario: JsonObject): JsonObject {
  const text = JSON.stringify(scenario).replaceAll(t384.ALPHA.id, SESSION).replaceAll(t384.ALPHA.thread, SESSION);
  return JSON.parse(text) as JsonObject;
}

export const secondsText = (flicks: number): string => `${flicks / FLICKS_PER_SECOND}s`;

export function callLabel(call: JsonObject, index: number): string {
  const at = `call ${index + 1}`;
  if (call['call'] === 'deep_show') return `${at} (deep_show patch on base ${String((call['patch'] as JsonObject)['base'])})`;
  if (call['call'] === 'input') return `${at} (input ${String((call['event'] as JsonObject)['type'])})`;
  if (call['call'] === 'ask') return `${at} (ask${call['pointer'] ? ` at ${JSON.stringify(call['pointer'])}` : ' about the selection'})`;
  if (call['call'] === 'render_back') return `${at} (render_back at ${String(call['t'])} flicks, revision ${String(call['rev'])})`;
  return `${at} (${String(call['call'])})`;
}

export interface Side { replies: JsonObject[]; read: (sha: string) => Promise<Buffer> }

export async function playOnStandIn(bin: string, build: Build, what: string): Promise<{ scenario: JsonObject; shot: string; side: Side }> {
  const evidence = tempDir();
  const shot = await t384.putPng(evidence, t384.screenshotPng());
  const scenario = withHubSession(build(evidence, shot));
  const replies = t384.runShow(bin, scenario, `${what}, on the deep-show stand-in`);
  return { scenario, shot, side: { replies, read: (sha) => t384.readEvidence(evidence, sha) } };
}

export async function playOnHub(scenario: JsonObject, shot: string, what: string): Promise<Side> {
  const { tmp, home } = makeHome();
  expect(await putPng(evidenceRoot(home), t384.screenshotPng()), `${what}: the journey screenshot put into the hub's store has the stand-in's hash`).toBe(shot);
  const sessions = scenario['sessions'] as JsonObject;
  const name = String((sessions[SESSION] as JsonObject)['name']);
  const world = new World(join(tmp, 'world.json'), { names: { [SESSION]: name }, panels: scenario['panels'] as JsonObject, docs: (scenario['docs'] ?? {}) as JsonObject });
  const hub = await startHub(home, { world: world.path });
  const work = t26.makeWorktree(join(tmp, 'work'));
  const stand = Stand.start(home, work.path, 'claude-code', SESSION);
  await stand.establish(hub);
  await t26.initialize(stand);
  expect(await threadOf(hub, SESSION), `BLOCKED: ${what}: the session's thread is its own ID, as the board's layer names it`).toBe(SESSION);
  const app = await App.start(home, join(tmp, 'app'));
  const replies: JsonObject[] = [];
  let lastPatch = -Infinity;
  for (const [i, call] of (scenario['calls'] as JsonObject[]).entries()) {
    const label = `${what}: ${callLabel(call, i)}`;
    if (call['call'] === 'deep_show') {
      const wait = lastPatch + PATCH_GAP_MS - performance.now();
      if (wait > 0) await sleep(wait);
      replies.push((await deepShow(stand, { doc: call['doc']!, patch: call['patch']! }, label)).reply);
      lastPatch = performance.now();
    } else if (call['call'] === 'input' || call['call'] === 'ask') {
      await app.sync();
      const { at: _at, ...user } = call;
      replies.push(await app.call(user));
    } else if (call['call'] === 'messages') {
      replies.push((await hubCall(hub, 'canvas.messages', { session: call['session']! })) as JsonObject);
    } else if (call['call'] === 'render_back') {
      const request = { doc: call['doc']!, rev: call['rev']!, t: secondsText(Number(call['t'])), include: ['pixels'], ...(call['size'] ? { size: call['size'] } : {}) };
      replies.push((await deepShow(stand, request, label)).reply);
    } else {
      throw Error(`${label}: #384's scenarios make no such call`);
    }
  }
  return { replies, read: (sha) => readEvidence(home, sha) };
}

async function contentOf(side: Side, sha: string): Promise<string | null> {
  let bytes: Buffer;
  try { bytes = await side.read(sha); } catch { return null; }
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return `PNG pixels ${t384.pixelHash(bytes)}`;
  try { return `JSON ${JSON.stringify(t393.sortKeys(JSON.parse(bytes.toString('utf8')) as JsonValue))}`; } catch { return `bytes ${sha}`; }
}

const show = (v: JsonValue | undefined): string => (v === undefined ? 'absent' : JSON.stringify(v).slice(0, 300));
const join2 = (path: string, key: string | number): string => (typeof key === 'number' ? `${path}[${key}]` : path === '' ? key : `${path}.${key}`);

interface Comparing { standIn: Side; hub: Side; failures: string[] }

async function compareValue(label: string, path: string, a: JsonValue | undefined, b: JsonValue | undefined, c: Comparing): Promise<void> {
  if (a === undefined && b === undefined) return;
  if (a === undefined) { c.failures.push(`${label}: the hub's reply adds \`${path}\` (${show(b)}), which the stand-in's reply doesn't hold`); return; }
  if (b === undefined) { c.failures.push(`${label}: \`${path}\` is missing from the hub's reply (the stand-in's is ${show(a)})`); return; }
  if (typeof a === 'string' && typeof b === 'string' && HEX64.test(a) && HEX64.test(b)) {
    if (a === b) return;
    const [ca, cb] = await Promise.all([contentOf(c.standIn, a), contentOf(c.hub, b)]);
    if (ca === null || cb === null || ca !== cb) c.failures.push(`${label}: \`${path}\` names evidence whose content differs: the hub's ${b} holds ${cb === null ? 'nothing in its store' : cb.slice(0, 200)}, the stand-in's ${a} holds ${ca === null ? 'nothing in its store' : ca.slice(0, 200)}`);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) { c.failures.push(`${label}: \`${path}\` holds ${b.length} entries from the hub, ${a.length} from the stand-in: ${show(b)} against ${show(a)}`); return; }
    for (let i = 0; i < a.length; i++) await compareValue(label, join2(path, i), a[i], b[i], c);
    return;
  }
  if (t384.isObject(a) && t384.isObject(b)) {
    for (const key of t393.sorted([...new Set([...Object.keys(a), ...Object.keys(b)])])) await compareValue(label, join2(path, key), a[key], b[key], c);
    return;
  }
  if (JSON.stringify(a) !== JSON.stringify(b)) c.failures.push(`${label}: \`${path}\` is ${show(b)} from the hub, ${show(a)} from the stand-in`);
}

export async function replyDifferences(calls: JsonObject[], standIn: Side, hub: Side): Promise<string[]> {
  const c: Comparing = { standIn, hub, failures: [] };
  if (hub.replies.length !== standIn.replies.length) c.failures.push(`the hub gave ${hub.replies.length} replies, the stand-in ${standIn.replies.length}`);
  for (const [i, call] of calls.entries()) {
    const label = callLabel(call, i);
    const [a, b] = [standIn.replies[i], hub.replies[i]];
    if (!a || !b) continue;
    for (const key of t393.sorted([...new Set([...Object.keys(a), ...Object.keys(b)])])) {
      if (call['call'] === 'deep_show' && CLOCK_FIELDS.includes(key) && a[key] !== undefined) {
        if (typeof b[key] !== 'number') c.failures.push(`${label}: \`${key}\` is ${show(b[key])} from the hub, not a time on its clock as the stand-in's ${show(a[key])} is on the scenario's`);
      } else {
        await compareValue(label, key, a[key], b[key], c);
      }
    }
  }
  return c.failures;
}

export interface Replayed { calls: JsonObject[]; standIn: Side; hub: Side; differences: string[] }

export async function replay(bin: string, build: Build, what: string): Promise<Replayed> {
  const { scenario, shot, side: standIn } = await playOnStandIn(bin, build, what);
  const hub = await playOnHub(scenario, shot, what);
  const calls = scenario['calls'] as JsonObject[];
  return { calls, standIn, hub, differences: await replyDifferences(calls, standIn, hub) };
}
