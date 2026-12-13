import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AC4, MINUTE, REPO } from './helpers.ts';

const ISSUE = 1553;
const PICTURES = ['merge-base-scale-2.png', 'change-scale-2.png'];

function taste(args: string[]): Record<string, unknown> {
  const r = spawnSync(process.execPath, ['scripts/taste.mjs', ...args], { cwd: REPO, encoding: 'utf8', timeout: 5 * MINUTE, maxBuffer: 1 << 28 });
  try {
    return JSON.parse(r.stdout) as Record<string, unknown>;
  } catch {
    throw Error(`node scripts/taste.mjs ${args[0]} gave no JSON (exit ${r.status}): ${(r.stderr ?? '').trim().split('\n').slice(-3).join(' ')}`);
  }
}

function lacksForPass(file: string): string | null {
  const { verdict, reads_as: readsAs } = taste(['verdict', '--record', file, '--now', new Date().toISOString()]);
  if (verdict !== 'PASS') return `taste.mjs gives it ${String(verdict)}, read as ${String(readsAs)}`;
  const record = JSON.parse(readFileSync(resolve(REPO, file), 'utf8')) as { files?: Record<string, unknown> };
  const named = Object.keys(record.files ?? {});
  const missing = PICTURES.filter((p) => !named.includes(p));
  if (missing.length) return `it names no ${missing.join(' or ')}: the check run's one panel at scale 2 on the merge base and on the change`;
  const unhashed = PICTURES.filter((p) => !/^[0-9a-f]{64}$/.test(String(record.files![p])));
  return unhashed.length ? `it gives no SHA-256 for ${unhashed.join(' and ')}` : null;
}

const recordsOfIssue = (): string[] => ((taste(['lane']).records ?? []) as { issue: number; file: string }[]).filter((r) => r.issue === ISSUE).map((r) => r.file);

describe(`${AC4} Shown to you: one panel at scale 2 on the merge base and on the change, taken by the check run, are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it`, () => {
  it(`${AC4} one person's taste call on the check run's panel at scale 2, merge base and change, reads PASS in scripts/taste.mjs`, () => {
    const files = recordsOfIssue();
    expect(files.length, `INCONCLUSIVE: git tracks no taste record for #${ISSUE}; record one person's call naming ${PICTURES.join(' and ')} by SHA-256`).toBeGreaterThan(0);
    const results = files.map((file) => ({ file, why: lacksForPass(file) }));
    expect(results.some(({ why }) => why === null), `INCONCLUSIVE: no taste record for #${ISSUE} is a passing call on both pictures: ${results.map(({ file, why }) => `${file}: ${why}`).join('; ')}`).toBe(true);
  }, 10 * MINUTE);

  it(`${AC4} a planted record made by an agent, unapproved, reads INCONCLUSIVE and never PASS`, () => {
    const folder = mkdtempSync(join(tmpdir(), 'deep-1553-'));
    try {
      const file = join(folder, 'TASTE.json');
      const files = Object.fromEntries(PICTURES.map((p) => [p, '0'.repeat(64)]));
      writeFileSync(file, JSON.stringify({ issue: ISSUE, criterion: AC4.split(' ')[1], verdict: 'looks_right', maker: { agent: { model: 'planted', session: null } }, files }));
      expect(lacksForPass(file)).toMatch(/INCONCLUSIVE, read as reading/);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  }, 10 * MINUTE);
});
