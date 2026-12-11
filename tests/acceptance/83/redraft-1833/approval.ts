import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { childEnv, control, deep, shown, waitFor, type Home, type Hub, type Line, type Session } from '../helpers.ts';

const SPEC_FILE = '.deepbuild/done.yaml';
const DRAFTED_SPEC = ['claims:', '  done:', '    checks: [lint]', 'checks:', '  lint: { type: command, run: "node --test" }', ''].join('\n');
const APPROVAL_MS = 120_000;

const gitEnvOf = (h: Home): NodeJS.ProcessEnv => ({
  ...Object.fromEntries(Object.entries(childEnv(h)).filter(([key]) => !key.startsWith('GIT_'))),
  GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.invalid',
});

function gitIn(h: Home, cwd: string, ...args: string[]): string {
  const r = spawnSync('git', args, { cwd, env: gitEnvOf(h), encoding: 'utf8' });
  if (r.status !== 0) throw Error(`BLOCKED: git ${args.join(' ')} in ${cwd} failed: ${r.stderr}`);
  return r.stdout.trim();
}

function checksOnDone(text: string): string[] | null {
  const list = /^claims:[ \t]*\n[ \t]+done:[ \t]*\n[ \t]+checks:[ \t]*\[([^\]\n]*)\]/m.exec(text);
  return list ? list[1]!.split(',').map((name) => name.trim()).filter(Boolean) : null;
}

export function draftRepoChecks(h: Home, s: Session): void {
  mkdirSync(join(s.cwd, '.deepbuild'), { recursive: true });
  writeFileSync(join(s.cwd, SPEC_FILE), DRAFTED_SPEC);
  gitIn(h, s.cwd, 'init', '-q', '-b', 'main');
  gitIn(h, s.cwd, 'add', '--', SPEC_FILE);
  gitIn(h, s.cwd, 'commit', '-q', '-m', 'Draft the checks');
  const committed = gitIn(h, s.cwd, 'show', `HEAD:${SPEC_FILE}`);
  if (committed !== DRAFTED_SPEC.trim()) throw Error(`BLOCKED: the repo's one commit must hold the drafted ${SPEC_FILE}: it holds ${JSON.stringify(committed)}`);
}

export async function approveRepoChecks(h: Home, hub: Hub, s: Session): Promise<void> {
  const words = `stop checking lint in ${basename(s.cwd)}`;
  let said: Line;
  try {
    said = await control(hub, (conn) => conn.call('box.say', { words, repo: s.cwd }, APPROVAL_MS));
  } catch (error) {
    throw Error(`BLOCKED: the box must take "${words}" for the checkout ${s.cwd} as a proposed change you approve: ${(error as Error).message}`);
  }
  const ask = typeof said.ask === 'string' ? said.ask : undefined;
  if (ask === undefined) throw Error(`BLOCKED: box.say "${words}" must come back with the proposed change's ask: ${JSON.stringify(said).slice(0, 600)}`);
  if (readFileSync(join(s.cwd, SPEC_FILE), 'utf8') !== DRAFTED_SPEC) throw Error(`BLOCKED: nothing changes before your answer, yet ${SPEC_FILE} already holds ${JSON.stringify(readFileSync(join(s.cwd, SPEC_FILE), 'utf8'))}`);
  const answered = await deep(h, ['inbox', 'answer', ask, 'apply']);
  if (answered.code !== 0) throw Error(`BLOCKED: \`deep inbox answer ${ask} apply\` must approve the repo's checks on the trusted path: ${shown(answered)}`);
  const approved = () => checksOnDone(readFileSync(join(s.cwd, SPEC_FILE), 'utf8'))?.includes('lint') === false;
  await waitFor(approved, APPROVAL_MS, `the approved revision of ${SPEC_FILE} written to ${s.cwd} after ${ask}'s answer`).catch((error: Error) => {
    throw Error(`BLOCKED: ${error.message}; the file holds ${JSON.stringify(readFileSync(join(s.cwd, SPEC_FILE), 'utf8'))}`);
  });
}
