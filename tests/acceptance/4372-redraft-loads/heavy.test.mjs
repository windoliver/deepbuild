import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import test from 'node:test';
import { fingerprint, judgeLimit } from '../../../scripts/benchmark.mjs';
import {
  MIB, PATCHES, DOC, answerOf, authoringCalls, deepShowWorld, heapBytesOf, heavyScene, measuredRuns, mergeSides, p95, releaseBinary, scratch,
} from './fixtures.mjs';

const PATCH_P95_LIMIT_MS = 0.5;
const MERGE_LIMIT_MS = 25;
const HEAP_GROWTH_LIMIT_MIB = 4;
const WARM_FRAMES = 30;
const COUNTED_FRAMES = 60;
const SUITE_MS = 4 * 60 * 60 * 1000;

function authoringRun(deepShow, evidence, scene) {
  const { patches, undos } = authoringCalls();
  const calls = [
    { call: 'frames', doc: DOC, count: WARM_FRAMES, step: '1f', pixels: false },
    { call: 'footprint' },
    ...patches,
    ...undos,
    { call: 'footprint' },
  ];
  const answer = answerOf(deepShow, ['run'], deepShowWorld(evidence, scene, calls));
  const replies = answer.replies ?? [];
  assert.equal(replies[0]?.outcome, 'presented', `deep_show didn't present heavy.scene: ${JSON.stringify(replies[0] ?? answer).slice(0, 1500)}`);
  const steps = replies.slice(3, 3 + 2 * PATCHES);
  steps.forEach((reply, k) => assert.equal(reply?.outcome, 'applied', `${k < PATCHES ? `patch ${k + 1}` : `undo ${k + 1 - PATCHES}`} answered ${JSON.stringify(reply).slice(0, 800)}`));
  const applyMs = steps.map((reply) => reply.timing?.apply_ms);
  assert.ok(applyMs.every(Number.isFinite), 'a patch or undo reply carries no timing.apply_ms');
  const [before, after] = [replies[2], replies[3 + 2 * PATCHES]].map((reply) => heapBytesOf(reply?.reading));
  return { patchP95: p95(applyMs), heapGrowthMiB: before === null || after === null ? null : Math.max(0, after - before) / MIB };
}

function mergeRun(deepCanvas, sides) {
  const answer = answerOf(deepCanvas, ['merge'], { ...sides, include: ['timing'] });
  assert.equal(answer.outcome, 'merged', `the 10,000-item merge answered ${JSON.stringify(answer).slice(0, 1500)}`);
  assert.ok(Number.isFinite(answer.timing?.merge_ms), `the merge answer carries no timing.merge_ms: ${JSON.stringify(answer.timing)}`);
  return answer.timing.merge_ms;
}

const verdictLine = (name, result, unit) => `${name}: ${result.status} at ${result.limit} ${unit}, runs ${JSON.stringify(result.runs)}${result.reason ? `: ${result.reason}` : ''}`;

// deadline: five release runs of 400 patch calls and five 10,000-item merges, after the builds, end or fail
test('AC2 #4372.b49eb497: on heavy.scene, p95 patch apply is under 0.5 ms, the 10k-item merge_ms under 25 ms and live heap growth over 200 patches and 200 undos at most 4 MiB, judged on the reference Mac', { timeout: SUITE_MS }, (t) => {
  const deepShow = releaseBinary('deep-show', 'deep-show');
  const deepCanvas = releaseBinary('deep-canvas', 'deep-canvas');
  const evidence = scratch('evidence');
  try {
    const scene = heavyScene(evidence);
    const authoring = measuredRuns(() => authoringRun(deepShow, evidence, scene));
    const sides = mergeSides(scene);
    const merges = measuredRuns(() => mergeRun(deepCanvas, sides));
    const machine = fingerprint();
    const patch = judgeLimit({ limit: PATCH_P95_LIMIT_MS, runs: authoring.readings.map((r) => r.patchP95), fingerprint: machine, loads: authoring.loads, idle: authoring.idle });
    const merge = judgeLimit({ limit: MERGE_LIMIT_MS, runs: merges.readings, fingerprint: machine, loads: merges.loads, idle: merges.idle });
    const growth = authoring.readings.map((r) => r.heapGrowthMiB);
    const unreadHeap = growth.some((g) => g === null);
    if (unreadHeap) assert.notEqual(process.platform, 'darwin', 'the footprint call read no heap on macOS');
    const heap = unreadHeap
      ? { status: 'INCONCLUSIVE', limit: HEAP_GROWTH_LIMIT_MIB, runs: growth, reason: `the footprint call reads no heap on ${process.platform}` }
      : judgeLimit({ limit: HEAP_GROWTH_LIMIT_MIB, runs: growth, fingerprint: machine, loads: authoring.loads, idle: authoring.idle });
    const lines = [verdictLine('patch p95', patch, 'ms'), verdictLine('merge_ms', merge, 'ms'), verdictLine('heap growth', heap, 'MiB')];
    t.diagnostic(`${lines.join(' | ')} | loads ${JSON.stringify([...authoring.loads, ...merges.loads])} | idle ${JSON.stringify([...authoring.idle, ...merges.idle])}`);
    const verdicts = [patch, merge, heap];
    const failed = verdicts.filter((v) => v.status === 'FAIL' || v.status === 'BLOCKED');
    assert.equal(failed.length, 0, lines.join('\n'));
    if (verdicts.some((v) => v.status !== 'PASS')) return t.skip(`INCONCLUSIVE, not a pass: ${lines.filter((_, k) => verdicts[k].status !== 'PASS').join('; ')}`);
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
});

// deadline: one release deep-show run of 90 frames, after the build, ends or fails
test('AC2 #4372.b49eb497: after warm-up each frame of heavy.scene makes 0 heap allocations, as the counting allocator reads it', { timeout: SUITE_MS }, () => {
  const deepShow = releaseBinary('deep-show', 'deep-show');
  const evidence = scratch('evidence');
  try {
    const answer = answerOf(deepShow, ['run'], deepShowWorld(evidence, heavyScene(evidence), [{ call: 'frames', doc: DOC, count: WARM_FRAMES + COUNTED_FRAMES, step: '1f', pixels: false }]));
    const [shown, framed] = answer.replies ?? [];
    assert.equal(shown?.outcome, 'presented', `deep_show didn't present heavy.scene: ${JSON.stringify(shown ?? answer).slice(0, 1500)}`);
    const frames = framed?.frames ?? [];
    assert.equal(frames.length, WARM_FRAMES + COUNTED_FRAMES, `frames answered ${JSON.stringify(framed).slice(0, 800)}`);
    const counted = frames.slice(WARM_FRAMES).map((f) => f.allocs);
    assert.ok(counted.every(Number.isSafeInteger), `a frame carries no allocation count: ${JSON.stringify(counted)}`);
    assert.deepEqual(counted.filter((n) => n !== 0), [], `frames after warm-up allocated: ${JSON.stringify(counted)}`);
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
});
