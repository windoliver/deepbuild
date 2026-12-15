import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { TURNED, TURN_DEG, breakFile, linesStarting, runStep, scratch, tangentsPlugin } from './helpers.mjs';

const ANGLE_LINE = /^\s+corners-mesh mesh: tangent_angle (\S+) deg largest, at (\d+) corners$/m;

function turnedTrees(t, name, bound) {
  const dir = scratch(t, name);
  const last = join(dir, 'last'), root = join(dir, 'root');
  tangentsPlugin(last, '1.0.0', false);
  tangentsPlugin(root, '2.0.0', true);
  if (bound !== undefined) breakFile(root, '1996-tangents', { tool: 'stub-tangents', from: '1.0.0', to: '2.0.0', bounds: [['tangent_angle', bound]] });
  return runStep(['check', '--root', root, '--last', last]);
}

function largestAngle(r) {
  const m = ANGLE_LINE.exec(r.stdout);
  assert.ok(m, `the report has the line "corners-mesh mesh: tangent_angle <degrees> deg largest, at <n> corners":\n${r.shown}`);
  return { degrees: Number(m[1]), corners: Number(m[2]) };
}

test('#1996.1d5e5a4c a stub tangent tool whose version 2 turns the tangents at 129 corners by 0.35 degrees reports 129 corners and a largest angle within 0.01 degrees of 0.35', (t) => {
  const r = turnedTrees(t, 'angle');
  t.diagnostic(r.shown);
  const { degrees, corners } = largestAngle(r);
  assert.equal(corners, TURNED, `the report counts ${TURNED} turned corners:\n${r.shown}`);
  assert.ok(Math.abs(degrees - TURN_DEG) <= 0.01, `the largest angle ${degrees} is within 0.01 of ${TURN_DEG} degrees:\n${r.shown}`);
  assert.match(r.stdout, /^TOOL stub-tangents 1\.0\.0 -> 2\.0\.0 .*: 1 of 1 changed$/m, `the report says 1 of 1 changed:\n${r.shown}`);
});

test('#1996.1d5e5a4c the turned tangents pass with a break file whose bound is 0.5 degrees', (t) => {
  const r = turnedTrees(t, 'bound-wide', 0.5);
  t.diagnostic(r.shown);
  const { degrees } = largestAngle(r);
  assert.ok(Math.abs(degrees - TURN_DEG) <= 0.01, `the largest angle ${degrees} is within 0.01 of ${TURN_DEG} degrees:\n${r.shown}`);
  assert.equal(linesStarting(r.stdout, 'FAIL ').length, 0, `no FAIL line:\n${r.shown}`);
  assert.equal(linesStarting(r.stdout, 'PASS tool versions: stub-tangents 1.0.0 -> 2.0.0').length, 1, `one PASS line for stub-tangents 1.0.0 -> 2.0.0:\n${r.shown}`);
  assert.equal(r.status, 0, `the step passes:\n${r.shown}`);
});

test('#1996.1d5e5a4c the turned tangents fail with a break file whose bound is 0.2 degrees, naming the measure', (t) => {
  const r = turnedTrees(t, 'bound-tight', 0.2);
  t.diagnostic(r.shown);
  const { degrees } = largestAngle(r);
  assert.ok(Math.abs(degrees - TURN_DEG) <= 0.01, `the largest angle ${degrees} is within 0.01 of ${TURN_DEG} degrees:\n${r.shown}`);
  const fails = linesStarting(r.stdout, 'FAIL tool versions: stub-tangents 1.0.0 -> 2.0.0: ');
  assert.ok(fails.some((l) => l.includes('tangent_angle') && l.includes('0.2')), `a FAIL line for stub-tangents 1.0.0 -> 2.0.0 names the measure tangent_angle and the bound 0.2:\n${r.shown}`);
  assert.equal(linesStarting(r.stdout, 'PASS tool versions: stub-tangents').length, 0, `no PASS line for stub-tangents:\n${r.shown}`);
  assert.equal(r.status, 1, `the step fails:\n${r.shown}`);
});

test('#1996.1d5e5a4c the turned tangents fail with no break file, naming the fixture', (t) => {
  const r = turnedTrees(t, 'no-break');
  t.diagnostic(r.shown);
  const fails = linesStarting(r.stdout, 'FAIL tool versions: stub-tangents 1.0.0 -> 2.0.0: ');
  assert.ok(fails.some((l) => l.includes('corners-mesh')), `a FAIL line for stub-tangents 1.0.0 -> 2.0.0 names the fixture corners-mesh:\n${r.shown}`);
  assert.equal(r.status, 1, `the step fails:\n${r.shown}`);
});
