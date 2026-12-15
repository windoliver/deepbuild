import assert from 'node:assert/strict';
import test from 'node:test';
import { plantedReplica, replica, runReplica } from './helpers.mjs';

const ROWS = 1000;
const LAST = 40;
const HOVER_ARGS = ['--view', 'sidebar', '--rows', String(ROWS), '--hover', `0..${LAST}`];

const inside = ([x, y, w, h], [bx, by, bw, bh]) => x >= bx && y >= by && x + w <= bx + bw && y + h <= by + bh;
const meets = ([x, y, w, h], [bx, by, bw, bh]) => x < bx + bw && bx < x + w && y < by + bh && by < y + h;

function hoverReport(binary, plant) {
  const ran = runReplica(binary, HOVER_ARGS, { plant });
  assert.equal(ran.status, 0, `deep-replica ${HOVER_ARGS.join(' ')} exited ${ran.status}: ${ran.stderr.slice(-800)}`);
  const report = ran.read('hover.json');
  assert.ok(report, `deep-replica wrote no hover.json: ${ran.stderr.slice(-400)}`);
  return report;
}

function hoverFindings(report) {
  const findings = [];
  const rows = new Map(report.rows.map((row) => [row.index, row]));
  assert.ok(report.rows.length >= LAST + 1, `hover.json lists ${report.rows.length} rows`);
  assert.equal(report.steps.length, LAST, `hover.json has ${report.steps.length} steps for ${LAST} pointer moves`);
  for (const step of report.steps) {
    const changed = [rows.get(step.from), rows.get(step.to)];
    const ids = changed.map((row) => row.id).sort();
    if (step.viewsRepainted !== 2) findings.push(`moving from row ${step.from} to ${step.to} repainted ${step.viewsRepainted} views`);
    if (JSON.stringify([...step.repainted].sort()) !== JSON.stringify(ids)) findings.push(`moving from row ${step.from} to ${step.to} repainted ${JSON.stringify(step.repainted)}, not ${JSON.stringify(ids)}`);
    if (!step.damage.length) findings.push(`moving from row ${step.from} to ${step.to} reported no damage rect`);
    for (const rect of step.damage) if (!changed.some((row) => inside(rect, row.bounds))) findings.push(`moving from row ${step.from} to ${step.to} damaged ${JSON.stringify(rect)}, outside both rows`);
    for (const row of changed) if (!step.damage.some((rect) => meets(rect, row.bounds))) findings.push(`moving from row ${step.from} to ${step.to} left row ${row.index} undamaged`);
  }
  return findings;
}

test('#4382 AC3 moving the pointer down 40 rows of a 1,000-row session list repaints only the row left and the row entered, by the replica\'s views-repainted counter and damage rects', () => {
  const report = hoverReport(replica());
  assert.ok(report.rows.length <= ROWS, `hover.json lists ${report.rows.length} rows of ${ROWS}`);
  assert.deepEqual(hoverFindings(report), []);
});

test('#4382 AC3 planted: a shell that invalidates the root on hover fails, its repaints naming views beyond the two rows', () => {
  const report = hoverReport(plantedReplica(), 'hover-invalidates-root');
  const findings = hoverFindings(report);
  assert.ok(findings.length > 0, 'a shell that invalidates the root on every hover read as repainting only two rows');
  assert.ok(report.steps.some((step) => step.viewsRepainted > 2), `no step counts more than two views repainted: ${findings.slice(0, 3).join('; ')}`);
});
