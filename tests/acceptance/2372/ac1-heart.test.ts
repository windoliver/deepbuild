import { spawnSync } from 'node:child_process';
import { dirname } from 'node:path';
import { describe, expect, it } from 'vitest';
import { allEvents, deep, job, lastPos, openWorld, statusOf } from '../125/jobs/helpers.ts';
import { decodePng } from '../161/helpers.ts';
import { checkFailures } from '../195/jobs/helpers.ts';
import { outputsOf, receiptOf } from '../3569/helpers.ts';
import { CELL, HEART, HEART_LEGEND, HEART_UPSIDE_DOWN_FIRST_ROW, PALETTE } from './fixtures.ts';
import { AC, ROWS_KIND, ROWS_TOOL, ROWS_TOOL_ID, TIMEOUT, answerOf, firstRowDiffering, framesOf, inconclusive, rowsInput, runRows, sha256, show } from './helpers.ts';

const HEART_JOB = { palette: PALETTE, cell: CELL, legend: HEART_LEGEND, frames: [HEART] };
const LINUX_CONTEXT = 'colima-x64';
const LINUX_IMAGE = 'deep183-linux-hub:bwrap';
const ASSET_TOOLS = dirname(dirname(ROWS_TOOL));

function heartOnLinux(): Buffer {
  const docker = (args: string[], input?: string) => spawnSync('docker', ['--context', LINUX_CONTEXT, ...args], { input, encoding: 'utf8', maxBuffer: 1 << 26, timeout: 600_000, killSignal: 'SIGKILL' });
  const image = docker(['image', 'inspect', '--format', '{{.Architecture}}', LINUX_IMAGE]);
  if (image.status !== 0 || image.stdout.trim() !== 'amd64') inconclusive(`no linux/amd64 image ${LINUX_IMAGE} in docker context ${LINUX_CONTEXT} to run the tool on Linux x86_64: ${(image.stderr || image.stdout || String(image.error)).slice(0, 600)}`);
  const r = docker(['run', '--rm', '-i', '--platform', 'linux/amd64', '--network', 'none', '-v', `${dirname(ROWS_TOOL)}:/tool:ro`, '-w', '/tool', '--entrypoint', 'node', LINUX_IMAGE, 'run-rows.mjs'], rowsInput(HEART_JOB));
  if (r.status !== 0) inconclusive(`docker run of run-rows.mjs on ${LINUX_IMAGE} (linux/amd64) exits ${String(r.status)}: ${(r.stderr ?? String(r.error)).slice(-1200)}`);
  return framesOf(answerOf(r.stdout, 'sprite.rows on Linux x86_64'), 1, 'sprite.rows on Linux x86_64')[0]!;
}

describe(`${AC[1]} the heart written as rows`, () => {
  it(`${AC[1]} the 16 × 16 heart of three legend characters over the 16-color palette gives frame.0, whose 256 pixels are each its character's palette color at alpha 255 or alpha 0, and pixel.grid passes on it`, async () => {
    const ran = runRows(HEART_JOB);
    const [heart] = framesOf(ran, 1, 'the heart');
    const img = decodePng(heart!);
    expect([img.width, img.height], 'frame.0 is the cell, 16 × 16').toEqual(CELL);
    expect(firstRowDiffering(heart!, HEART, HEART_LEGEND), 'every pixel is the color or transparency its character names; this names the first row that differs').toBeNull();
    expect(await checkFailures(ROWS_KIND, { params: HEART_JOB, inputs: {} }, { status: 0, stderr: '', outputs: ran.outputs, refused: null, ms: 0 }), 'pixel.grid, the job\'s output check, passes on the heart').toEqual({});
  }, TIMEOUT);

  it(`${AC[1]} the heart's bytes on macOS arm64 are the bytes the same job gives on Linux x86_64`, () => {
    const [here] = framesOf(runRows(HEART_JOB), 1, 'the heart here');
    expect(`${process.arch}-${process.platform}`, 'this leg runs on macOS arm64').toBe('arm64-darwin');
    expect(sha256(heartOnLinux()), `the heart's SHA-256 on Linux x86_64 is the one here, ${sha256(here!)}`).toBe(sha256(here!));
  }, TIMEOUT);

  it(`${AC[1]} through deep_job the heart is done with no ask and no hosted model call, and a rerun is a cache hit that starts no tool and answers the same frame.0`, async () => {
    const [here] = framesOf(runRows(HEART_JOB), 1, 'the heart here');
    const w = await openWorld({ rule: false });
    const installed = await deep(w, ['install', ASSET_TOOLS]);
    expect(installed.code, `deep install packages/jobs/asset-tools: ${installed.out}`).toBe(0);
    const ask = { op: 'run', kind: ROWS_KIND, tool: ROWS_TOOL_ID, params: JSON.stringify(HEART_JOB), inputs: [] };
    const since = await lastPos(w.hub);
    const first = await job(w, ask);
    expect(statusOf(first), `the heart is done: ${first.text.slice(0, 1500)}`).toBe('done');
    const between = await lastPos(w.hub);
    const again = await job(w, ask);
    expect(statusOf(again), `the rerun is done: ${again.text.slice(0, 1500)}`).toBe('done');
    const events = await allEvents(w.hub);
    expect([receiptOf(first)['cache'], receiptOf(again)['cache']], `the first run misses and the rerun hits: ${show(receiptOf(again))}`).toEqual(['miss', 'hit']);
    expect(events.filter((e) => e.log_pos > between && e.kind === 'process.starting').length, 'the cache hit starts no tool').toBe(0);
    expect([outputsOf(first)['frame.0'], outputsOf(again)['frame.0']], "both runs answer the tool's own frame.0").toEqual([sha256(here!), sha256(here!)]);
    expect(events.filter((e) => e.log_pos > since && e.kind === 'ask.created').map((e) => `ask:${String(e.id)}`), 'sprite.rows raises no ask').toEqual([]);
    expect(w.provider.hits.map((h) => `${h.method} ${h.path}`), 'sprite.rows calls no hosted model').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} planted rows_bottom_up draws the heart upside down and fails, naming row ${HEART_UPSIDE_DOWN_FIRST_ROW} as the first row that differs`, () => {
    const [planted] = framesOf(runRows(HEART_JOB, {}, 'rows_bottom_up'), 1, 'the heart planted rows_bottom_up');
    expect(firstRowDiffering(planted!, [...HEART].reverse(), HEART_LEGEND), 'the planted heart is the rows drawn bottom to top').toBeNull();
    expect(firstRowDiffering(planted!, HEART, HEART_LEGEND), 'the first row of the planted heart that differs from the rows').toBe(HEART_UPSIDE_DOWN_FIRST_ROW);
  }, TIMEOUT);
});
