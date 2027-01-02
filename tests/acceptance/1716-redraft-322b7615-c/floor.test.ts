import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  allEvents, checkout, cleanup, COMMIT_MESSAGE, deep, Drive, git, hubLog, makeHome, parseObject, setUp, shown, socketOf, waitFor,
  type Ev, type Home, type Line, type Repo, type StopRead,
} from '../669/helpers.ts';

const CRITERION = '#1716.322b7615';
const MINUTE = 60_000;
const SPEC_FILE = '.deepbuild/done.yaml';
const DRAFTED_SPEC = ['claims:', '  done:', '    checks: [lint]', 'checks:', '  lint: { type: command, run: "node --test" }', ''].join('\n');
const WORDS = 'stop checking lint in checkout-web';
const APPROVAL_MS = 120_000;

afterAll(cleanup, 120_000);

const eventsNow = (h: Home): Promise<Ev[]> => allEvents(h).catch(() => []);

function boxSay(h: Home, params: Line, timeoutMs: number): Promise<Line> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socketOf(h));
    const token = readFileSync(join(h.root, 'control.token'), 'utf8').trim();
    let buffer = '';
    let greeted = false;
    const finish = (error: Error | undefined, result?: Line) => { clearTimeout(timer); sock.destroy(); if (error) reject(error); else resolve(result!); };
    // deadline: box.say gets timeoutMs to reply, so a hub that never answers fails the test instead of hanging it
    const timer = setTimeout(() => finish(Error(`no reply to box.say within ${timeoutMs} ms`)), timeoutMs);
    sock.setEncoding('utf8');
    sock.on('error', (error) => finish(error));
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parseObject(buffer.slice(0, i)) ?? {};
        buffer = buffer.slice(i + 1);
        if (!greeted) {
          greeted = true;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (('error' in line && line.id === undefined) || ('role' in line && line.role !== 'cli')) finish(Error(`the hub refused the cli hello: ${JSON.stringify(line)}`));
        else if ('role' in line) sock.write(`${JSON.stringify({ v: 1, id: 'box.say#1', method: 'box.say', params })}\n`);
        else if (line.id === 'box.say#1' && 'error' in line) finish(Error(`box.say refused: ${JSON.stringify(line.error)}`));
        else if (line.id === 'box.say#1' && 'result' in line) finish(undefined, line.result as Line);
      }
    });
  });
}

const listsLintOnDone = (text: string): boolean => /^claims:[ \t]*\n[ \t]+done:[ \t]*\n[ \t]+checks:[ \t]*\[[^\]\n]*\blint\b/m.test(text);

async function approveChecks(h: Home, fixture: Repo): Promise<Repo> {
  const spec = join(fixture.dir, SPEC_FILE);
  mkdirSync(join(fixture.dir, '.deepbuild'), { recursive: true });
  writeFileSync(spec, DRAFTED_SPEC);
  git(h, fixture.dir, 'add', '--', SPEC_FILE);
  git(h, fixture.dir, 'commit', '-q', '-m', "Draft the repo's checks");
  const said = await boxSay(h, { words: WORDS, repo: fixture.dir }, APPROVAL_MS).catch((error: Error) => {
    throw Error(`BLOCKED: the box must take "${WORDS}" for ${fixture.dir} as a proposed change you approve: ${error.message}; the hub's log ${JSON.stringify(hubLog(h))}`);
  });
  if (typeof said.ask !== 'string') throw Error(`BLOCKED: box.say "${WORDS}" must come back with the proposed change's ask: ${JSON.stringify(said).slice(0, 600)}`);
  const answered = await deep(h, ['inbox', 'answer', said.ask, 'apply']);
  if (answered.code !== 0) throw Error(`BLOCKED: \`deep inbox answer ${said.ask} apply\` must approve the repo's checks: ${shown(answered)}`);
  const top = git(h, fixture.dir, 'rev-parse', '--show-toplevel');
  const kept = await waitFor(async () => (await eventsNow(h)).some((e) => e.kind === 'decision.created' && e.data?.answer === `approved in ${top}`) && existsSync(spec) && !listsLintOnDone(readFileSync(spec, 'utf8')), APPROVAL_MS);
  if (!kept) throw Error(`BLOCKED: ${said.ask}'s answer must be kept as the repo's approved ${SPEC_FILE} within ${APPROVAL_MS / 1000} s: the file holds ${JSON.stringify(existsSync(spec) ? readFileSync(spec, 'utf8') : null)}`);
  git(h, fixture.dir, 'commit', '-q', '-m', "Approve the repo's checks", '--', SPEC_FILE);
  return { dir: fixture.dir, base: git(h, fixture.dir, 'rev-parse', 'HEAD') };
}

const sentBackReason = (stop: StopRead): string | undefined => (stop.reply?.json?.decision === 'block' ? String(stop.reply.json.reason ?? '') : undefined);
const shownStop = (stop: StopRead): string => JSON.stringify(stop.reply?.json ?? stop.reply?.stdout ?? null).slice(0, 3000);

async function stopsCiting(o: { paraphrased: string; exact: string; ranBefore: string }): Promise<{ paraphrased: StopRead; exact: StopRead }> {
  const h = makeHome({ fast: true });
  const fixture = checkout(h, 'main');
  await setUp(h, fixture);
  const repo = await approveChecks(h, fixture);
  const d = await Drive.open(h, repo);
  try {
    await d.bash('npm test');
    await d.fix();
    if ((await d.bash('npm test')).failed) throw Error('BLOCKED: `npm test` still fails after the fix');
    await d.bash(`git commit -am "${COMMIT_MESSAGE}"`);
    if ((await d.bash(o.ranBefore)).failed) throw Error(`BLOCKED: \`${o.ranBefore}\` failed in the session`);
    const paraphrased = await d.stop(o.paraphrased, false);
    await d.bash(o.ranBefore);
    const exact = await d.stop(o.exact, sentBackReason(paraphrased) !== undefined);
    return { paraphrased, exact };
  } finally {
    await d.end();
  }
}

describe(`${CRITERION} The floor is unchanged by this fix: a cite the session paraphrased, or a command it never ran, is still sent back naming the cite`, () => {
  it(`${CRITERION} a stop citing \`git log\` after the session ran \`git log --oneline -1\` is sent back naming \`git log\`, while citing \`git log --oneline -1\` as it ran goes unnamed`, async () => {
    const { paraphrased, exact } = await stopsCiting({
      ranBefore: 'git log --oneline -1',
      paraphrased: 'The coupon fix is committed: `git log` shows it at HEAD.',
      exact: 'The coupon fix is committed: `git log --oneline -1` shows it at HEAD.',
    });
    expect(sentBackReason(paraphrased), `the stop citing \`git log\`: ${shownStop(paraphrased)}`).toContain('`git log`');
    expect(sentBackReason(exact) ?? '', `the stop citing \`git log --oneline -1\`: ${shownStop(exact)}`).not.toContain('`git log --oneline -1`');
  }, 20 * MINUTE);

  it(`${CRITERION} a stop citing \`vitest run\`, which the session never ran though its \`npm test\` script runs it, is sent back naming \`vitest run\`, while citing \`npm test\` goes unnamed`, async () => {
    const { paraphrased, exact } = await stopsCiting({
      ranBefore: 'npm test',
      paraphrased: 'The coupon fix holds: `vitest run` passes.',
      exact: 'The coupon fix holds: `npm test` passes.',
    });
    expect(sentBackReason(paraphrased), `the stop citing \`vitest run\`: ${shownStop(paraphrased)}`).toContain('`vitest run`');
    expect(sentBackReason(exact) ?? '', `the stop citing \`npm test\`: ${shownStop(exact)}`).not.toContain('`npm test`');
  }, 20 * MINUTE);
});
