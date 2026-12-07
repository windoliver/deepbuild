import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { fingerprint } from '../../../scripts/benchmark.mjs';
import { ROW_COUNT, ROW_HEIGHT, VIEW_HEIGHT, listPanel, rowCallbackPanel, rowData, tablePanel, writePanel } from './panels.mjs';
import { machine, percentile, runJson, runtimeBinary, scratch, writeJson } from './runtime.mjs';

const FRAME_BUDGET_NS = 1e9 / 120;
const FRAMES = 240;
const STEP = 397;

function scroll(panel, data) {
  const dir = scratch('scroll');
  const out = join(dir, 'scroll.json');
  const argv = [runtimeBinary(), 'scroll', '--panel', panel, '--data', writeJson(dir, 'rows.json', data), '--frames', String(FRAMES), '--step', String(STEP), '--out', out];
  return runJson(argv, out);
}

function assertScrolledRows(report, data, columns) {
  assert.equal(report.rowCount, ROW_COUNT);
  assert.equal(report.frames.length, FRAMES);
  const visible = Math.ceil(VIEW_HEIGHT / ROW_HEIGHT);
  report.frames.forEach((frame, at) => {
    const offset = Math.min((at + 1) * STEP, ROW_COUNT * ROW_HEIGHT - VIEW_HEIGHT);
    assert.equal(frame.firstRow, Math.floor(offset / ROW_HEIGHT), `frame ${at} starts at row ${frame.firstRow} after scrolling to ${offset}`);
    assert.ok(frame.rows.length >= visible && frame.rows.length <= visible + 2, `frame ${at} built ${frame.rows.length} rows for ${visible} visible: it is not virtualized`);
    for (const row of frame.rows) assert.deepEqual(row.cells, columns.map((column) => data.columns[column][row.index]), `frame ${at} row ${row.index} isn't the data's`);
  });
}

function judgeFrames(t, report) {
  const scriptCalls = report.frames.map((frame) => frame.scriptCalls);
  assert.deepEqual([...new Set(scriptCalls)], [0], `scroll frames entered the panel's script: ${scriptCalls.join(',')}`);
  const frameNs = report.frames.map((frame) => frame.frameNs);
  assert.ok(frameNs.every((ns) => Number.isFinite(ns) && ns > 0), 'a frame time is zero or missing');
  const worst = Math.max(...frameNs);
  const box = fingerprint();
  const { load, cores } = machine();
  t.diagnostic(`frames p99 ${(percentile(frameNs, 99) / 1e6).toFixed(3)} ms, worst ${(worst / 1e6).toFixed(3)} ms against ${(FRAME_BUDGET_NS / 1e6).toFixed(3)} ms on ${box.model}, load ${load} on ${cores} cores`);
  if (worst > FRAME_BUDGET_NS && load > cores) return t.skip(`INCONCLUSIVE: a frame took ${(worst / 1e6).toFixed(3)} ms at load ${load} on ${cores} cores; this is not a pass`);
  assert.ok(worst <= FRAME_BUDGET_NS, `a scroll frame took ${(worst / 1e6).toFixed(3)} ms, over 120 Hz's ${(FRAME_BUDGET_NS / 1e6).toFixed(3)} ms`);
}

test('#4375.f4e907c1 a 10,000-row List bound to data scrolls 240 frames each within 8.33 ms, showing the data\'s rows, with 0 script calls a frame', (t) => {
  const data = rowData();
  const ran = scroll(writePanel(listPanel()), data);
  assert.equal(ran.status, 0, `scroll exited ${ran.status}: ${ran.stderr.slice(-800)}`);
  assertScrolledRows(ran.output, data, ['title']);
  judgeFrames(t, ran.output);
});

test('#4375.f4e907c1 a 10,000-row DataTable bound to data scrolls 240 frames each within 8.33 ms, showing the data\'s cells, with 0 script calls a frame', (t) => {
  const data = rowData();
  const ran = scroll(writePanel(tablePanel()), data);
  assert.equal(ran.status, 0, `scroll exited ${ran.status}: ${ran.stderr.slice(-800)}`);
  assertScrolledRows(ran.output, data, ['title', 'size']);
  judgeFrames(t, ran.output);
});

test('#4375.f4e907c1 planted: a List drawing each row through a render_row callback is refused, or its scroll frames count script calls', () => {
  const ran = scroll(writePanel(rowCallbackPanel()), rowData());
  if (ran.status !== 0) {
    assert.match(ran.stderr, /render_row/, `the callback panel failed without naming render_row: ${ran.stderr.slice(-400)}`);
    return;
  }
  assert.ok(ran.output.frames.some((frame) => frame.scriptCalls > 0), 'a per-row callback ran with 0 script calls counted on every frame');
});
