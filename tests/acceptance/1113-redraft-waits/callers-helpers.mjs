import { execFileSync } from 'node:child_process';
import { logLines, scratchRepo, topLevel, write } from '../1113/helpers.mjs';
import { filledRepo } from '../1113-redraft-3296/helpers.mjs';

const NOTES_ITS_GRANT = (name) => `import { execFileSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
const ancestors = [];
for (let pid = process.ppid; pid > 1 && ancestors.length < 64; pid = Number(execFileSync('ps', ['-o', 'ppid=', '-p', String(pid)], { encoding: 'utf8' }).trim())) ancestors.push(pid);
appendFileSync(process.env.T1113_EVENTS, JSON.stringify({ name: ${JSON.stringify(name)}, event: 'start', t: Date.now(), throttle: process.env.DEEP_THROTTLE ?? null, pid: process.pid, ancestors }) + '\\n');
`;

export const PROBE = 'tests/grant-probe.test.mjs';

export function corpusStubRepo(box) {
  return scratchRepo(box, { files: { 'scripts/corpus.mjs': `${NOTES_ITS_GRANT('lane')}console.log('PASS stub corpus');\n` } });
}

export function probedRepo(box) {
  const { repo, env } = filledRepo(box);
  write(repo, { [PROBE]: `import test from 'node:test';\n${NOTES_ITS_GRANT('probe')}test('notes the grant it runs under', () => {});\n` });
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo, stdio: 'pipe' });
  git('add', '-A');
  git('commit', '-q', '--amend', '-m', 'fixture');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return { repo, env };
}

export const topLevelGrants = (box) => logLines(box).filter((line) => line.event === 'granted' && topLevel(line)).map((line) => ({ class: line.class, wait: Number(line.wait) }));

export function grantToken(box) {
  const granted = logLines(box).find((line) => line.event === 'granted' && topLevel(line));
  return granted ? `${granted.class}:${granted.id}` : null;
}

export const passedOnChain = (box, token, ancestors = []) => logLines(box).filter((line) => line.event === 'passed' && line.through === token && ancestors.includes(Number(line.pid))).map((line) => line.class);
