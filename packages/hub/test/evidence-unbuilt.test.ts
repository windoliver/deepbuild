import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hookLine } from './hub.js';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const BUILD = 'cargo build -p deep-evidence';

function checkoutWithoutEvidence(): string {
  const copy = mkdtempSync(join(tmpdir(), 'deep-unbuilt-'));
  const clone = process.platform === 'darwin' ? ['-cR'] : ['-R', '--reflink=auto'];
  for (const entry of readdirSync(REPO).filter((e) => e !== '.git' && e !== 'target')) execFileSync('/bin/cp', [...clone, join(REPO, entry), join(copy, entry)]);
  return copy;
}

function preToolUseParsedIn(copy: string, command: string): { kind: string; meta?: { denied?: string }; drafts?: { kind: string; data: { command?: unknown } }[] } {
  const line = hookLine('01K74FKZVK8Q2X5R7M3N9P4TC0', 'PreToolUse', { session_id: 'unbuilt', cwd: copy, hook_event_name: 'PreToolUse', tool_name: 'Bash', tool_input: { command }, tool_use_id: 'toolu_unbuilt' });
  const parse = `import { parseLine } from ${JSON.stringify(join(copy, 'packages/hub/dist/hookmap.js'))}; process.stdout.write(JSON.stringify(parseLine(Buffer.from(process.argv[1]), true, [])));`;
  return JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', parse, line.trim()], { cwd: copy, encoding: 'utf8' })) as ReturnType<typeof preToolUseParsedIn>;
}

describe('a hub whose checkout has no deep-evidence built', () => {
  let copy: string;
  beforeAll(() => { copy = checkoutWithoutEvidence(); });
  afterAll(() => rmSync(copy, { recursive: true, force: true }));

  it('holds no deep-evidence in its copy', () => {
    expect(existsSync(join(copy, 'target'))).toBe(false);
  });

  it('denies a gh pr create whose body it cannot scrub to check, naming the build', () => {
    const parsed = preToolUseParsedIn(copy, 'gh pr create --title t --body "Closes #12"');
    expect(parsed.kind).toBe('hook');
    expect(parsed.meta?.denied).toContain(BUILD);
  });

  it('answers any other shell call, keeping its command withheld, never raw', () => {
    const parsed = preToolUseParsedIn(copy, 'echo secret-word-here');
    expect(parsed.kind).toBe('hook');
    expect(parsed.meta?.denied).toBeUndefined();
    const command = parsed.drafts?.find((d) => d.kind === 'tool.before')?.data.command;
    expect(command).toContain(BUILD);
    expect(command).not.toContain('secret-word-here');
  });
}, 120_000);
