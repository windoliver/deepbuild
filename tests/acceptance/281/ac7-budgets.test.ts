import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, REPO, TIMEOUT, copyOf, isObject, none, show, useBuilds, useCertificate, useChildren, useTemp, type JsonObject } from '../549/helpers.ts';
import { timingProblem } from '../280/helpers.ts';
import { DOC, RATE, paddle, programs, rally } from './fixtures.ts';
import { AC, DEFAULT_FRAMES_PER_S, DEFAULT_FRAME_BYTES, client, freshMatch, inconclusive, joinAnswer, median, showAndCall, startRelay, useClients, useRelayBins, useRelays } from './helpers.ts';
import { budgetsText, budgetsTextAt } from '../../../scripts/budget-tasks.mjs';

const builds = useBuilds({ show: [FULL] });
const bin = useRelayBins();
const certs = useCertificate();
const temp = useTemp();
useChildren();
useRelays();
useClients();

const ID = AC[7].split(' ')[1]!;
const EIGHT = 8;
const EIGHT_STEPS = 600;
const ROUND_TRIPS = 21;

const gitEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
function mergeBaseBudgets(): JsonObject {
  const git = (...args: string[]): string => execFileSync('git', args, { cwd: REPO, encoding: 'utf8', env: gitEnv(), maxBuffer: 64 * 1024 * 1024 }).trim();
  return JSON.parse(budgetsTextAt(REPO, git('merge-base', 'HEAD', 'origin/main'))) as JsonObject;
}
interface Bench { validateBudgets: (current: unknown, base: unknown) => unknown }
const READINGS: [string, RegExp][] = [
  ['a refusal reaching the Join prompt within one round trip to the relay', /refus/i],
  ['the overlay\'s per-frame cost under the eight-copy match', /overlay/i],
  ['the shipped relay\'s limits\' per-frame cost under the eight-copy match', /limits?\b/i],
  ['the eight-copy match\'s highest frames a second', /frames a second|frames_per_s/i],
  ['the eight-copy match\'s largest frame', /largest frame|frame_bytes/i],
];

describe(`${AC[7]} the Join details' budgets and readings, on the reference Mac, compared with the merge base`, () => {
  it(`${AC[7]} benchmarks/budgets.json records the refusal's round trip, the overlay's and the relay's limits' per-frame costs and the eight-copy match's highest frames a second and largest frame, in tasks naming this criterion, so the budget window measures them against the merge base`, async () => {
    const b = (await import(join(REPO, 'scripts', 'benchmark.mjs'))) as Bench;
    const budgets = JSON.parse(budgetsText(join(REPO, 'benchmarks', 'budgets.json'))) as JsonObject;
    expect(() => b.validateBudgets(budgets, mergeBaseBudgets()), 'the lane accepts benchmarks/budgets.json against the merge base\'s').not.toThrow();
    const tasks = (Array.isArray(budgets['tasks']) ? budgets['tasks'] : []).filter(isObject).filter((t) => Array.isArray(t['criteria']) && t['criteria'].includes(ID));
    const f: string[] = [];
    if (!tasks.length) f.push(`AC7: no task of benchmarks/budgets.json names ${ID} in its criteria`);
    for (const t of tasks) {
      const cmd = Array.isArray(t['command']) ? t['command'].map(String) : [];
      if (cmd[0] !== 'node' || !cmd[1] || !existsSync(join(REPO, cmd[1]))) f.push(`AC7: task ${String(t['id'])} doesn't run a node benchmark in this checkout: ${show(cmd)}`);
    }
    const text = (t: JsonObject): string => `${String(t['id'])} ${JSON.stringify(t['command'])} ${String(t['initialReason'] ?? '')}`;
    for (const [what, word] of READINGS) if (!tasks.some((t) => word.test(text(t)))) f.push(`AC7: no task naming ${ID} records ${what}`);
    none(f, 'the budget window records the criterion\'s readings against the merge base');
  }, TIMEOUT);

  it(`${AC[7]} on the reference Mac: one round trip to the shipped relay for a refusal, and the eight-copy match's highest frames a second and largest frame beside the limits' defaults, taken as readings`, async () => {
    const relay = await startRelay(bin('deep-relay'), certs());
    const trips: number[] = [];
    for (let i = 0; i < ROUND_TRIPS; i++) {
      const c = await client(relay.host, certs().ca);
      const from = performance.now();
      const answer = await joinAnswer(c, freshMatch(), 2, false);
      const took = performance.now() - from;
      trips.push(took);
      expect(answer?.['refused'], 'the shipped relay refuses a join with open false to a match it doesn\'t hold in its one answer').toBe('unknown');
      c.destroy();
    }
    const what = 'AC7 the eight-copy match';
    const reply = await showAndCall(builds.show(), temp(), what, {
      document: paddle(DOC.eight, { players: EIGHT }), programs: programs(),
      call: { call: 'match', steps: EIGHT_STEPS, plays: rally(EIGHT, EIGHT_STEPS) as unknown as JsonObject, relay: { seed: 281, log: true } },
    });
    const ran = (Array.isArray(reply['copies']) ? reply['copies'] : []).map((c, i) => copyOf(c, `${what}: copies[${i}]`).ran);
    expect(ran, `${what}: eight copies each run ${EIGHT_STEPS} match steps`).toEqual(Array.from({ length: EIGHT }, () => EIGHT_STEPS));
    const log = (isObject(reply['relay']) && Array.isArray(reply['relay']['log']) ? reply['relay']['log'] : []).filter(isObject);
    const frames = new Map<string, { player: number; second: number; bytes: number }>();
    for (const r of log) frames.set(`${String(r['player'])}:${String(r['at'])}:${String(r['first'])}:${String(r['count'])}`, { player: Number(r['player']), second: Math.floor(Number(r['at'])), bytes: String(r['bytes']).length / 2 });
    const perSecond = new Map<string, number>();
    for (const fr of frames.values()) perSecond.set(`${fr.player}:${fr.second}`, (perSecond.get(`${fr.player}:${fr.second}`) ?? 0) + 1);
    const highest = Math.max(0, ...perSecond.values());
    const largest = Math.max(0, ...[...frames.values()].map((fr) => fr.bytes));
    const readings = { refusal_round_trip_ms: Math.round(median(trips) * 100) / 100, eight_copy_highest_frames_per_s: highest, eight_copy_largest_frame_bytes: largest, defaults: { frames_per_s: DEFAULT_FRAMES_PER_S, frame_bytes: DEFAULT_FRAME_BYTES } };
    console.log(`${AC[7]} readings: ${JSON.stringify(readings)}`);
    expect(highest, `${what}: its copies send at least a frame a match step`).toBeGreaterThanOrEqual(RATE);
    expect(highest, `${what}: its highest frames a second stay within the default limit`).toBeLessThanOrEqual(DEFAULT_FRAMES_PER_S);
    expect(largest, `${what}: its largest frame stays within the default limit`).toBeLessThanOrEqual(DEFAULT_FRAME_BYTES);
    const problem = timingProblem();
    if (problem) inconclusive(`AC7: readings ${JSON.stringify(readings)} taken, but a budget counts only on a reference Mac at rest (${problem})`);
  }, TIMEOUT);
});
