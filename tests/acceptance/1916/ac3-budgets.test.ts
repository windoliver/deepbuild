import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { AC, CRITERION_3, REPO, SET_KINDS, TIMEOUT, perfTasks, proof, show, type Line } from './helpers.ts';

const BUDGETED = [...SET_KINDS, 'bake.occlusion'] as const;
const RUNNER_ONLY = ['convert', 'preview', 'bake.occlusion'] as const;
const JOB_MS = 10_000;
const OCCLUSION_MS = 180_000;
const SET_BYTES = 2 * 1024 ** 3;

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, '_');
const keyOf = (targets: Line, kind: string): string | undefined => Object.keys(targets).find((k) => norm(k) === norm(kind) || norm(k) === `${norm(kind)}_ms`);
const peakOf = (task: Line): [string, number] | undefined => {
  if (typeof task.limits?.peakBytes === 'number') return ['limits.peakBytes', task.limits.peakBytes];
  const key = Object.keys(task.targets ?? {}).find((k) => /peak/i.test(k));
  return key ? [`targets.${key}`, Number(task.targets[key])] : undefined;
};

function theTask(): Line {
  const found = perfTasks().filter(({ task }) => Array.isArray(task.criteria) && task.criteria.includes(CRITERION_3));
  expect(found.map((f) => f.file), `a perf task in benchmarks/tasks names ${CRITERION_3} among its criteria`).toHaveLength(1);
  return found[0]!.task;
}

function budgetFindings(task: Line): string[] {
  const targets = (task.targets ?? {}) as Line;
  const findings: string[] = [];
  for (const kind of BUDGETED) {
    const key = keyOf(targets, kind);
    const most = kind === 'bake.occlusion' ? OCCLUSION_MS : JOB_MS;
    if (!key) findings.push(`${kind}: the task holds no target for it`);
    else if (!(typeof targets[key] === 'number' && targets[key] > 0 && targets[key] <= most)) findings.push(`${kind}: its target ${key} is ${show(targets[key])} ms, not above 0 and at most ${most}`);
  }
  const peak = peakOf(task);
  if (!peak) findings.push('the set\'s peak memory for the chest: the task holds no limit for it');
  else if (!(peak[1] > 0 && peak[1] <= SET_BYTES)) findings.push(`the set's peak memory for the chest: ${peak[0]} is ${peak[1]} bytes, not above 0 and at most 2 GB`);
  return findings;
}

function readingFindings(task: Line, judged: Line): string[] {
  const findings: string[] = [];
  const targets = (judged.targets ?? {}) as Line;
  if (judged.status === 'PASS') findings.push('the set reads PASS on a machine with no runner');
  for (const kind of BUDGETED) {
    const key = keyOf(task.targets ?? {}, kind) ?? kind;
    const status = String(targets[key]?.status ?? 'unread');
    const runnerOnly = (RUNNER_ONLY as readonly string[]).includes(kind);
    if (runnerOnly && !['BLOCKED', 'INCONCLUSIVE'].includes(status)) findings.push(`${kind}: reads ${status} with no runner on this machine, not BLOCKED or INCONCLUSIVE`);
    if (!runnerOnly && !['PASS', 'INCONCLUSIVE'].includes(status)) findings.push(`${kind}: reads ${status}: ${String(targets[key]?.reason ?? '')}`);
  }
  return findings;
}

async function judgeTargets(task: Line): Promise<Line> {
  const bench = await import(pathToFileURL(join(REPO, 'scripts', 'benchmark.mjs')).href) as { judgeTargets: (budget: Line, cwd: string) => Line };
  return bench.judgeTargets(task, REPO);
}

describe(`${AC[3]} the budgets: each job on a 10,000-triangle asset under 10 s, the occlusion bake under 3 minutes at 128 samples, the chest's set under 2 GB`, () => {
  it(`${AC[3]} a perf task names the criterion and holds each job's tool to 10 s, the occlusion bake to 180 s and the chest's set to 2 GB; one judged reading on this Mac reads the outside kinds BLOCKED or INCONCLUSIVE, the rest within their targets, never PASS overall`, async () => {
    const task = theTask();
    expect(budgetFindings(task), `the task's targets: ${show({ targets: task.targets, limits: task.limits }, 3000)}`).toEqual([]);
    const judged = await judgeTargets(task);
    proof('ac3-budgets.json', { task, judged });
    expect(readingFindings(task, judged), `the judged reading: ${show(judged, 4000)}`).toEqual([]);
  }, TIMEOUT);

  it(`${AC[3]} a planted budget that lets simplify take 20 s, drops the occlusion bake and allows 3 GB, and a planted reading where convert passes with no runner, are each caught naming what is wrong`, () => {
    const task = theTask();
    const simplifyKey = keyOf(task.targets ?? {}, 'simplify') ?? 'simplify_ms';
    const occlusionKey = keyOf(task.targets ?? {}, 'bake.occlusion') ?? 'bake_occlusion_ms';
    const loose: Line = { ...task, targets: { ...task.targets, [simplifyKey]: 20_000 }, limits: { ...task.limits, peakBytes: 3 * 1024 ** 3 } };
    delete loose.targets[occlusionKey];
    for (const k of Object.keys(loose.targets)) if (/peak/i.test(k)) loose.targets[k] = 3 * 1024 ** 3;
    const budget = budgetFindings(loose).join('\n');
    expect(budget, 'the planted budget is caught on simplify').toMatch(/^simplify: /m);
    expect(budget, 'and on the missing occlusion bake').toMatch(/^bake\.occlusion: /m);
    expect(budget, 'and on 3 GB').toMatch(/peak memory/);

    const convertKey = keyOf(task.targets ?? {}, 'convert') ?? 'convert';
    const planted = { status: 'INCONCLUSIVE', targets: { ...Object.fromEntries(BUDGETED.map((k) => [keyOf(task.targets ?? {}, k) ?? k, { status: 'INCONCLUSIVE', reason: 'off a reference Mac' }])), [convertKey]: { status: 'PASS' } } };
    expect(readingFindings(task, planted).join('\n'), 'the planted reading is caught on convert').toMatch(/^convert: reads PASS/m);
  }, TIMEOUT);
});
