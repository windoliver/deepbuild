import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { allEvents, cleanup, codexHook, hubWithSetup, makeHome, ofSession, parseObject, REPO, rowOf, stopHub, type Home, type Hub, type Line, type Thread } from '../39/helpers.ts';

afterEach(cleanup, 60_000);

const AC = '#2137.24cd3160';
const VERSION = '0.166.0-alpha.5.1';
const GOAL_SESSION = join(REPO, 'adapters/corpus/codex', VERSION, 'goal');
const PAST_THE_LOOP_FACTS = /past the loop facts/i;
const GOAL_READ_AS_ACTIVE = /goal[^"]*active/i;

function readJson(path: string): Line {
  return JSON.parse(readFileSync(join(REPO, path), 'utf8')) as Line;
}
const sorted = (versions: unknown): unknown => (Array.isArray(versions) ? [...versions].sort() : versions);

function recordedHookPayloads(): Line[] {
  return readFileSync(join(GOAL_SESSION, 'events.jsonl'), 'utf8').split('\n').flatMap((line) => {
    const entry = parseObject(line);
    return entry ? [entry.payload as Line] : [];
  });
}
function recordedRolloutLines(): string[] {
  return readFileSync(join(GOAL_SESSION, 'transcript.jsonl'), 'utf8').trimEnd().split('\n');
}
function writeRolloutThroughTurn(transcript: string, rollout: readonly string[], turn: string): void {
  const last = turn ? rollout.findLastIndex((line) => line.includes(turn)) : -1;
  writeFileSync(transcript, `${rollout.slice(0, Math.max(last, 0) + 1).join('\n')}\n`);
}
async function whatTheHubHoldsOfTheSession(hub: Hub, session: string): Promise<string> {
  const events = await allEvents(hub);
  const readings = ofSession(events, session, 'session.reading').map((e) => e.data.reading as unknown);
  const stop = ofSession(events, session, 'agent.stop').at(-1)?.data ?? {};
  return JSON.stringify({ readings, row: await rowOf(hub, session), stop });
}
async function replayGoalSession(h: Home, hub: Hub): Promise<string[]> {
  const payloads = recordedHookPayloads();
  const rollout = recordedRolloutLines();
  const session = String(payloads[0]!.session_id);
  const cwd = join(h.tmp, 'goal');
  mkdirSync(cwd, { recursive: true });
  const thread: Thread = { id: session, cwd, transcript: join(h.codexHome, 'sessions', 'rollout-goal.jsonl'), turn: '', version: VERSION };
  const atEachStop: string[] = [];
  for (const recorded of payloads) {
    const { session_id: _session, transcript_path: _transcript, cwd: _cwd, hook_event_name: event, ...rest } = recorded;
    thread.turn = String(recorded.turn_id ?? '');
    writeRolloutThroughTurn(thread.transcript, rollout, thread.turn);
    await codexHook(h, thread, String(event), rest);
    if (event === 'Stop') atEachStop.push(await whatTheHubHoldsOfTheSession(hub, session));
  }
  return atEachStop;
}

describe(`${AC} the loop facts cover every Codex version the adapter facts cover`, () => {
  it(`${AC} agents.codex.versions in adapters/loops.facts.json equals versions in adapters/codex.facts.json`, () => {
    const loops = (readJson('adapters/loops.facts.json').agents as Line).codex.versions as unknown;
    const adapter = readJson('adapters/codex.facts.json').versions as unknown;
    expect(Array.isArray(adapter) && adapter.length > 0, 'codex.facts.json lists its versions').toBe(true);
    expect(sorted(loops), 'the loop facts list the Codex versions the adapter facts list').toEqual(sorted(adapter));
  });

  it(`${AC} the corpus's ${VERSION} goal session replayed through the hub reads at each Stop as its goal, active, never as past the loop facts`, async () => {
    const h = makeHome({ version: VERSION });
    const hub = await hubWithSetup(h);
    try {
      const atEachStop = await replayGoalSession(h, hub);
      expect(
        { stops: atEachStop.length, pastTheLoopFacts: atEachStop.map((held) => PAST_THE_LOOP_FACTS.test(held)), goalReadAsActive: atEachStop.map((held) => GOAL_READ_AS_ACTIVE.test(held)) },
        `what the hub holds of the session at its last Stop: ${(atEachStop.at(-1) ?? '').replaceAll(h.home, '~').slice(0, 1500)}`,
      ).toEqual({ stops: 3, pastTheLoopFacts: [false, false, false], goalReadAsActive: [true, true, true] });
    } finally {
      await stopHub(hub);
    }
  }, 240_000);
});
