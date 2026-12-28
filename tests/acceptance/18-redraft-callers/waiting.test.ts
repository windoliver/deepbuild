import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { result } from '../16/helpers.ts';
import {
  allEvents, cleanup, control, corpusSet, eventsOf, freshCwd, hubWithClock, makeHome, needBuilds, rebase, sessionRows, shown, sleep, StandIn, stopHub, writeUserSettings,
  type Conn, type Ev, type Hub, type Line, type Rebased,
} from './helpers.ts';

const STEP_MS = 30_000;
const BOUND_MS = 31 * 60_000;

let home = '';
let hub: Hub | undefined;
let conn: Conn | undefined;
const agents: StandIn[] = [];
let picker: Rebased | undefined;
let pickerCommand: Rebased | undefined;
let trust: Rebased | undefined;
let events: Ev[] = [];
let rows: Line[] = [];
let stepped = 0;

function toReviewer(value: unknown): void {
  if (Array.isArray(value)) for (const v of value) toReviewer(v);
  else if (value && typeof value === 'object') {
    const o = value as Line;
    if (o.subagent_type === 'general-purpose') o.subagent_type = 'reviewer';
    for (const v of Object.values(o)) toReviewer(v);
  }
}

function modelCommandLines(set: Rebased): string[] {
  const caveat = set.lines.find((l) => l.includes('<local-command-caveat>'));
  const named = set.lines.find((l) => l.includes('<command-name>/exit</command-name>'));
  if (!caveat || !named) throw Error('BLOCKED: the corpus set tools no longer holds a local command\'s caveat and command-name entries');
  const entry = JSON.parse(named) as Line;
  entry.message.content = String(entry.message.content).replace('<command-name>/exit</command-name>', '<command-name>/model</command-name>').replace('<command-message>exit</command-message>', '<command-message>model</command-message>');
  return [caveat, JSON.stringify(entry)];
}

const attentions = (all: readonly Ev[], id: string): string[] => eventsOf(all, id).filter((e) => e.kind === 'session.attention').map((e) => String(e.data.state));
const readsUnknown = (all: readonly Ev[], id: string): boolean => attentions(all, id).at(-1) === 'unknown';

beforeAll(async () => {
  needBuilds();
  home = makeHome();
  writeUserSettings(home);
  hub = await hubWithClock(home, Date.now());
  conn = await control(hub);

  picker = rebase(corpusSet('tools'), home, freshCwd('picker'));
  const p = StandIn.start(home, picker.cwd, 'picker');
  agents.push(p);
  const pickerLines: Record<number, number[]> = { 1: [0], 2: [1], 3: [2] };
  for (let i = 0; i <= 3; i++) {
    const lines = (pickerLines[i] ?? []).map((at) => picker!.lines[at]!);
    if (lines.length) await p.append(picker.transcript, lines);
    await p.hook(String(picker.payloads[i]!.hook_event_name), picker.payloads[i]!);
  }

  pickerCommand = rebase(corpusSet('tools'), home, freshCwd('picker-command'));
  const pc = StandIn.start(home, pickerCommand.cwd, 'picker-command');
  agents.push(pc);
  for (let i = 0; i <= 3; i++) {
    const lines = (pickerLines[i] ?? []).map((at) => pickerCommand!.lines[at]!);
    if (lines.length) await pc.append(pickerCommand.transcript, lines);
    await pc.hook(String(pickerCommand.payloads[i]!.hook_event_name), pickerCommand.payloads[i]!);
  }
  await pc.append(pickerCommand.transcript, modelCommandLines(pickerCommand));

  trust = rebase(corpusSet('subagent'), home, freshCwd('trust'));
  for (const payload of trust.payloads) toReviewer(payload);
  trust.lines = trust.lines.map((l) => { const entry = JSON.parse(l) as Line; toReviewer(entry); return JSON.stringify(entry); });
  if (trust.payloads[2]?.hook_event_name !== 'PreToolUse' || trust.payloads[2]?.tool_name !== 'Agent') throw Error(`BLOCKED: the corpus set subagent no longer starts its Agent call third: ${JSON.stringify(trust.payloads[2]).slice(0, 400)}`);
  const t = StandIn.start(home, trust.cwd, 'trust');
  agents.push(t);
  const trustLines: Record<number, number[]> = { 1: [0], 2: [1] };
  for (let i = 0; i <= 2; i++) {
    const lines = (trustLines[i] ?? []).map((at) => trust!.lines[at]!);
    if (lines.length) await t.append(trust.transcript, lines);
    await t.hook(String(trust.payloads[i]!.hook_event_name), trust.payloads[i]!);
  }

  const settled = async (): Promise<boolean> => {
    events = await allEvents(conn!);
    return readsUnknown(events, picker!.id) && readsUnknown(events, pickerCommand!.id) && readsUnknown(events, trust!.id);
  };
  for (stepped = 0; stepped < BOUND_MS && !(await settled()); stepped += STEP_MS) {
    result(await conn.call('test.clock', { advance_ms: STEP_MS }));
    for (const end = Date.now() + 1_000; Date.now() < end;) {
      if (await settled()) break;
      // deadline: paces the poll for the quiet reading a clock step brings due, at most 1 s of real time per step
      await sleep(50);
    }
  }
  events = await allEvents(conn);
  rows = await sessionRows(conn);
}, 300_000);

afterAll(async () => {
  for (const a of agents) await a.stop();
  conn?.close();
  if (hub) await stopHub(hub);
  await cleanup();
});

function judge(name: string, s: Rebased, agent: StandIn): void {
  const mine = eventsOf(events, s.id);
  expect(agent.alive, `the ${name} stand-in, the agent process of this session, exited before the reading`).toBe(true);
  expect(mine.some((e) => e.writer === 'hook'), `${name}: the hub recorded none of this session's hooks: ${shown(mine)}`).toBe(true);
  const stops = mine.filter((e) => e.kind === 'agent.stop');
  expect(stops.map((e) => e.kind), `${name}: a turn that never stopped has a stop: ${shown(stops)}`).toEqual([]);
  const states = attentions(events, s.id);
  expect(states, `${name}: its turn read finished: ${shown(mine)}`).not.toContain('finished');
  expect(states.at(-1), `${name}: after ${stepped / 60_000} minutes of hub time with no hook and no transcript entry, its attention reads ${String(states.at(-1))}, not unknown: ${shown(mine)}`).toBe('unknown');
  const row = rows.filter((r) => r.id === s.id);
  expect(row.map((r) => r.status), `${name}: its sessions.read row: ${JSON.stringify(row).slice(0, 2000)}`).toEqual(['unknown']);
}

describe('a turn left waiting on a prompt no hook reports', () => {
  test('#18.e660707f: a turn left on Claude Code\'s model picker opened by its key, which writes nothing, reads attention unknown, never finished', () => {
    judge('picker', picker!, agents[0]!);
  });
  test('#18.e660707f: a turn left on the model picker that /model opened, its command entry in the transcript with no output yet, reads attention unknown, never finished', () => {
    judge('picker-command', pickerCommand!, agents[1]!);
  });
  test('#18.e660707f: a turn left on the workspace trust dialog for its subagent\'s folder reads attention unknown, never finished', () => {
    judge('trust', trust!, agents[2]!);
  });
});
