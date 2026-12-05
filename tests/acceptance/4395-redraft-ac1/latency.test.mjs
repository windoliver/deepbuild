import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';
import { ASKS, CLAIMS, controlConnection, createIndexes, DAY, dropIndexes, EVENTS, judgeRatio, ledgerOf, p95Ms, projectionIndexes, remove, seedThirtyDays, startHub, stopHub, tempHome, unbuilt } from './world.mjs';

const METHODS = ['inbox.read', 'sessions.read'];
const LIMIT_MS = 2;
const FASTER = 10;
const ROUNDS = 5;
const WARM = 50;
const CALLS = 200;

let home, hub, cli, problem;
const indexed = { 'inbox.read': [], 'sessions.read': [] };
const unindexed = { 'inbox.read': [], 'sessions.read': [] };
const loads = [];
const answers = { indexed: {}, unindexed: {} };
let dropped = [];

const idsOf = (method, result) => (method === 'inbox.read' ? result.asks.map((a) => a.ask) : result.sessions.map((s) => s.id)).join(',');

before(async () => {
  problem = unbuilt();
  if (problem) return;
  home = tempHome();
  mkdirSync(join(home, '.deepbuild'), { recursive: true, mode: 0o700 });
  const seeded = await seedThirtyDays(ledgerOf(home), Date.now() - 60_000);
  if (seeded.events !== EVENTS || seeded.claims !== CLAIMS || seeded.asks !== ASKS || seeded.span < 29 * DAY) {
    problem = `BLOCKED: the record was not seeded as the criterion names it: ${JSON.stringify(seeded)}`;
    return;
  }
  hub = await startHub(home);
  cli = await controlConnection(hub);
  for (const method of METHODS) for (let i = 0; i < WARM; i++) await cli.call(method);
  dropped = projectionIndexes(ledgerOf(home));
  for (let round = 0; round < ROUNDS; round++) {
    const start = loadavg()[0];
    for (const method of METHODS) indexed[method].push(await p95Ms(cli.call, method, CALLS));
    loads.push({ start, end: loadavg()[0] });
    for (const method of METHODS) answers.indexed[method] = idsOf(method, await cli.call(method));
    dropIndexes(ledgerOf(home), dropped);
    for (const method of METHODS) {
      for (let i = 0; i < 5; i++) await cli.call(method);
      unindexed[method].push(await p95Ms(cli.call, method, CALLS));
      answers.unindexed[method] = idsOf(method, await cli.call(method));
    }
    createIndexes(ledgerOf(home), dropped);
    for (const method of METHODS) for (let i = 0; i < 5; i++) await cli.call(method);
  }
}, { timeout: 1_800_000 });

after(async () => {
  cli?.close();
  if (hub) await stopHub(hub);
  if (home) remove(home);
});

describe('#4395 criterion 1: inbox.read and sessions.read on a 30-day record', () => {
  for (const method of METHODS) {
    it(`${method} answers in under 2 ms at p95 on a 30-day record of 100k events, 5k claims and 2k asks`, () => {
      if (problem) assert.fail(problem);
      const judged = judgeLimit({ limit: LIMIT_MS, runs: indexed[method], fingerprint: fingerprint(), loads });
      console.log(JSON.stringify({ method, judged, loads }));
      assert.equal(judged.status, 'PASS', `${judged.status}: ${method} p95 per run ${indexed[method].map((ms) => ms.toFixed(3)).join(', ')} ms against ${LIMIT_MS} ms: ${judged.reason ?? ''}`);
    });

    it(`${method} is at least 10x faster than the same read with the projection tables' secondary indexes dropped`, () => {
      if (problem) assert.fail(problem);
      assert.equal(answers.unindexed[method], answers.indexed[method], `BLOCKED: ${method} listed other rows with the indexes dropped, so the two sides did different work`);
      const ratios = indexed[method].map((ms, i) => unindexed[method][i] / ms);
      const judged = judgeRatio(FASTER, ratios);
      console.log(JSON.stringify({ method, judged, indexedMs: indexed[method], unindexedMs: unindexed[method], dropped: dropped.map((d) => d.name) }));
      assert.equal(judged.status, 'PASS', `${judged.status}: ${method} unindexed/indexed p95 per round ${ratios.map((r) => r.toFixed(2)).join(', ')} against ${FASTER}x (indexes dropped: ${dropped.map((d) => d.name).join(', ') || 'none'}): ${judged.reason ?? ''}`);
    });
  }
});
