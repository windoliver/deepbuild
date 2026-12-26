import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { EXITS_WITHIN, REPO, TEST_LIMIT, alive, reading, readNumber, reap, runLane, said, world, type World } from './helpers.ts';

const LANE_READS = 'target/debug/deep-show';
const PROFILE = 'blender';

interface Stub { at: World; pid: string; signalled: string; reported: string; env: Record<string, string> }

function laneDeepShow(): string {
  const dir = process.env['CARGO_TARGET_DIR'];
  return dir ? join(dir, 'debug', 'deep-show') : join(REPO, LANE_READS);
}

function stub(name: string, ignoresStop: boolean): Stub {
  const at = world(name, PROFILE, (dir) => join(dir, 'no-importer'));
  const folder = join(at.dir, 'private-runner');
  mkdirSync(folder);
  const pid = join(at.dir, 'runner.pid');
  const signalled = join(at.dir, 'signalled.at');
  const reported = join(at.dir, 'reported.at');
  writeFileSync(join(folder, 'serve.mjs'), [
    `import { writeFileSync } from 'node:fs';`,
    `import http from 'node:http';`,
    `writeFileSync(${JSON.stringify(pid)}, String(process.pid));`,
    ignoresStop ? `process.on('SIGTERM', () => writeFileSync(${JSON.stringify(signalled)}, String(Date.now())));` : '',
    `const server = http.createServer((request, response) => {`,
    `  request.resume();`,
    `  request.on('end', () => {`,
    `    if (request.method === 'GET' && request.url === '/report') writeFileSync(${JSON.stringify(reported)}, String(Date.now()));`,
    `    const body = request.url === '/report' ? { weights: [], capabilities: [] } : {};`,
    `    response.writeHead(request.url === '/report' ? 200 : 404, { 'content-type': 'application/json' });`,
    `    response.end(JSON.stringify(body));`,
    `  });`,
    `});`,
    `server.listen(0, '127.0.0.1', () => process.stdout.write('listening http://127.0.0.1:' + server.address().port + '\\n'));`,
    '',
  ].join('\n'));
  reap(pid);
  return { at, pid, signalled, reported, env: { DEEP_PRIVATE_RUNNER: folder } };
}

it('#6398.090d9b6f a stub private runner that ignores the lane\'s signal to stop does not hold the lane: it exits within 60 s and prints its answers, and the stub has ended', async () => {
  if (!existsSync(laneDeepShow())) throw Error(`BLOCKED: the import lane reads the ${PROFILE} profile's tool from deep-show at ${LANE_READS} and finds none; build it with cargo build --locked -p deep-show --bin deep-show; this is not a pass`);
  const polite = stub('stops', false);
  const control = await runLane(polite.at, polite.env);
  expect(control.ended, `the lane exits with a private runner that stops on its signal; ${said(control)}`).toBe(true);
  expect(readNumber(polite.reported), `the lane starts the private runner and reads its tools; ${said(control)}`).not.toBeNull();
  expect(control.answers.length, `the lane answers its one request with one line; ${said(control)}`).toBe(1);

  const ignoring = stub('ignores', true);
  const ran = await runLane(ignoring.at, ignoring.env);
  const pid = readNumber(ignoring.pid);
  const reportedAt = readNumber(ignoring.reported);
  expect(pid, 'the stub private runner was started and wrote its PID').not.toBeNull();
  expect(reportedAt, `the lane reads the stub private runner's tools; ${said(ran)}`).not.toBeNull();
  expect(ran.ended, `the lane exits after it signals a private runner that ignores the signal to stop; signalled: ${String(existsSync(ignoring.signalled))}; ${said(ran)}`).toBe(true);
  const sentAt = readNumber(ignoring.signalled) ?? reportedAt!;
  expect(ran.exitAt - sentAt, `the lane exits within ${EXITS_WITHIN / 1000} s of signalling the private runner to stop`).toBeLessThanOrEqual(EXITS_WITHIN); // deadline: the criterion's bound on how long the lane may wait for a runner that ignores its signal
  expect(alive(pid!), `the stub private runner's process ${String(pid)} has ended when the lane exits`).toBe(false);
  expect(ran.answers.length, `the lane prints its answer to its one request; ${said(ran)}`).toBe(1);
  expect(reading(ran), 'a runner that ignores its signal changes no reading: the lane answers as it does with a runner that stops').toEqual(reading(control));
}, TEST_LIMIT); // deadline: the test's own limit, above both lane runs' bounds so a held lane fails at its assertion
