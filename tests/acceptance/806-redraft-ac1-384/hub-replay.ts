import { join } from 'node:path';
import {
  App, Stand, World, deepShow, evidenceRoot, hubCall, makeHome, readEvidence, sleep, startHub, t26, t384, tempDir, threadOf, uuidOf,
  type JsonObject, type JsonValue,
} from '../806/helpers.ts';

export const SESSION = uuidOf('redraft-806-ac1-384-alpha');
const FLICKS_PER_MS = 705_600;
const PATCHES_PER_S = 10;
const PATCH_SPACING_MS = 1.5 * (1000 / PATCHES_PER_S);
const HASH = /^[0-9a-f]{64}$/;
const DISPLAY_CLOCK_TIMES = ['arrived', 'checked', 'current'];

export type ScenarioOf = (evidence: string, shot: string) => JsonObject;

export interface Replay {
  calls: JsonObject[];
  standIn: JsonObject[];
  hub: JsonObject[];
  standInEvidence: string;
  hubHome: string;
}

const isObject = (v: JsonValue | undefined): v is JsonObject => typeof v === 'object' && v !== null && !Array.isArray(v);
const show = (v: JsonValue | undefined): string => (v === undefined ? 'nothing' : JSON.stringify(v).slice(0, 300));

function renamed(value: JsonValue, names: ReadonlyMap<string, string>): JsonValue {
  if (typeof value === 'string') return names.get(value) ?? value;
  if (Array.isArray(value)) return value.map((v) => renamed(v, names));
  if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [names.get(k) ?? k, renamed(v, names)]));
  return value;
}

export function secondsText(flicks: number): string {
  return `${flicks / (FLICKS_PER_MS * 1000)}s`;
}

export function describeCall(call: JsonObject, i: number): string {
  const name = String(call['call']);
  const patch = isObject(call['patch']) ? call['patch'] : undefined;
  const event = isObject(call['event']) ? call['event'] : undefined;
  const what = patch ? `${name} patch on base ${String(patch['base'])}`
    : name === 'render_back' ? `render_back at ${String(call['t'])} flicks, revision ${String(call['rev'])}`
      : event ? `input ${String(event['type'])}${event['control'] ? ` ${String(event['control'])}` : ''}`
        : name === 'ask' ? `ask on panel ${String(call['panel'])}`
          : name;
  return `call ${i + 1} (${what})`;
}

async function playOnHub(stand: Stand, hub: Awaited<ReturnType<typeof startHub>>, app: App, call: JsonObject, label: string): Promise<JsonObject> {
  const name = call['call'];
  if (name === 'deep_show') return (await deepShow(stand, { doc: call['doc'], patch: call['patch'] } as t26.Line, label)).reply;
  if (name === 'render_back') {
    const args: t26.Line = { doc: call['doc'], t: secondsText(Number(call['t'])), rev: call['rev'] };
    if (call['size'] !== undefined) args['size'] = call['size'];
    return (await deepShow(stand, args, label)).reply;
  }
  if (name === 'messages') return (await hubCall(hub, 'canvas.messages', { session: call['session'] })) as JsonObject;
  const { at: _at, ...user } = call;
  return app.call(user as t26.Line);
}

export async function replayOnHubAndStandIn(scenarioOf: ScenarioOf, showBin: string, what: string): Promise<Replay> {
  const png = t384.screenshotPng();
  const { tmp, home } = makeHome();
  const shot = await t384.putPng(evidenceRoot(home), png);
  const standInEvidence = tempDir();
  await t384.putPng(standInEvidence, png);
  const world = new World(join(tmp, 'world.json'), { names: { [SESSION]: t384.ALPHA.name } });
  const hub = await startHub(home, { world: world.path });
  const work = t26.makeWorktree(join(tmp, 'work'));
  const stand = Stand.start(home, work.path, 'claude-code', SESSION);
  await stand.establish(hub);
  await t26.initialize(stand);
  const thread = await threadOf(hub, SESSION);
  const names = new Map([[t384.ALPHA.id, SESSION], [t384.ALPHA.thread, thread], [`agent:${t384.ALPHA.thread}`, `agent:${thread}`]]);
  const scenario = renamed(scenarioOf(standInEvidence, shot), names) as JsonObject;
  world.set({ panels: scenario['panels'] as JsonObject, ...(isObject(scenario['docs']) ? { docs: scenario['docs'] } : {}) });
  const app = await App.start(home, join(tmp, 'app'));
  const calls = (scenario['calls'] as JsonValue[]).filter(isObject);
  const replies: JsonObject[] = [];
  let lastPatchDone = -Infinity;
  for (const [i, call] of calls.entries()) {
    const previous = calls[i - 1];
    if (previous) await sleep(Math.max(0, (Number(call['at']) - Number(previous['at'])) / FLICKS_PER_MS));
    if (isObject(call['patch'])) await sleep(Math.max(0, lastPatchDone + PATCH_SPACING_MS - performance.now()));
    replies.push(await playOnHub(stand, hub, app, call, describeCall(call, i)));
    if (isObject(call['patch'])) lastPatchDone = performance.now();
  }
  const standIn = t384.runShow(showBin, scenario, `${what}, on the stand-in`);
  return { calls, standIn, hub: replies, standInEvidence, hubHome: home };
}

async function evidenceOf(read: () => Promise<Buffer>): Promise<Buffer | undefined> {
  try { return await read(); } catch { return undefined; }
}
const isPng = (b: Buffer): boolean => b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
const contentOf = (b: Buffer): string => (isPng(b) ? `pixels ${t384.pixelHash(b)}` : `bytes ${b.toString('base64')}`);

function clockOrderDifferences(label: string, path: string, clocked: readonly string[], want: JsonObject, got: JsonObject): string[] {
  const at = (k: string): string => `\`${path ? `${path}.${k}` : k}\``;
  const missing = clocked.filter((k) => typeof got[k] !== 'number' || !Number.isFinite(got[k]));
  if (missing.length > 0) return missing.map((k) => `${label}: ${at(k)} is ${show(got[k])} on the hub, not a time in flicks as the stand-in's ${show(want[k])}`);
  const out: string[] = [];
  for (const [i, a] of clocked.entries()) {
    for (const b of clocked.slice(i + 1)) {
      if (Math.sign(Number(want[b]) - Number(want[a])) * Math.sign(Number(got[b]) - Number(got[a])) < 0) out.push(`${label}: ${at(a)} and ${at(b)} are ${show(got[a])} and ${show(got[b])} on the hub, the reverse of the stand-in's order, ${show(want[a])} and ${show(want[b])}`);
    }
  }
  return out;
}

async function fieldDifferences(r: Replay, label: string, path: string, want: JsonValue | undefined, got: JsonValue | undefined): Promise<string[]> {
  const at = `\`${path || 'the reply'}\``;
  if (got === undefined && want !== undefined) return [`${label}: the hub's reply has no ${at}; the stand-in's is ${show(want)}`];
  if (want === undefined && got !== undefined) return [`${label}: the hub's reply adds ${at}, ${show(got)}, which the stand-in's reply has not`];
  if (isObject(want) && isObject(got)) {
    const keys = [...new Set([...Object.keys(want), ...Object.keys(got)])].sort();
    const clocked = DISPLAY_CLOCK_TIMES.filter((k) => k in want);
    const fields = (await Promise.all(keys.filter((k) => !clocked.includes(k)).map((k) => fieldDifferences(r, label, path ? `${path}.${k}` : k, want[k], got[k])))).flat();
    return [...fields, ...clockOrderDifferences(label, path, clocked, want, got)];
  }
  if (Array.isArray(want) && Array.isArray(got)) {
    if (want.length !== got.length) return [`${label}: ${at} holds ${got.length} entries on the hub, ${want.length} from the stand-in: ${show(got)} against ${show(want)}`];
    return (await Promise.all(want.map((w, i) => fieldDifferences(r, label, `${path}[${i}]`, w, got[i])))).flat();
  }
  if (typeof want === 'string' && typeof got === 'string' && HASH.test(want) && HASH.test(got) && want !== got) {
    const standIn = await evidenceOf(() => t384.readEvidence(r.standInEvidence, want));
    const hub = await evidenceOf(() => readEvidence(r.hubHome, got));
    if (!standIn || !hub) return [`${label}: ${at} names evidence ${got} on the hub and ${want} from the stand-in, and ${hub ? "the stand-in's" : "the hub's"} store doesn't hold it, so their content can't be compared`];
    return contentOf(standIn) === contentOf(hub) ? [] : [`${label}: ${at} names evidence ${got} on the hub whose content differs from the stand-in's ${want}`];
  }
  return JSON.stringify(want) === JSON.stringify(got) ? [] : [`${label}: ${at} is ${show(got)} on the hub, ${show(want)} from the stand-in`];
}

export async function replyDifferences(r: Replay, hub: readonly JsonObject[] = r.hub): Promise<string[]> {
  const out: string[] = [];
  for (const [i, call] of r.calls.entries()) out.push(...(await fieldDifferences(r, describeCall(call, i), '', r.standIn[i], hub[i])));
  return out;
}
