import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  REPO, TIMEOUT, arr, atSeconds, blocked, criterion, entriesOf, isLook, isObject, none, num, obj, prebuild, referenceModels, runShow, show, str, useTemp,
  type JsonObject, type JsonValue,
} from './helpers.ts';
import { SHIM_GRANTS_UNADJUSTED, SHIM_LACKS_UNADJUSTED, lookBundle, openPlayer } from './web.ts';

const CRITERION = "The spike on the reference Mac records, for one physical sweep at a slow and a fast speed, the Game Controller framework's summed deltas and the accelerated ones, and stores its verdict by the 2% rule; a planted record whose sums differ by 5% yields no, after which macOS reads accelerated motion with `raw` false; in the web player in Chrome on the reference Mac a lock granted with `unadjustedMovement` marks its entries `raw`";
const AC = criterion(4, CRITERION);

prebuild('deep-show');
const temp = useTemp();

const RECORD = 'spikes/302/record.json';
const RULE = 'spikes/302/rule.mjs';
const SPEEDS = ['slow', 'fast'] as const;
const MACOS = 'input.macos';
const MOTIONS = Array.from({ length: 20 }, (_, k) => ({ t: atSeconds(1) + Math.round((k * atSeconds(1)) / 60), delta: [10, 0] }));
const UNBLOCK: Record<string, string> = {
  no_window_server: 'run where the session has a window server (a logged-in desktop session on the Mac)',
  not_permitted: 'grant the terminal that runs the suite Accessibility access, so the test can post mouse events',
};

type Pair = [number, number];
const pairOf = (v: JsonValue | undefined, what: string): Pair => {
  expect(Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number' && Number.isFinite(x)), `${what} is a summed delta [x, y] in px, got ${show(v ?? null)}`).toBe(true);
  return v as Pair;
};
const length = (p: Pair): number => Math.hypot(p[0], p[1]);
const byTwoPercent = (slow: Pair, fast: Pair): 'yes' | 'no' => {
  const [a, b] = [length(slow), length(fast)];
  return a > 0 && b > 0 && Math.abs(a - b) <= 0.02 * Math.max(a, b) ? 'yes' : 'no';
};
function record(slowGc: Pair, fastGc: Pair): JsonObject {
  return {
    issue: 302, date: '2026-12-06T12:00:00.000Z', base_commit: '0'.repeat(40),
    host: { model: 'Mac15,12', chip: 'Apple M3', os: 'macOS', os_build: '26.1 (25B78)' },
    sweeps: {
      slow: { seconds: 4, events: 480, game_controller: slowGc, accelerated: [612, 4] },
      fast: { seconds: 0.5, events: 60, game_controller: fastGc, accelerated: [1_830, -9] },
    },
    verdict: byTwoPercent(slowGc, fastGc),
  };
}
async function rule(): Promise<(r: JsonValue) => JsonValue> {
  const file = join(REPO, RULE);
  if (!existsSync(file)) expect.fail(`the spike's rule ${RULE} exists and exports verdict(record), the 2% rule the app's build reads (README: The spike's record)`);
  const m = (await import(pathToFileURL(file).href)) as { verdict?: (r: JsonValue) => JsonValue };
  expect(typeof m.verdict, `${RULE} exports verdict(record)`).toBe('function');
  return m.verdict!;
}
function lockPart(rec?: JsonObject): JsonObject {
  const [reply] = runShow({ evidence: temp(), calls: [{ call: 'seam_suite', seam: 'input', part: 'lock', backend: MACOS, motions: MOTIONS, ...(rec ? { record: rec } : {}) }] }, `the input suite's lock part on ${MACOS}${rec ? ' with a planted spike record' : ''}`);
  const code = reply!['code'];
  if (typeof code === 'string' && code in UNBLOCK) blocked(`the lock part on ${MACOS} answers ${code}: ${UNBLOCK[code]}`);
  expect(code, `the lock part on ${MACOS} runs, not refused: ${show(reply, 800)}`).toBeUndefined();
  return reply!;
}

describe(`${AC} the spike on unaccelerated look motion`, () => {
  it(`${AC} the spike records, for one physical sweep at a slow and a fast speed on the reference Mac, the Game Controller framework's summed deltas and the accelerated ones, and stores its verdict by the 2% rule`, async () => {
    const file = join(REPO, RECORD);
    expect(existsSync(file), `the spike's record ${RECORD} exists (README: The spike's record)`).toBe(true);
    const rec = obj(JSON.parse(readFileSync(file, 'utf8')) as JsonValue, RECORD);
    const failures: string[] = [];
    if (rec['issue'] !== 302) failures.push(`${RECORD}: issue is ${show(rec['issue'] ?? null)}, want 302`);
    const host = obj(rec['host'], `${RECORD}: host`);
    const models = await referenceModels();
    if (!models.includes(String(host['model'])) || host['os'] !== 'macOS') failures.push(`${RECORD} was recorded on ${show(host)}, want a reference Mac (${models.join(', ')}) on macOS`);
    str(host['os_build'], `${RECORD}: host.os_build`);
    const sweeps = obj(rec['sweeps'], `${RECORD}: sweeps`);
    const sums = Object.fromEntries(SPEEDS.map((speed) => {
      const s = obj(sweeps[speed], `${RECORD}: sweeps.${speed}`);
      const gc = pairOf(s['game_controller'], `${RECORD}: sweeps.${speed}.game_controller`);
      const accelerated = pairOf(s['accelerated'], `${RECORD}: sweeps.${speed}.accelerated`);
      if (length(gc) === 0 || length(accelerated) === 0) failures.push(`${RECORD}: the ${speed} sweep sums to zero (${show(s)})`);
      if (!(num(s['seconds'], `${RECORD}: sweeps.${speed}.seconds`) > 0) || !(num(s['events'], `${RECORD}: sweeps.${speed}.events`) > 0)) failures.push(`${RECORD}: the ${speed} sweep took no time or no events: ${show(s)}`);
      return [speed, { gc, seconds: Number(s['seconds']) }];
    })) as Record<(typeof SPEEDS)[number], { gc: Pair; seconds: number }>;
    if (!(sums.slow.seconds > sums.fast.seconds)) failures.push(`${RECORD}: the slow sweep took ${sums.slow.seconds} s and the fast one ${sums.fast.seconds} s, want the slow one longer`);
    const want = byTwoPercent(sums.slow.gc, sums.fast.gc);
    if (rec['verdict'] !== want) failures.push(`${RECORD}: the stored verdict is ${show(rec['verdict'] ?? null)}; the Game Controller sums ${length(sums.slow.gc).toFixed(2)} and ${length(sums.fast.gc).toFixed(2)} px give ${want} by the 2% rule`);
    const ruled = (await rule())(rec);
    if (ruled !== rec['verdict']) failures.push(`${RULE} gives ${show(ruled)} for ${RECORD}, whose stored verdict is ${show(rec['verdict'] ?? null)}`);
    none(failures, 'the spike\'s record');
  }, TIMEOUT);

  it(`${AC} a planted record whose sums differ by 5% yields no, after which macOS reads accelerated motion with raw false`, async () => {
    const verdict = await rule();
    const planted = record([1_000, 0], [1_050, 0]);
    expect(verdict(planted), 'the rule on a planted record whose Game Controller sums differ by 5%').toBe('no');
    expect(verdict(record([1_000, 0], [1_010, 0])), 'the rule on a record whose Game Controller sums differ by 1%').toBe('yes');
    const reply = lockPart(planted);
    const failures: string[] = [];
    if (reply['verdict'] !== 'no') failures.push(`under the planted record the lock part on ${MACOS} reads the verdict ${show(reply['verdict'] ?? null)}, want no`);
    if (reply['source'] !== 'accelerated') failures.push(`under the verdict no, ${MACOS} reads its motion from ${show(reply['source'] ?? null)}, want accelerated`);
    const looks = arr(reply['looks'], `the look entries ${MACOS}'s motion wrote (looks)`).filter(isObject);
    if (looks.length === 0) failures.push(`${MACOS}'s motion wrote no look entry: ${show(reply, 600)}`);
    const marked = looks.filter((l) => l['raw'] !== false);
    if (marked.length) failures.push(`under the verdict no, ${MACOS} writes ${marked.length} look entries not marked raw false, first ${show(marked[0]!)}`);
    none(failures, `${MACOS} under a planted no`);
  }, TIMEOUT);

  it(`${AC} in the web player in Chrome a lock granted with unadjustedMovement marks its entries raw, and one granted without it does not`, async () => {
    const root = lookBundle(temp(), join(temp(), 'bundle'));
    const rawOf = async (shim: string, what: string): Promise<{ asked: JsonValue[]; raws: JsonValue[] }> => {
      const page = await openPlayer(root, shim);
      const at = await page.centre();
      await page.press(at);
      const asked = await page.asked();
      if (!(await page.locked())) blocked(`headless Chrome here grants the page no pointer lock ${what}. Unblock: run with a Chrome that grants pointer lock headless`);
      await page.sweep(at);
      const looks = entriesOf((await page.probe())['entries'], `${what}: probe().entries`).filter(isLook);
      expect(looks.length, `${what}: 200 px of motion while locked writes look entries`).toBeGreaterThan(0);
      return { asked, raws: looks.map((e) => (isObject(e.value) ? e.value['raw'] ?? null : null)) };
    };
    const granted = await rawOf(SHIM_GRANTS_UNADJUSTED, 'with unadjustedMovement granted');
    const failures: string[] = [];
    if (!granted.asked.some((o) => isObject(o) && o['unadjustedMovement'] === true)) failures.push(`a press in the look piece asks the page's Pointer Lock API with ${show(granted.asked)}, want { unadjustedMovement: true }`);
    if (!granted.raws.every((r) => r === true)) failures.push(`a lock granted with unadjustedMovement writes look entries whose raw is ${show(granted.raws)}, want each true`);
    const lacking = await rawOf(SHIM_LACKS_UNADJUSTED, 'in a browser that lacks unadjustedMovement');
    if (!lacking.raws.every((r) => r === false)) failures.push(`a lock granted without unadjustedMovement writes look entries whose raw is ${show(lacking.raws)}, want each false: accelerated motion is never raw`);
    none(failures, 'the web player\'s pointer lock');
  }, TIMEOUT);
});
