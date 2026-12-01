import { afterAll, describe, expect, it } from 'vitest';
import {
  AgentProcess, askText, asks, blocked, cleanup, closingOf, copyRecord, doctor, events, fixesOf, handleOf, hubItems, ID, itemNamed, itemOf, listRows, MINUTE, openAsks,
  openTaskFor, openWorld, ownStatusLine, PLANT, Replica, said, sessionHandle, sessionOf, settled, SURFACE, takeOutOurHooks, tasksFor, waitFor, type Ev, type Item,
  type Line, type World,
} from './helpers.ts';

afterAll(cleanup, 5 * MINUTE);

interface Broken { w: World; task: Ev | undefined }
async function brokenWorld(plant?: string): Promise<Broken> {
  const w = await openWorld(plant ? { plant } : {});
  takeOutOurHooks(w);
  ownStatusLine(w);
  return { w, task: await openTaskFor(w, 'claude.hooks') };
}
let shared: Promise<Broken> | undefined;
const sharedWorld = (): Promise<Broken> => (shared ??= brokenWorld());
async function withTask(): Promise<{ w: World; task: Ev }> {
  const { w, task } = await sharedWorld();
  return { w, task: task ?? blocked('claude.hooks: no task came to Needs you for DeepBuild\'s hook entries taken out of ~/.claude/settings.json') };
}

const key = (i: Item): string => `${i.agent} ${i.item} ${i.code} ${i.level}`;
async function sameItems(b: Broken, plant?: string): Promise<{ failures: string[]; names: string[] }> {
  const { w } = b;
  const failures: string[] = [];
  const ready = await waitFor(async () => { const h = await hubItems(w); return h?.some((i) => i.item === 'claude.hooks' && i.level === 'fail') ? h : undefined; }, 3 * MINUTE, 2000);
  const hub = ready ?? (await hubItems(w)) ?? [];
  if (!ready) failures.push(`claude.hooks: the app's items don't read it failing: ${hub.length ? said(hub.filter((i) => i.item === 'claude.hooks')) : `the hub reports no items in ${SURFACE.hubItems.method}'s ${SURFACE.hubItems.field}`}`);
  const cli = await doctor(w);
  const count = (list: Item[]): Map<string, number> => list.reduce((m, i) => m.set(key(i), (m.get(key(i)) ?? 0) + 1), new Map<string, number>());
  const [inCli, inHub] = [count(cli), count(hub)];
  for (const i of cli) if ((inHub.get(key(i)) ?? 0) < (inCli.get(key(i)) ?? 0)) failures.push(`${i.item}: deep doctor reads ${i.agent} ${i.item} ${i.level} (${i.code}); the app reads ${said(hub.filter((h) => h.item === i.item).map(key)) || 'no such item'}`);
  for (const i of hub) if ((inCli.get(key(i)) ?? 0) < (inHub.get(key(i)) ?? 0)) failures.push(`${i.item}: the app reads ${i.agent} ${i.item} ${i.level} (${i.code}); deep doctor reads ${said(cli.filter((c) => c.item === i.item).map(key)) || 'no such item'}`);
  const all = await events(w);
  const copy = await copyRecord(w);
  const r = await Replica.launch({ fixture: copy.file, env: w.env, ...(plant ? { plant } : {}) });
  const rows = listRows(await r.see());
  await r.stop();
  for (const a of openAsks(all)) {
    const item = itemOf(a);
    if (!item) continue;
    if (!rows.includes(handleOf(a))) failures.push(`${item}: its task ${handleOf(a)} has no row in Needs you`);
    if (!cli.some((i) => i.item === item && (i.level === 'fail' || i.level === 'warn'))) failures.push(`${item}: Needs you has a row for it, and deep doctor doesn't read it failing`);
  }
  return { failures: [...new Set(failures)], names: [...new Set([...cli, ...hub].map((i) => i.item))] };
}

function refusedFor(caller: string, reply: Line | undefined, names: string[], also?: RegExp): string[] {
  const answer = (Array.isArray(reply?.lines) ? (reply!.lines as Line[]) : []).find((l) => l.id === 'fix');
  if (!answer) return [`${caller}: no answer to ${SURFACE.fix.method}: ${said(reply)}`];
  if (!answer.error) return [`${caller}: ${SURFACE.fix.method} wasn't refused: ${said(answer)}`];
  const text = JSON.stringify(answer.error);
  const failures = names.some((n) => text.includes(n)) ? [] : [`${caller}: the refusal doesn't name the caller (${names.join(' or ')}): ${said(answer.error)}`];
  if (also && !also.test(text)) failures.push(`${caller}: the refusal doesn't say the call came over MCP: ${said(answer.error)}`);
  return failures;
}

let sameClean: Promise<{ failures: string[]; names: string[] }> | undefined;

describe(`#1531 AC3 ${ID.stopsNothing}`, () => {
  it(`${ID.stopsNothing} an item that stops nothing, a status line of your own, raises no task, while the hook entries taken out raise one`, async () => {
    const { w, task } = await withTask();
    const status = itemNamed(await doctor(w), 'claude.statusline');
    if (status?.level !== 'warn') blocked(`deep doctor doesn't read claude.statusline as a warning in this world: ${said(status)}`);
    await waitFor(async () => (await hubItems(w))?.some((i) => i.item === 'claude.statusline' && i.level === 'warn'), MINUTE, 1000);
    await settled(async () => asks(await events(w)).map(handleOf), MINUTE);
    const all = await events(w);
    const raised = [...tasksFor(all, 'claude.statusline'), ...asks(all).filter((a) => a.id !== task.id && /status ?line/i.test(askText(a)))];
    expect(raised.map((a) => `${handleOf(a)} "${askText(a)}"`), `claude.statusline stops nothing, yet a task was raised for it beside ${handleOf(task)}`).toEqual([]);
  }, 60 * MINUTE);
});

describe(`#1531 AC4 ${ID.caller}`, () => {
  it(`${ID.caller} a fix asked for from an agent's process or over its MCP connection is refused, naming the caller, and fixes nothing`, async () => {
    const { w, task } = await withTask();
    const agent = AgentProcess.start(w);
    const s = await sessionOf(w, agent);
    const names = [s.id, sessionHandle(s)];
    const params = { ask: handleOf(task) };
    const failures = [
      ...refusedFor(`an agent's process (session ${s.id})`, await agent.call(w, 'app', SURFACE.fix.method, params), names),
      ...refusedFor(`an MCP call (session ${s.id})`, await agent.call(w, 'mcp', SURFACE.fix.method, params), names, /mcp/i),
    ];
    await agent.stop();
    await settled(async () => { const all = await events(w); return [fixesOf(all, handleOf(task)).map((f) => f.id), closingOf(all, handleOf(task))?.id]; }, MINUTE);
    const all = await events(w);
    if (fixesOf(all, handleOf(task)).length) failures.push(`a fix ran for ${handleOf(task)}: ${said(fixesOf(all, handleOf(task)).map((f) => f.data))}`);
    if (closingOf(all, handleOf(task))) failures.push(`${handleOf(task)} closed after the refused calls`);
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);
});

describe(`#1531 AC6 ${ID.sameItems}`, () => {
  it(`${ID.sameItems} deep doctor and the app show the same items for one fixture state`, async () => {
    const { failures } = await (sameClean ??= sharedWorld().then((b) => sameItems(b)));
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.sameItems} a planted hub with a second list of items (${PLANT.secondItemList}) fails, naming the item`, async () => {
    const clean = await (sameClean ??= sharedWorld().then((b) => sameItems(b)));
    expect(clean.failures, `the clean run already fails, so the plant can't be told from it: ${clean.failures.join('\n')}`).toEqual([]);
    const planted = await sameItems(await brokenWorld(PLANT.secondItemList));
    const caught = planted.failures.filter((f) => planted.names.some((n) => f.startsWith(`${n}:`)));
    expect(caught, `the second list wasn't caught naming an item: ${planted.failures.join('\n')}`).not.toEqual([]);
  }, 90 * MINUTE);
});
