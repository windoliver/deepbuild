import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { installCall, openedOf, setupOf } from '../402/helpers.ts';
import {
  CSI, REPO, SLOTS, SUITE, SYNC_OFF, SYNC_ON, corpus, inconclusive, num, openCall, referenceMacProblem, replayProgram, terminalPlugin, tmp, useShow, waitFor, withServe,
  type JsonValue, type Serve,
} from './helpers.ts';

const show = useShow();
const ID = 'AC7';
const OUT = join(REPO, 'target', 'acceptance', '991');
const TASTE = join(SUITE, 'TASTE.json');
const SCREENSHOTS = ['chinese-line.png', 'agent-split-scroll.png', 'synchronized-half-frame.png'] as const;
const RECORDINGS = ['synchronized-update.mov', 'scrolling-region.mov'] as const;
const sha256 = (path: string): string => createHash('sha256').update(readFileSync(path)).digest('hex');

const frameRows = (name: string, from: number, to: number): string => Array.from({ length: to - from }, (_, i) => `${CSI}${from + i + 1};1H${name} row ${String(from + i + 1).padStart(2, '0')}${CSI}K`).join('');
const HELD_HALF_FRAME = [
  { text: `${CSI}H${CSI}2J${frameRows('A', 0, 12)}`, after_ms: 500 },
  ...Array.from({ length: 200 }, () => ({ text: `${SYNC_ON}${frameRows('B', 0, 6)}`, after_ms: 700 })).flatMap((half) => [half, { text: `${frameRows('A', 0, 6)}${SYNC_OFF}`, after_ms: 0 }]),
];

const FIRST_FRAME = Buffer.byteLength(HELD_HALF_FRAME[0]!.text);
const HALF_FRAME = Buffer.byteLength(HELD_HALF_FRAME[1]!.text);
const RESTORED_FRAME = Buffer.byteLength(HELD_HALF_FRAME[2]!.text);

interface StreamBytes { sent: number; delivered: number; buffered: number }
async function streamBytesOf(s: Serve, stream: string): Promise<StreamBytes> {
  const st = await s.ok({ call: 'stream_stats', stream }, `${stream}'s stream`, 30_000);
  return { sent: num(st['sent'], 'sent'), delivered: num(st['delivered'], 'delivered'), buffered: num(st['buffered'], 'buffered') };
}
const everythingApplied = (b: StreamBytes): boolean => b.buffered === 0 && b.delivered === b.sent;
const halfFrameHeldOpen = (b: StreamBytes): boolean => everythingApplied(b) && b.delivered > FIRST_FRAME && (b.delivered - FIRST_FRAME) % (HALF_FRAME + RESTORED_FRAME) === HALF_FRAME;

async function shot(s: Serve, terminal: string, name: string): Promise<string> {
  const path = join(OUT, name);
  const r = await s.call({ call: 'screenshot', terminal, path }, 120_000);
  if (r['code'] === 'unsupported_platform') inconclusive(`screenshot answered unsupported_platform for ${name}`);
  expect(r['code'], `the app takes the screenshot ${name}: ${JSON.stringify(r)}`).toBeUndefined();
  expect(r['from'], `${name} is taken from the app's own window`).toBe('app');
  expect(existsSync(path), `${name} is written`).toBe(true);
  return sha256(path);
}

async function screenshots(bin: string): Promise<Record<string, string>> {
  mkdirSync(OUT, { recursive: true });
  const dir = tmp('taste');
  const codex = corpus().find((f) => f.stream === 'codex')!;
  const programs = [
    { name: SCREENSHOTS[0], cols: 40, rows: 4, shown: everythingApplied, play: replayProgram(dir, 'chinese', [{ text: '终端里的十个中文字符|ok', after_ms: 0 }]) },
    { name: SCREENSHOTS[1], cols: codex.cols, rows: codex.rows, shown: everythingApplied, play: replayProgram(dir, 'split', codex.chunks.map((text) => ({ text, after_ms: 200 }))) },
    { name: SCREENSHOTS[2], cols: 40, rows: 12, shown: halfFrameHeldOpen, play: replayProgram(dir, 'half', HELD_HALF_FRAME) },
  ];
  const hashes: Record<string, string> = {};
  for (const [i, p] of programs.entries()) {
    await withServe(bin, setupOf({ evidence: dir, panels: { term: SLOTS[0]! } }), async (s) => {
      await s.ok(installCall(0, 'terminals', terminalPlugin({ term: `S${i}` })), 'the terminals plug-in installs');
      const o = openedOf(await s.call(openCall(0, `S${i}`, { panel: 'term', cols: p.cols, rows: p.rows, program: p.play.program }), 120_000), `S${i}`);
      for (const pid of [o.host, o.program]) if (pid) s.known.add(pid.pid);
      if (i < 2) await waitFor(() => existsSync(p.play.done), (d) => d, 60_000);
      await waitFor(() => streamBytesOf(s, o.stream), p.shown, 60_000);
      hashes[p.name] = await shot(s, `S${i}`, p.name);
    });
  }
  return hashes;
}

describe(`${ID} the screenshots, the recordings and the one taste call on them`, () => {
  it(`${ID} the run takes the line of 10 Chinese characters, the split scroll of an agent's interface and a held synchronized update from the app at the reference window, finds the two recordings, and reads INCONCLUSIVE unless the owner's recorded call on exactly these files says they look right`, async () => {
    const why = referenceMacProblem();
    if (why) inconclusive(`the screenshots are taken from the app at the reference window on the reference Mac; ${why}`);
    const hashes = await screenshots(show());
    const absent = RECORDINGS.filter((n) => !existsSync(join(OUT, n)));
    if (absent.length > 0) inconclusive(`the check run has not recorded ${absent.join(' and ')} into target/acceptance/991/ (README: The taste call)`);
    for (const n of RECORDINGS) hashes[n] = sha256(join(OUT, n));
    const listed = Object.entries(hashes).map(([n, h]) => `  ${join('target', 'acceptance', '991', n)}  ${h}`).join('\n');
    console.log(`${ID}: files for the taste call:\n${listed}`);
    if (!existsSync(TASTE)) inconclusive(`no taste call is recorded: attach these to the PR, show them to the owner\n${listed}\nand record the answer in tests/acceptance/991/TASTE.json (README: The taste call)`);
    let c: Record<string, JsonValue>;
    try { c = JSON.parse(readFileSync(TASTE, 'utf8')) as Record<string, JsonValue>; } catch (e) { return expect.fail(`TASTE.json is not JSON: ${(e as Error).message}`); }
    expect(c['issue'], 'TASTE.json: issue').toBe(991);
    expect(c['criterion'], 'TASTE.json: criterion').toBe(ID);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(c['verdict']);
    expect(typeof c['who'] === 'string' && c['who'].trim() !== '', 'TASTE.json: who made the call').toBe(true);
    expect(typeof c['when'] === 'string' && !Number.isNaN(Date.parse(c['when'])), 'TASTE.json: when').toBe(true);
    const recorded = (c['files'] ?? {}) as Record<string, JsonValue>;
    const same = Object.keys(hashes).length === Object.keys(recorded).length && Object.entries(hashes).every(([n, h]) => recorded[n] === h);
    if (!same) inconclusive(`the recorded taste call was made on other files (${JSON.stringify(recorded)}); show the owner these:\n${listed}`);
    expect(c['verdict'], 'the owner\'s taste call on these files').toBe('looks_right');
  }, 900_000);
});
