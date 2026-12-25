import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { deep, withHub } from './hub.js';

it('deep land and deep work with a word they cannot read print their usage, exit 2 and reach no hub', async () => {
  const home = mkdtempSync(join(tmpdir(), 'deep-land-'));
  const lines = [
    ['land', '--repo', '.', 'judge'], ['land', '--repo', '.', 'jugde'], ['land', 'judge', 'now', '--repo', '.'],
    ['work', '--repo', '.', '--issues', '5', '--once', 'extra'], ['work', '--repo', '.', '--issues', '5', '--once', '--dry-run'],
  ];
  try {
    const ran = await Promise.all(lines.map((args) => deep(home, home, args)));
    expect(ran.map((r, i) => [lines[i]!.join(' '), r.code, r.stderr.split(/[ \n]/).slice(0, 3).join(' ')]))
      .toEqual(lines.map((args) => [args.join(' '), 2, `Usage: deep ${args[0]}`]));
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}, 120_000);

it('deep work and deep start approve print the whole of what your yes would start, and the line that says yes', async () => {
  await withHub(async (_root, home) => {
    const shop = join(home, 'shop');
    mkdirSync(shop);
    writeFileSync(join(shop, 'a.txt'), 'a\n');
    for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-qm', 'base'], ['remote', 'add', 'origin', 'https://github.com/acme/shop.git']]) {
      execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: shop, stdio: 'ignore' });
    }
    const asked = [
      await deep(home, shop, ['work', 'work through #12 with Claude Code, one at a time', '--repo', '.']),
      await deep(home, shop, ['start', 'approve', '--repo', '.', '--issues', '12', '--agents', 'claude-code', '--at-once', '1', '--plan-share', '50', '--until', new Date(Date.now() + 6 * 3_600_000).toISOString()]),
    ];
    expect(asked[1]!.stdout).toMatch(/up to 50% of each plan window, until \d{4}-\d\d-\d\d \d\d:\d\d\./);
    expect(asked[0]!.stdout).toContain("DeepBuild pushes each session's branch and opens a pull request for its issue");
    expect(asked[0]!.stdout).not.toMatch(/session pushes its own branch/);
    for (const r of asked) {
      expect(r.code, r.stderr).toBe(0);
      expect(r.stdout).toMatch(/Let DeepBuild start sessions without your Send on .*shop, for issue 12\?/);
      expect(r.stdout).toMatch(/At most 1 at once, up to \d+% of each plan window/);
      expect(r.stdout.trimEnd().split('\n').at(-1)).toMatch(/^Nothing starts until you say yes: deep inbox answer ask:[0-9A-Z]{26} allow$/);
    }
  });
}, 120_000);
