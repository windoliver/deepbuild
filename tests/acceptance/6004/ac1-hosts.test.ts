import { describe, expect, it } from 'vitest';
import { ABOUT, TIMEOUT, WEB_RUNNER, arr, bakeOf, blocked, inChrome, logicBin, obj, onHost, onLinux, prebuild, show, str, type JsonObject, type JsonValue } from '../190/helpers.ts';
import { trustGraph } from './fixtures.ts';
import { AC, DRIVER, scriptPiece } from './helpers.ts';
import type { Act } from './programs.ts';

prebuild(() => { logicBin(); });

const STEPS = 600, EVERY = 60;
const MARKS = Array.from({ length: STEPS / EVERY + 1 }, (_, i) => i * EVERY);
const FROM = MARKS.filter((m) => m < STEPS);
const ACTS: Act[] = [
  { step: 0, do: 'talk', node: 0 }, { step: 70, do: 'advance' }, { step: 130, do: 'choose', i: 0 }, { step: 200, do: 'advance' }, { step: 310, do: 'choose', i: 2 }, { step: 430, do: 'advance' },
  ...Array.from({ length: 14 }, (_, i): Act => ({ step: 25 + 40 * i, do: 'situation', kind: 1, speaker: 1 })),
];
const piece = (): JsonObject => scriptPiece({ graph: trustGraph(), acts: ACTS, steps: STEPS, checkpoint: { every: EVERY, budget: 268_435_456 } });
const request = (call: string, p: JsonObject): JsonObject => ({ call, piece: p, track: [], steps: STEPS, restores: FROM.map((from) => ({ from, steps: STEPS - from })) });

interface Hashes { steps: string[]; checkpoints: string[] }
interface Run { straight: Hashes; restored: Hashes[] }
const hashes = (o: JsonObject, what: string): Hashes => ({
  steps: arr(o['steps'], `${what}.steps`).map((s) => obj(s, 'a step')).map((s) => `${String(s['step'])} ${String(obj(obj(s['items'], 'items')[DRIVER], DRIVER)['hash'])}`),
  checkpoints: arr(obj(o['checkpoints'], `${what}.checkpoints`)[DRIVER], `${what}.checkpoints.${DRIVER}`).map((c) => obj(c, 'a checkpoint')).map((c) => `${String(c['step'])} ${String(c['deep_hash'])}`),
});
function runOf(reply: JsonValue | undefined, what: string, web = false): Run {
  const r = obj(reply, what);
  expect(bakeOf(r, what, web).traps, `${what}: no trap`).toEqual([]);
  return { straight: hashes(r, what), restored: arr(r['restores'], `${what}.restores`).map((x, i) => hashes(obj(x, 'a restore'), `${what}.restores[${i}]`)) };
}
const stepOf = (line: string): number => Number(line.split(' ')[0]);
const after = (h: Hashes, from: number): Hashes => ({ steps: h.steps.filter((l) => stepOf(l) >= from), checkpoints: h.checkpoints.filter((l) => stepOf(l) > from) });
function restoresLand(run: Run, host: string): void {
  expect(run.straight.checkpoints.map(stepOf), `${host}: a checkpoint every ${EVERY} steps`).toEqual(MARKS);
  FROM.forEach((from, i) => expect(after(run.restored[i]!, from), `${host}: restored from ${from}, every hash is the straight run's`).toEqual(after(run.straight, from)));
}
let here: { run: Run; p: JsonObject } | undefined;
function onThisMac(): { run: Run; p: JsonObject } {
  if (here) return here;
  const p = piece();
  const [about, reply] = onHost([ABOUT, request('bake', p)]);
  if (about!['os'] !== 'macos' || about!['arch'] !== 'aarch64') blocked(`the criterion's macOS arm64 host: this machine is ${String(about!['os'])}/${String(about!['arch'])}`);
  here = { run: runOf(reply, 'the talk on macOS arm64'), p };
  return here;
}

describe(`${AC[1]} the 12-node fixture restored from each checkpoint gives a straight run's full-state hashes on three hosts`, () => {
  it(`${AC[1]} on macOS arm64 and in headless Chrome, with one set of hashes`, async () => {
    const { run, p } = onThisMac();
    restoresLand(run, 'macOS arm64');
    const [runner, plan] = onHost([WEB_RUNNER, request('web_plan', p)]);
    expect(plan!['ok'], `web_plan gives the piece's request: ${show(plan)}`).toBe(true);
    const chrome = await inChrome(str(runner!['source'], 'web_runner.source'), [plan!['request']!]);
    const web = runOf(chrome.replies[0], 'the talk in headless Chrome', true);
    restoresLand(web, 'headless Chrome');
    expect(web.straight, 'headless Chrome gives macOS arm64\'s hashes').toEqual(run.straight);
  }, TIMEOUT);

  it(`${AC[1]} on Linux x86_64, with macOS arm64's hashes`, () => {
    const { run, p } = onThisMac();
    const [about, reply] = onLinux([ABOUT, request('bake', p)]);
    expect([about!['os'], about!['arch']], 'the container\'s host').toEqual(['linux', 'x86_64']);
    const linux = runOf(reply, 'the talk on Linux x86_64');
    restoresLand(linux, 'Linux x86_64');
    expect(linux.straight, 'Linux x86_64 gives macOS arm64\'s hashes').toEqual(run.straight);
  }, TIMEOUT);
});
