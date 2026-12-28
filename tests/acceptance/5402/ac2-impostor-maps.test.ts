import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { deepHook } from '../1915/helpers.ts';
import { REPO, TIMEOUT, deep, eventsAfter, file, isObject, job, lastPos, openWorld, show, statusOf, type Json } from '../125/jobs/helpers.ts';

const AC2 = 'AC2 #5402.24eff454';
const KIND = 'impostor';
const ASSET_TOOLS = join(REPO, 'packages', 'jobs', 'asset-tools');
const MESH = readFileSync(join(ASSET_TOOLS, 'fixtures', 'l-shape.glb'));

const impostorArgs = (tool: string, path: string, maps: string[]): Json => ({
  op: 'run', kind: KIND, tool, params: JSON.stringify({ views: 4, size: 256, maps }), inputs: [{ name: 'mesh', sha256: null, path }],
});

describe(`${AC2} asset-tools' impostor kind refuses maps naming one map twice before its tool runs, naming the field`, () => {
  it(`${AC2} an impostor run with maps [base_color] runs its tool to done, and one with maps [base_color, base_color] is refused naming maps with no process started`, async () => {
    const hook = await deepHook();
    if (typeof hook === 'string') throw Error(hook);
    const w = await openWorld();
    const installed = await deep(w, ['install', ASSET_TOOLS]);
    expect(installed.code, `deep install packages/jobs/asset-tools: ${installed.out}`).toBe(0);
    const listed = await job(w, { op: 'list' });
    const kinds = Array.isArray(listed.value.kinds) ? (listed.value.kinds as Json[]) : [];
    const tools = (kinds.find((k) => k.kind === KIND)?.tools ?? []) as Json[];
    expect(tools.length, `deep_job {op: list} names one tool for ${KIND}: ${show(listed.value, 1500)}`).toBe(1);
    const tool = String(isObject(tools[0]) ? tools[0].tool : '');
    const path = file(w, 'l-shape.glb', MESH);

    const before = await lastPos(w.hub);
    const once = await job(w, impostorArgs(tool, path, ['base_color']));
    expect(statusOf(once), `the ${KIND} run with maps [base_color]: ${once.text.slice(0, 1200)}`).toBe('done');
    const ran = (await eventsAfter(w, before)).filter((e) => e.kind === 'process.starting');
    expect(ran.length, `the ${KIND} run with maps [base_color] started its tool as a process the record holds`).toBeGreaterThan(0);

    const from = await lastPos(w.hub);
    const twice = await job(w, impostorArgs(tool, path, ['base_color', 'base_color']));
    expect(statusOf(twice), `the ${KIND} run with maps [base_color, base_color]: ${twice.text.slice(0, 1200)}`).toBe('refused');
    expect(String(twice.value.reason ?? ''), `the refusal of maps [base_color, base_color] names the field`).toMatch(/\bmaps\b/);
    const started = (await eventsAfter(w, from)).filter((e) => e.kind === 'process.starting').map((e) => show(e.data, 300));
    expect(started, `processes started from the time maps [base_color, base_color] was sent until it was answered`).toEqual([]);
  }, TIMEOUT);
});
