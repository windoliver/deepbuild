import { describe, expect, it } from 'vitest';
import {
  ABOUT, TIMEOUT, WEB_RUNNER, arr, bakeOf, blocked, inChrome, isObject, logicBin, obj, onHost, onLinux, prebuild, show, str, type Bake, type JsonObject,
} from '../190/helpers.ts';
import { AC, behave, firstDifference, linkOf, moduleOf, offsets, piece, type Use } from './helpers.ts';
import { ANSWER, treeProgram, treeWrites } from './programs.ts';
import { FORTY_FLAGS, fortyNodeTree } from './trees.ts';

prebuild(() => { logicBin(); });

const STEPS = 3600, AGENTS = 64, ID = 'crowd';

function crowd(use: Use): JsonObject {
  const t = fortyNodeTree();
  expect(t.nodes.length, 'the crowd\'s tree has 40 nodes').toBe(40);
  const writes = treeWrites(AGENTS);
  const answers = Array<number>(32).fill(ANSWER.running).map((a, i) => (i < 19 ? ANSWER.hashed : a));
  const program = treeProgram({ agents: AGENTS, rate: 60, treeLength: t.bytes.length, events: [], hashedFlags: (1 << FORTY_FLAGS) - 1, answers }, moduleOf(use), offsets(writes));
  return piece({ [ID]: { program, writes, links: [linkOf(use)], assets: [t.bytes] } }, behave().assets);
}
const bake = (p: JsonObject, restores: { from: number; steps: number }[] = []): JsonObject =>
  ({ call: 'bake', piece: p, track: [], steps: STEPS, arrays: [], ...(restores.length ? { restores } : {}) });
const webBake = (p: JsonObject, restores: { from: number; steps: number }[]): JsonObject =>
  ({ call: 'web_plan', piece: p, track: [], steps: STEPS, arrays: [], restores });

interface Line { hashes: string[]; checkpoints: string[] }
const lineOf = (steps: JsonObject[], checkpoints: JsonObject[]): Line => ({
  hashes: steps.map((s) => `${String(s['step'])} ${String(obj(obj(s['items'], 'items')[ID], ID)['hash'])}`),
  checkpoints: checkpoints.map((c) => `${String(c['step'])} ${String(c['deep_hash'])}`),
});
interface Run { straight: Line; restores: Map<number, Line> }
function runOf(b: Bake): Run {
  const straight = lineOf(b.raw['steps'] as JsonObject[], ((b.raw['checkpoints'] as JsonObject)[ID] ?? []) as JsonObject[]);
  const restores = new Map<number, Line>();
  for (const r of arr(b.raw['restores'] ?? [], 'restores').filter(isObject)) {
    restores.set(Number(r['from']), lineOf(arr(r['steps'], 'restore.steps').filter(isObject), arr(obj(r['checkpoints'], 'restore.checkpoints')[ID] ?? [], 'restore.checkpoints').filter(isObject)));
  }
  return { straight, restores };
}
function restoreMisses(run: Run, froms: number[]): string[] {
  const out: string[] = [];
  const hs = new Map(run.straight.hashes.map((l) => [l.split(' ')[0]!, l]));
  for (const from of froms) {
    const r = run.restores.get(from);
    if (!r) { out.push(`no restore from checkpoint ${from}`); continue; }
    const later = run.straight.checkpoints.filter((l) => Number(l.split(' ')[0]) > from);
    const theirs = r.checkpoints.filter((l) => Number(l.split(' ')[0]) > from);
    if (JSON.stringify(theirs) !== JSON.stringify(later)) out.push(`restored from ${from}: checkpoints ${JSON.stringify(theirs.slice(0, 3))}… differ from the straight run's ${JSON.stringify(later.slice(0, 3))}…`);
    const bad = r.hashes.find((l) => hs.get(l.split(' ')[0]!) !== l);
    if (bad) out.push(`restored from ${from}: step hash ${bad} differs from the straight run's ${hs.get(bad.split(' ')[0]!)}`);
    if (r.hashes.length !== STEPS - from) out.push(`restored from ${from}: ran ${r.hashes.length} steps, not ${STEPS - from}`);
  }
  return out;
}

let mine: { run: Run; froms: number[]; p: JsonObject } | undefined;
function onThisMachine(): { run: Run; froms: number[]; p: JsonObject } {
  if (mine) return mine;
  const p = crowd('tree');
  const straight = runOf(bakeOf(onHost([bake(p)])[0]!, 'the crowd, straight'));
  const froms = straight.straight.checkpoints.map((l) => Number(l.split(' ')[0])).filter((c) => c < STEPS);
  expect(froms.length, `the straight run takes checkpoints: ${show(straight.straight.checkpoints.slice(0, 4))}`).toBeGreaterThan(1);
  const run = runOf(bakeOf(onHost([bake(p, froms.map((from) => ({ from, steps: STEPS - from })))])[0]!, 'the crowd, restored'));
  mine = { run, froms, p };
  return mine;
}

describe(`${AC[3]} 64 agents on one 40-node tree give the same full-state hashes restored from each checkpoint and on three hosts, and a library that visits agents in hash-map order fails`, () => {
  it(`${AC[3]} on this machine, 3,600 steps restored from each checkpoint and run on give the straight run's full-state and step hashes`, () => {
    const { run, froms } = onThisMachine();
    expect(run.straight.hashes.length, 'the straight run steps 3,600 times').toBe(STEPS);
    expect(restoreMisses(run, froms), 'every restore lands on the straight run\'s hashes').toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} Linux x86_64 and headless Chrome give this machine's full-state hashes, straight and restored from each checkpoint`, async () => {
    const { run, froms, p } = onThisMachine();
    const restores = froms.map((from) => ({ from, steps: STEPS - from }));
    const there = onLinux([ABOUT, bake(p, restores)]);
    expect(there[0]!['os'], 'the container\'s deep-logic runs on Linux').toBe('linux');
    const linux = runOf(bakeOf(there[1]!, 'the crowd on Linux x86_64'));
    expect(linux.straight, 'Linux x86_64 gives every step hash and checkpoint of this machine').toEqual(run.straight);
    expect(restoreMisses(linux, froms), 'Linux x86_64\'s restores land on its straight run').toEqual([]);
    const here = onHost([ABOUT, WEB_RUNNER, webBake(p, restores)]);
    expect(here[2]!['ok'], `web_plan gave the piece's request: ${show(here[2])}`).toBe(true);
    const chrome = await inChrome(str(here[1]!['source'], 'web_runner.source'), [here[2]!['request']!]);
    expect(chrome.userAgent, 'the page ran in headless Chrome').toMatch(/HeadlessChrome|Chrome/);
    const web = runOf(bakeOf(obj(chrome.replies[0], 'the crowd in Chrome'), 'the crowd in headless Chrome', true));
    expect(web.straight, 'headless Chrome gives every step hash and checkpoint of this machine').toEqual(run.straight);
    expect(restoreMisses(web, froms), 'headless Chrome\'s restores land on its straight run').toEqual([]);
    if (here[0]!['os'] !== 'macos' || here[0]!['arch'] !== 'aarch64') blocked(`the criterion's macOS arm64 host hasn't run: this machine is ${String(here[0]!['os'])}/${String(here[0]!['arch'])}`);
  }, TIMEOUT);

  it(`${AC[3]} a planted library that visits agents in hash-map order fails, naming the first step that differs`, () => {
    const { run } = onThisMachine();
    const planted = runOf(bakeOf(onHost([bake(crowd('order'))])[0]!, 'the crowd on the planted library'));
    const k = firstDifference(planted.straight.hashes, run.straight.hashes);
    expect(k, 'the planted library\'s hashes differ from ID order\'s at some step').toBeGreaterThanOrEqual(0);
    expect(planted.straight.hashes[k], `the first step that differs is step ${k}`).toMatch(new RegExp(`^${k} `));
  }, TIMEOUT);
});
