import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { expect, vi } from 'vitest';
import { client, deep } from './hub.js';

const SPEC = '.deepbuild/done.yaml';

export async function approveChecks(root: string, home: string, repo: string, kept: Record<string, string> = {}, more = ''): Promise<void> {
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=T', '-c', 'user.email=t@example.test', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo });
  mkdirSync(join(repo, '.deepbuild'), { recursive: true });
  const checks = Object.entries({ ...kept, lint: 'node -e 0' });
  writeFileSync(join(repo, SPEC), `claims:\n  done:\n    checks: [${checks.map(([name]) => name).join(', ')}]\nchecks:\n${checks.map(([name, command]) => `  ${name}: { type: command, run: "${command}" }\n`).join('')}${more}`);
  git('init', '-q', '-b', 'main');
  git('add', '-A');
  git('commit', '-q', '-m', 'the checks');
  const say = await client(join(root, 'hub.sock'), readFileSync(join(root, 'control.token'), 'utf8').trim());
  const proposed = await say('box.say', { words: `stop checking lint in ${basename(repo)}`, repo });
  const answered = await deep(home, home, ['inbox', 'answer', String(proposed.ask), 'apply']);
  expect(answered.code, JSON.stringify({ proposed, answered })).toBe(0);
  await vi.waitFor(() => expect(readFileSync(join(repo, SPEC), 'utf8')).not.toMatch(/checks: \[.*lint/), { timeout: 30_000 });
  git('commit', '-q', '-m', 'the checks as approved', '--', SPEC);
}
