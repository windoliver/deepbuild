import { describe, expect, it } from 'vitest';
import { ABOUT, TIMEOUT, WEB_RUNNER, arr, blocked, inChrome, int, logicBin, obj, onHost, onLinux, prebuild, show, str, type JsonObject, type JsonValue } from '../190/helpers.ts';
import { ITEM, PLANTS, baked, column, firstStepThatDiffers, lifePiece, type Use } from './helpers.ts';
import { CROWD, crowdLevel, gameHourStep } from './levels.ts';

prebuild(() => { logicBin(); });

const RATE = 60;
const STEPS = gameHourStep(48, RATE);
const EVERY = gameHourStep(12, RATE);
const RING = 256 * 1024 * 1024;
const CHECKPOINTS = Array.from({ length: STEPS / EVERY + 1 }, (_, i) => i * EVERY);
const FROM = CHECKPOINTS.filter((c) => c < STEPS);
const restores = (): JsonValue => FROM.map((from) => ({ from, steps: STEPS - from }));

const crowd = (use: Use, quiet = false): JsonObject => lifePiece({ level: crowdLevel(), rate: RATE, use, drive: { seeded: true, quiet }, extra: { checkpoint: { every: EVERY, budget: RING } } });
const bake = (p: JsonObject, arrays: string[], withRestores: boolean): JsonObject =>
  ({ call: 'bake', piece: p, track: [], steps: STEPS, arrays: arrays.map((a) => `${ITEM}.${a}`), ...(withRestores ? { restores: restores() } : {}) });
const SHORT = gameHourStep(1, RATE);
const stampBake = (p: JsonObject, steps: number): JsonObject => ({ call: 'bake', piece: p, track: [], steps, arrays: [`${ITEM}.ret`, `${ITEM}.stamp`] });
const plan = (p: JsonObject): JsonObject => ({ call: 'web_plan', piece: p, track: [], steps: STEPS, restores: restores() });

interface Hashes { steps: string[]; checkpoints: string[] }
interface Run { straight: Hashes; restored: Record<number, Hashes> }
const stepsOf = (v: JsonValue | undefined, what: string): string[] => arr(v, what).map((s, i) => {
  const o = obj(s, `${what}[${i}]`);
  return `${int(o['step'], `${what}[${i}].step`)} ${String(obj(obj(o['items'], `${what}[${i}].items`)[ITEM], `${what}[${i}].items.${ITEM}`)['hash'])}`;
});
const checkpointsOf = (v: JsonValue | undefined, what: string): string[] => arr(obj(v ?? {}, what)[ITEM] ?? [], `${what}.${ITEM}`).map((c, i) => {
  const o = obj(c, `${what}.${ITEM}[${i}]`);
  return `${int(o['step'], `${what}.${ITEM}[${i}].step`)} ${str(o['deep_hash'], `${what}.${ITEM}[${i}].deep_hash`)}`;
});
function runOf(reply: JsonObject | undefined, what: string, web: boolean): Run {
  baked(reply, STEPS, what, web);
  const restored: Record<number, Hashes> = {};
  for (const [i, r] of arr(reply!['restores'] ?? [], `${what}.restores`).entries()) {
    const o = obj(r, `${what}.restores[${i}]`);
    restored[int(o['from'], `${what}.restores[${i}].from`)] = { steps: stepsOf(o['steps'], `${what}.restores[${i}].steps`), checkpoints: checkpointsOf(o['checkpoints'], `${what}.restores[${i}].checkpoints`) };
  }
  return { straight: { steps: stepsOf(reply!['steps'], `${what}.steps`), checkpoints: checkpointsOf(reply!['checkpoints'], `${what}.checkpoints`) }, restored };
}
const stepOf = (l: string): number => Number(l.split(' ')[0]);
function restoreMisses(run: Run, host: string): string[] {
  const out: string[] = [];
  const marks = run.straight.checkpoints.map(stepOf);
  if (JSON.stringify(marks) !== JSON.stringify(CHECKPOINTS)) out.push(`${host}: the straight run's checkpoints are at ${JSON.stringify(marks)}, not every ${EVERY} steps from 0 to ${STEPS}`);
  for (const c of FROM) {
    const r = run.restored[c];
    if (!r) { out.push(`${host}: no restore from checkpoint ${c}`); continue; }
    const cp = firstStepThatDiffers(run.straight.checkpoints.filter((l) => stepOf(l) >= c), r.checkpoints);
    if (cp !== null) out.push(`${host}: restored from ${c}, the full-state hash first differs at checkpoint ${cp}`);
    const st = firstStepThatDiffers(run.straight.steps.filter((l) => stepOf(l) >= c), r.steps);
    if (st !== null) out.push(`${host}: restored from ${c}, the step hash first differs at step ${st}`);
  }
  return out;
}
function hostMisses(mine: Run, theirs: Run, host: string): string[] {
  const out: string[] = [];
  const cp = firstStepThatDiffers(mine.straight.checkpoints, theirs.straight.checkpoints);
  if (cp !== null) out.push(`${host}: the full-state hash first differs at checkpoint ${cp}`);
  const st = firstStepThatDiffers(mine.straight.steps, theirs.straight.steps);
  if (st !== null) out.push(`${host}: the step hash first differs at step ${st}`);
  return out;
}
function firstOutOfIdOrder(stamps: number[][]): number | null {
  for (let k = 0; k < stamps.length; k++) {
    const s = stamps[k]!;
    if (s.some((x, u) => x !== s[0]! + u)) return k;
    if (k > 0 && s[0]! !== stamps[k - 1]![0]! + CROWD.units) return k;
  }
  return null;
}

describe('#6005.1c9ad296 256 units over 2 game days give the same full-state hashes restored from each checkpoint and on three hosts, and a library that visits units in hash-map order fails', () => {
  it('#6005.1c9ad296 256 units over 2 game days at 60 Hz, restored from each checkpoint, give the straight run\'s full-state hashes on macOS arm64, Linux x86_64 and headless Chrome', async () => {
    const p = crowd('ref', true);
    const here = onHost([ABOUT, bake(p, ['ret', 'visited'], true), WEB_RUNNER, plan(p)]);
    const mine = runOf(here[1], 'the crowd on this machine', false);
    expect(restoreMisses(mine, 'this machine'), 'every restore lands on the straight run\'s hashes from its checkpoint on').toEqual([]);

    expect(here[3]!['ok'], `web_plan gives the crowd's request: ${show(here[3])}`).toBe(true);
    const chrome = await inChrome(str(here[2]!['source'], 'web_runner.source'), [here[3]!['request']!], 3_600_000);
    expect(chrome.userAgent, 'the page ran in headless Chrome').toMatch(/HeadlessChrome|Chrome/);
    const web = runOf(obj(chrome.replies[0], 'the crowd in Chrome'), 'the crowd in headless Chrome', true);
    expect([...hostMisses(mine, web, 'headless Chrome'), ...restoreMisses(web, 'headless Chrome')], 'headless Chrome hashes as this machine does, straight and restored').toEqual([]);

    const there = onLinux([ABOUT, bake(p, ['ret', 'visited'], true)]);
    expect([there[0]!['os'], there[0]!['arch']], 'the container\'s deep-logic runs on Linux x86_64').toEqual(['linux', 'x86_64']);
    const linux = runOf(there[1], 'the crowd on Linux x86_64', false);
    expect([...hostMisses(mine, linux, 'Linux x86_64'), ...restoreMisses(linux, 'Linux x86_64')], 'Linux x86_64 hashes as this machine does, straight and restored').toEqual([]);

    if (here[0]!['os'] !== 'macos' || here[0]!['arch'] !== 'aarch64') blocked(`the criterion's macOS arm64 host hasn't run: this machine is ${String(here[0]!['os'])}/${String(here[0]!['arch'])}`);
  }, TIMEOUT);

  it('#6005.1c9ad296 a planted library that visits units in hash-map order fails, naming the first step that differs', () => {
    const [right, planted] = onHost([bake(crowd('ref'), ['ret'], false), bake(crowd('order'), ['ret'], false)]);
    const reference = runOf(right, 'the crowd on life.ref', false);
    const twin = runOf(planted, 'the crowd on life_hash_order', false);
    const differs = firstStepThatDiffers(reference.straight.steps, twin.straight.steps);
    const verdict = differs === null ? 'PASS' : `FAIL: ${PLANTS.order} first differs from ID order at step ${differs}`;
    expect(verdict, 'the comparison that passes life.ref fails the planted library, naming a step').toMatch(/^FAIL: life_hash_order first differs from ID order at step \d+$/);
    const span = Math.min(STEPS, differs! + 2);
    const [refStamps, twinStamps] = onHost([stampBake(crowd('ref'), SHORT), stampBake(crowd('order'), span)]);
    expect(firstOutOfIdOrder(column(baked(refStamps, SHORT, 'life.ref\'s visit stamps'), 'stamp')), `life.ref visits each unit once a step in ID order through step ${SHORT - 1}`).toBeNull();
    expect(differs, 'the step it names is the first whose visit order is not ID order').toBe(firstOutOfIdOrder(column(baked(twinStamps, span, 'life_hash_order\'s visit stamps'), 'stamp')));
    const after = reference.straight.checkpoints.find((l) => stepOf(l) > differs!);
    expect(twin.straight.checkpoints.includes(after!), `its full-state hash differs at the first checkpoint after step ${String(differs)}`).toBe(false);
  }, TIMEOUT);
});
