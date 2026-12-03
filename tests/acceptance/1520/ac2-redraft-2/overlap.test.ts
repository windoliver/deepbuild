// #1520 AC2: "Two overlapping checks use one child, held until the later one ends." A real hub on this Mac runs two
// fixture checks through `run.start`, the second starting while the first runs and ending after it. `pmset -g
// assertions` and the process table are read about once a second from the first check's start until the later one
// ends. See README.md.
import { afterAll, expect, test } from 'vitest';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';
import { Client, sample, sleep, spans, startCheck, startHub, stopHub, tempDir, waitFor, type Hub, type Sample } from './helpers.ts';

/** How long after the first check's start the hub may take to hold the assertion (its child starting on a loaded Mac). */
const SETTLE_MS = 10_000;
const FIRST_S = 45;
const SECOND_S = 50;
const SECOND_AFTER_MS = 15_000;

let hub: Hub | undefined;
let client: Client | undefined;
afterAll(async () => {
  client?.close();
  if (hub) await stopHub(hub);
}, 120_000);

const show = (s: Sample, t0: number) => `+${((s.at - t0) / 1000).toFixed(1)}s holders=[${s.holders.map((h) => `${h.pid}(${h.name})`).join(', ')}] caffeinates=[${s.caffeinates.map((p) => `${p.pid}: ${p.command}`).join(' | ')}]`;

test('#1520.2f9bf4f3 two overlapping checks under the hub use one idle-sleep child, held until the later check ends', async () => {
  if (process.platform !== 'darwin') throw Error('BLOCKED: this criterion is proved on macOS, with real caffeinate and pmset');
  const dir = tempDir();
  const work = join(dir, 'work');
  mkdirSync(work, { recursive: true });
  hub = await startHub(join(dir, 'root'));
  client = await Client.open(hub);
  const c = client;
  const h = hub;

  const samples: Sample[] = [];
  let sampling = true;
  const sampler = (async () => {
    while (sampling) {
      try { samples.push(sample(h.pid)); } catch { /* a read that failed is no sample */ }
      await sleep(1000);
    }
  })();

  const first = await startCheck(c, work, 'fixture-first', FIRST_S);
  const firstStarted = await waitFor(async () => spans(await c.events(), first).started, 180_000, `run.started for ${first}`);
  await sleep(SECOND_AFTER_MS);
  const second = await startCheck(c, work, 'fixture-second', SECOND_S);
  await waitFor(async () => spans(await c.events(), second).started, 180_000, `run.started for ${second}`);
  await waitFor(async () => spans(await c.events(), first).finished, 300_000, `run.finished for ${first}`);
  await waitFor(async () => spans(await c.events(), second).finished, 300_000, `run.finished for ${second}`);
  sampling = false;
  await sampler;

  const events = await c.events();
  const a = spans(events, first);
  const b = spans(events, second);
  const t0 = firstStarted;
  const rel = (t: number | undefined) => (t === undefined ? '?' : `+${((t - t0) / 1000).toFixed(1)}s`);
  const timeline = [
    `${first} (fixture-first, ${FIRST_S} s): started ${rel(a.started)}, finished ${rel(a.finished)} ${JSON.stringify(a.finishedData)}`,
    `${second} (fixture-second, ${SECOND_S} s): started ${rel(b.started)}, finished ${rel(b.finished)} ${JSON.stringify(b.finishedData)}`,
  ].join('\n');
  console.log(`hub pid ${h.pid}\n${timeline}\n${samples.map((s) => show(s, t0)).join('\n')}`);

  // The precondition: the two checks really overlapped under the hub, and the second ended later.
  expect(a.started! < b.started! && b.started! < a.finished! && a.finished! < b.finished!,
    `INCONCLUSIVE: the two checks didn't overlap with the second ending later, so this run proves nothing:\n${timeline}`).toBe(true);

  const window = samples.filter((s) => s.at >= a.started! + SETTLE_MS && s.at <= b.finished! - 1000);
  const both = window.filter((s) => s.at >= b.started! && s.at <= a.finished! - 1000);
  const laterOnly = window.filter((s) => s.at >= a.finished! + 1000);
  expect(both.length >= 2 && laterOnly.length >= 2,
    `INCONCLUSIVE: too few reads of pmset (${both.length} while both ran, ${laterOnly.length} after the first ended and before the second did)\n${timeline}`).toBe(true);

  // Each read from the first check's start (after the settle) until the later one ends: the hub holds exactly one
  // PreventUserIdleSystemSleep assertion, through one process.
  for (const s of window) {
    const phase = s.at < b.started! ? 'the first check running' : s.at <= a.finished! ? 'both checks running' : 'only the later check running';
    expect(s.holders.length, `with ${phase}, the hub holds one idle-sleep assertion at ${show(s, t0)}\n${timeline}`).toBe(1);
    expect(s.caffeinates.length <= 1, `with ${phase}, the hub has at most one caffeinate at ${show(s, t0)}\n${timeline}`).toBe(true);
  }
  // One child for both checks: the same holder from the first check's start until the later check ends, never a
  // second one started for the second check or a new one after the first ended.
  const pids = [...new Set(window.flatMap((s) => s.holders.map((x) => x.pid)))];
  expect(pids, `one child holds the assertion through both checks\n${window.map((s) => show(s, t0)).join('\n')}`).toHaveLength(1);
  const children = [...new Set(window.flatMap((s) => s.caffeinates.map((p) => p.pid)))];
  expect(children.length <= 1, `one caffeinate child across both checks, not one each: ${children.join(', ')}`).toBe(true);
}, 900_000);
