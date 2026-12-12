import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { budgetsText } from '../../../scripts/budget-tasks.mjs';
import {
  CORES, DECLARED_LIMIT, FALL_LIMIT, REPO, RUNS, benchmark, buildRelease, cityDoc, draw, isObject, laneEnv, lastJson, median, obj, objs, oneMinuteLoad, p95,
  readyOrSkip, settle, shown, walkCall, walkOf, type JsonValue, type Load, type Verdict,
} from './helpers.ts';

const CRITERION = '#1637.5eb3096a';

interface Reading { fall: number; declaredOff: number; onP95: number; offP95: number; measured: number; declared: number }

describe('the city walk at 1920 x 1080: occlusion against frustum-only culling, and the depth pyramid cost it declares', () => {
  it('#1637.5eb3096a on the reference Mac at 1920 x 1080 the city walk GPU time at p95 with occlusion is at most 0.7 of frustum-only culling and the depth pyramid pass declared cost lands within 25% of its measurement, five runs after a warm-up judged by judgeLimit', async (ctx) => {
    const b = await benchmark();
    readyOrSkip(ctx, b, b.fingerprint(), 'the city walk');
    const bin = buildRelease();
    const dir = mkdtempSync(join(tmpdir(), 'deep-1637-redraft-'));
    try {
      const doc = join(dir, 'city.json');
      writeFileSync(doc, JSON.stringify(cityDoc()));
      const once = (k: number): Reading => {
        const offFirst = k % 2 === 1;
        const what = `run ${k} (${k === 0 ? 'warm-up' : 'timed'}, ${offFirst ? 'frustum-only first' : 'occlusion first'})`;
        const replies = draw(bin, dir, offFirst ? [walkCall(doc, false), walkCall(doc, true)] : [walkCall(doc, true), walkCall(doc, false)], what);
        const [onReply, offReply] = offFirst ? [replies[1], replies[0]] : [replies[0], replies[1]];
        const on = walkOf(onReply ?? {}, true, `${what}, the walk with occlusion`);
        const off = walkOf(offReply ?? {}, false, `${what}, the walk culled by the frustum alone`);
        const [measured, declared] = [median(on.pyramidMeasured), median(on.pyramidDeclared)];
        expect(measured, `${what}: the depth pyramid pass measures above 0 ms at its median`).toBeGreaterThan(0);
        const reading = { onP95: p95(on.gpu), offP95: p95(off.gpu), measured, declared, fall: p95(on.gpu) / p95(off.gpu), declaredOff: Math.abs(declared - measured) / measured };
        console.log(`#1637 ${what}: p95 GPU ${reading.onP95.toFixed(3)} ms with occlusion, ${reading.offP95.toFixed(3)} ms frustum-only, ratio ${reading.fall.toFixed(3)}; pyramid declared ${declared.toFixed(4)} ms, measured ${measured.toFixed(4)} ms, off by ${(100 * reading.declaredOff).toFixed(1)}%`);
        return reading;
      };
      once(0);
      const runs: Reading[] = []; const loads: Load[] = []; const idle: (number | null)[] = [];
      for (let k = 1; k <= RUNS; k++) {
        const start = oneMinuteLoad();
        const mark = b.idleMark();
        runs.push(once(k));
        idle.push(b.idleSince(mark));
        loads.push({ start, end: oneMinuteLoad() });
      }
      const machine = b.fingerprint();
      const judged: [string, Verdict][] = [
        ['p95 GPU ms with occlusion over p95 GPU ms frustum-only (at most 0.7, a fall of at least 30%)', b.judgeLimit({ limit: FALL_LIMIT, runs: runs.map((r) => r.fall), fingerprint: machine, loads, idle })],
        ['the depth pyramid pass, |declared - measured| over measured (at most 0.25)', b.judgeLimit({ limit: DECLARED_LIMIT, runs: runs.map((r) => r.declaredOff), fingerprint: machine, loads, idle })],
      ];
      settle(ctx, b, 'the city walk on a release deep-gpu', judged, machine, loads, idle);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  // deadline: the release build, a warm-up and five runs of two walks took 16 minutes on the reference Mac and end well inside 30 minutes; past that a build or draw has hung
  }, 1_800_000);

  it('#1637.5eb3096a the perf lane records both, a task naming the criterion whose targets are a GPU fall to 0.7 of frustum-only and a declared cost within 0.25, its runs judged by the lane on a release build', async (ctx) => {
    const text = budgetsText(join(REPO, 'benchmarks', 'budgets.json'));
    const tasks = objs(obj(JSON.parse(text) as JsonValue, 'benchmarks/budgets.json with its tasks')['tasks'], 'the perf lane tasks');
    const named = tasks.filter((t) => Array.isArray(t['criteria']) && t['criteria'].includes(CRITERION));
    expect(named.map((t) => t['id']), `exactly one perf lane task names ${CRITERION} in its criteria`).toHaveLength(1);
    const task = named[0] ?? {};
    const command = task['command'];
    expect(Array.isArray(command) && command.length >= 2 && command.every((c) => typeof c === 'string'), `the task has a command: ${shown(command ?? null)}`).toBe(true);
    const argv = command as string[];
    const targets = task['targets'];
    expect(isObject(targets) ? Object.values(targets).map(Number).sort((x, y) => x - y) : null, `the task holds the issue's two numbers as its targets, 0.25 and 0.7: ${shown(targets ?? null)}`).toEqual([DECLARED_LIMIT, FALL_LIMIT]);

    const b = await benchmark();
    readyOrSkip(ctx, b, b.fingerprint(), `the perf lane task ${shown(task['id'] ?? null)}`);
    const env = laneEnv();
    // deadline: the lane command draws a warm-up and five runs of two 301-frame city walks, over 15 minutes on the reference Mac; well inside 45 minutes, past that it has hung
    const ran = spawnSync(argv[0] ?? '', argv.slice(1), { cwd: REPO, env, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, timeout: 2_700_000, killSignal: 'SIGKILL' });
    expect([ran.error?.message ?? null, ran.status], `${argv.join(' ')}: ${(ran.stderr ?? '').slice(-3000)}`).toEqual([null, 0]);
    const report = lastJson(ran.stdout ?? '', argv.join(' '));
    const fingerprint = obj(report['fingerprint'], 'the report fingerprint');
    expect(obj(fingerprint['build'], 'the report build')['profile'], 'the lane times a release build').toBe('release');
    const reportRuns = objs(report['runs'], 'the report runs');
    expect(reportRuns.length, 'the lane reports five runs after its warm-up').toBe(RUNS);
    const loads: Load[] = reportRuns.map((r) => ({ start: Number(r['loadStart']), end: Number(r['loadEnd']) }));
    const idle = reportRuns.map((r) => (typeof r['idle'] === 'number' ? r['idle'] : null));
    expect(loads.filter((l) => !(l.start > CORES && l.end > CORES)), `the lane read the pinned one-minute load, above the ${CORES} cores, at every run's start and end`).toEqual([]);

    // deadline: the lane judge reads one report and ends in seconds; past two minutes it has hung
    const judgedRun = spawnSync(argv[0] ?? '', [argv[1] ?? '', 'judge'], { cwd: REPO, env, input: JSON.stringify({ current: report, base: null }), encoding: 'utf8', timeout: 120_000, killSignal: 'SIGKILL' });
    expect([judgedRun.error?.message ?? null, judgedRun.status], `${argv.slice(0, 2).join(' ')} judge: ${(judgedRun.stderr ?? '').slice(-3000)}`).toEqual([null, 0]);
    const verdict = lastJson(judgedRun.stdout ?? '', 'the lane judge');
    const judged = Object.entries(obj(verdict['targets'], `the lane verdict targets: ${shown(verdict)}`)).map(([name, v]): [string, Verdict] => {
      const o = obj(v, `the lane verdict on ${name}`);
      const runs = Array.isArray(o['runs']) ? o['runs'].map(Number) : [];
      return [name, { status: String(o['status']), limit: Number(o['limit']), runs, ...(typeof o['reason'] === 'string' ? { reason: o['reason'] } : {}) }];
    });
    expect(judged.map(([, v]) => Number(v.limit)).sort((x, y) => x - y), 'the lane judges the two targets at 0.25 and 0.7').toEqual([DECLARED_LIMIT, FALL_LIMIT]);
    settle(ctx, b, `the perf lane task ${shown(task['id'] ?? null)} judged by ${argv.slice(0, 2).join(' ')} judge`, judged, fingerprint, loads, idle);
  // deadline: the lane command and its judge end well inside 48 minutes; past that one has hung
  }, 2_880_000);
});
