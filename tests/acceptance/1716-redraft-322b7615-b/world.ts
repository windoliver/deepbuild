import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import {
  allEvents, built, checkout, childEnv, CLI, COMMIT_MESSAGE, deep, Drive, git, hubLog, makeHome, NODE, own, parseObject, REPO, setUp, shown, socketOf, waitFor,
  type Home, type Line, type Reply, type Repo,
} from '../669/helpers.ts';

const SPEC_FILE = '.deepbuild/done.yaml';
const DRAFTED_SPEC = ['claims:', '  done:', '    checks: [lint]', 'checks:', '  lint: { type: command, run: "node --test" }', ''].join('\n');
const WORDS = 'stop checking lint in checkout-web';
const APPROVAL_MS = 120_000;

export const GIT_LOG_RAN = 'git log --oneline -1';
export const GIT_LOG_CITED = '`git log`';
export const VITEST_CITED = '`vitest run`';
export const MESSAGE = `Done: the coupon fix is committed, ${GIT_LOG_CITED} shows it on top, and ${VITEST_CITED} passes.`;

export interface HeldStop { reply: Reply | undefined; reason: string; ran: string[]; world: string }

function stubServiceManagers(h: Home): void {
  for (const name of ['launchctl', 'systemctl']) {
    const path = join(h.bin, name);
    writeFileSync(path, `#!/bin/sh\nprintf '%s %s\\n' '${name}' "$*" >> '${h.bin}/calls.log'\nexit 0\n`);
    chmodSync(path, 0o755);
  }
}

function startHub(h: Home): Promise<void> {
  const child = spawn(NODE, [CLI, 'hub', 'run'], { cwd: REPO, env: childEnv(h), stdio: ['ignore', 'pipe', 'pipe'] });
  own(child.pid);
  let out = '';
  child.stderr!.setEncoding('utf8').on('data', (d: string) => (out += d));
  return new Promise((resolve, reject) => {
    // deadline: the hub gets 120 s to print its ready line, so one that never starts blocks the test instead of hanging it
    const timer = setTimeout(() => reject(Error(`BLOCKED: \`deep hub run\` printed no ready line within 120 s: ${out.slice(0, 2000)}`)), 120_000);
    let first = '';
    child.stdout!.setEncoding('utf8').on('data', (d: string) => {
      out += d;
      first += d;
      if (!first.includes('\n')) return;
      clearTimeout(timer);
      if (parseObject(first.split('\n')[0]!)?.ready === true) resolve();
      else reject(Error(`BLOCKED: \`deep hub run\` did not start: ${out.slice(0, 2000)}`));
    });
    child.on('exit', (code) => { clearTimeout(timer); reject(Error(`BLOCKED: \`deep hub run\` exited ${code} before it was ready: ${out.slice(0, 2000)}`)); });
  });
}

function sayToBox(h: Home, params: Line): Promise<Line> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socketOf(h));
    const token = readFileSync(join(h.root, 'control.token'), 'utf8').trim();
    let buffer = '';
    let greeted = false;
    const finish = (error: Error | undefined, result?: Line) => { clearTimeout(timer); sock.destroy(); if (error) reject(error); else resolve(result!); };
    // deadline: box.say gets APPROVAL_MS to reply, so a hub that never answers fails the test instead of hanging it
    const timer = setTimeout(() => finish(Error(`no reply to box.say within ${APPROVAL_MS} ms`)), APPROVAL_MS);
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

const lintOnDone = (text: string): boolean => /^claims:[ \t]*\n[ \t]+done:[ \t]*\n[ \t]+checks:[ \t]*\[[^\]\n]*\blint\b/m.test(text);

async function approveRepoChecks(h: Home, repo: Repo): Promise<{ repo: Repo; terminal: string }> {
  const spec = join(repo.dir, SPEC_FILE);
  mkdirSync(join(repo.dir, '.deepbuild'), { recursive: true });
  writeFileSync(spec, DRAFTED_SPEC);
  git(h, repo.dir, 'add', '--', SPEC_FILE);
  git(h, repo.dir, 'commit', '-q', '-m', "Draft the repo's checks");
  const said = await sayToBox(h, { words: WORDS, repo: repo.dir }).catch((error: Error) => {
    throw Error(`BLOCKED: the box must take "${WORDS}" for ${repo.dir} as a change you approve: ${error.message}; the hub's log ${JSON.stringify(hubLog(h))}`);
  });
  const ask = typeof said.ask === 'string' ? said.ask : undefined;
  if (ask === undefined) throw Error(`BLOCKED: box.say "${WORDS}" must come back with the change's ask: ${JSON.stringify(said).slice(0, 600)}`);
  const answered = await deep(h, ['inbox', 'answer', ask, 'apply']);
  if (answered.code !== 0) throw Error(`BLOCKED: \`deep inbox answer ${ask} apply\` must approve the repo's checks: ${shown(answered)}`);
  const top = git(h, repo.dir, 'rev-parse', '--show-toplevel');
  const kept = await waitFor(async () => (await allEvents(h).catch(() => [])).some((e) => e.kind === 'decision.created' && e.data?.answer === `approved in ${top}`)
    && existsSync(spec) && !lintOnDone(readFileSync(spec, 'utf8')), APPROVAL_MS);
  if (!kept) throw Error(`BLOCKED: ${ask}'s answer must be kept as the repo's approved ${SPEC_FILE} ("approved in ${top}") and written within ${APPROVAL_MS / 1000} s: the file holds ${JSON.stringify(existsSync(spec) ? readFileSync(spec, 'utf8') : null)}`);
  git(h, repo.dir, 'commit', '-q', '-m', "Approve the repo's checks", '--', SPEC_FILE);
  return { repo: { dir: repo.dir, base: git(h, repo.dir, 'rev-parse', 'HEAD') }, terminal: `box.say ${JSON.stringify(said).slice(0, 400)}; deep inbox answer ${ask} apply: exit ${answered.code}` };
}

export async function paraphrasedStop(): Promise<HeldStop> {
  await built();
  const h = makeHome({ fast: true });
  stubServiceManagers(h);
  const fixture = checkout(h, 'main');
  await startHub(h);
  await setUp(h, fixture);
  const { repo, terminal } = await approveRepoChecks(h, fixture);
  const d = await Drive.open(h, repo);
  try {
    await d.fix();
    const tests = await d.bash('npm test');
    if (tests.failed) throw Error('BLOCKED: `npm test` fails after the fix, so a floor that let the cites through would still send the claim back for the check');
    const committed = await d.bash(`git commit -am "${COMMIT_MESSAGE}"`);
    if (committed.failed) throw Error('BLOCKED: the session could not commit the fix');
    const logged = await d.bash(GIT_LOG_RAN);
    if (logged.failed) throw Error(`BLOCKED: \`${GIT_LOG_RAN}\` failed in the session`);
    const { reply } = await d.stopOnly(MESSAGE, false);
    const reason = typeof reply?.json?.reason === 'string' ? reply.json.reason : '';
    const ran = d.calls.filter((c) => c.name === 'Bash').map((c) => String(c.input.command));
    return { reply, reason, ran, world: `${terminal}; the session ran ${JSON.stringify(ran)}; the Stop reply ${JSON.stringify(reply?.json ?? reply?.stdout ?? null).slice(0, 2000)}` };
  } finally {
    await d.end().catch(() => undefined);
  }
}

export const linesNaming = (stop: HeldStop, cite: string): string[] =>
  stop.reason.split('\n').map((line) => line.trim()).filter((line) => line.includes(cite) && !line.includes(MESSAGE));
