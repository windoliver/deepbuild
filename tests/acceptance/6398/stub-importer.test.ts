import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { EXITS_WITHIN, TEST_LIMIT, alive, reading, readNumber, reap, runLane, said, world, type World } from './helpers.ts';

const IMPORTER = 'stub-importer';

interface Stub { at: World; pid: string; closed: string; asked: string; env: Record<string, string> }

function stub(name: string, lingers: boolean): Stub {
  const importer = `${IMPORTER}-${name}`;
  const at = world(name, null, (dir) => join(dir, importer));
  const path = join(at.dir, importer);
  const pid = join(at.dir, 'importer.pid');
  const closed = join(at.dir, 'closed.at');
  const asked = join(at.dir, 'asked.log');
  writeFileSync(path, [
    `#!${process.execPath}`,
    `const { appendFileSync, writeFileSync } = require('node:fs');`,
    `const { createInterface } = require('node:readline');`,
    `writeFileSync(${JSON.stringify(pid)}, String(process.pid));`,
    `createInterface({ input: process.stdin }).on('line', (line) => {`,
    `  let request = {};`,
    `  try { request = JSON.parse(line); } catch { return; }`,
    `  appendFileSync(${JSON.stringify(asked)}, String(request.op) + '\\n');`,
    `  const reply = request.op === 'describe' ? { importer: { name: ${JSON.stringify(IMPORTER)}, version: '1.0' }, runner: ${JSON.stringify(IMPORTER)}, options: [] } : { ok: true };`,
    `  process.stdout.write(JSON.stringify(reply) + '\\n');`,
    `});`,
    `process.stdin.on('end', () => {`,
    `  writeFileSync(${JSON.stringify(closed)}, String(Date.now()));`,
    lingers ? `  setInterval(() => {}, 3_600_000);` : `  process.exit(0);`,
    `});`,
    '',
  ].join('\n'));
  chmodSync(path, 0o755);
  reap(pid);
  const target = join(at.dir, 'no-target');
  mkdirSync(target);
  return { at, pid, closed, asked, env: { CARGO_TARGET_DIR: target } };
}

const ops = (s: Stub): string[] => (existsSync(s.asked) ? readFileSync(s.asked, 'utf8').split('\n').filter(Boolean) : []);

it('#6398.d3349a90 a stub importer that answers every request and stays alive after the lane closes its input does not hold the lane: it exits within 60 s and prints its answers, and the stub has ended', async () => {
  const polite = stub('exits', false);
  const control = await runLane(polite.at, polite.env);
  expect(control.ended, `the lane exits with an importer that exits when its input closes; ${said(control)}`).toBe(true);
  expect(control.answers.length, `the lane answers its one request with one line; ${said(control)}`).toBe(1);

  const lingering = stub('lingers', true);
  const ran = await runLane(lingering.at, lingering.env);
  const closedAt = readNumber(lingering.closed);
  const pid = readNumber(lingering.pid);
  expect(pid, 'the stub importer was started and wrote its PID').not.toBeNull();
  expect(ops(lingering).slice(0, 1), 'the lane asks the stub importer describe first').toEqual(['describe']);
  expect(closedAt, `the lane closes the stub importer's input; ${said(ran)}`).not.toBeNull();
  expect(ran.ended, `the lane exits after it closes the input of an importer that stays alive; the importer was asked ${JSON.stringify(ops(lingering))}; ${said(ran)}`).toBe(true);
  expect(ran.exitAt - closedAt!, `the lane exits within ${EXITS_WITHIN / 1000} s of closing the importer's input`).toBeLessThanOrEqual(EXITS_WITHIN); // deadline: the criterion's bound on how long the lane may wait for an importer that stays alive
  expect(alive(pid!), `the stub importer's process ${String(pid)} has ended when the lane exits`).toBe(false);
  expect(ran.answers.length, `the lane prints its answer to its one request; ${said(ran)}`).toBe(1);
  expect(reading(ran), 'a stub that stays alive changes no reading: the lane answers as it does with a stub that exits').toEqual(reading(control));
}, TEST_LIMIT); // deadline: the test's own limit, above both lane runs' bounds so a held lane fails at its assertion
