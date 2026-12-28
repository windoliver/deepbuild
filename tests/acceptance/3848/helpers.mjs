import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const DESIGN = 'docs/technical-design.md';
export const PLANNED = 'scripts/planned-names.txt';

export function run(args, env = {}) {
  const r = spawnSync(process.execPath, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26, env: { ...process.env, ...env } });
  const stdout = r.stdout ?? '';
  const said = `${stdout}${r.stderr ?? ''}`.trim().split('\n').map((line) => (line.length > 300 ? `${line.slice(0, 300)}…` : line)).join('\n');
  return { status: r.status, lines: stdout.split(/\r?\n/), shown: `node ${args.join(' ')} exited ${r.status}:\n${said}` };
}

export function lane() {
  const r = run(['scripts/design-links.mjs']);
  assert.ok(!r.lines.some((line) => /^INCONCLUSIVE\b|issues were not read/.test(line)), `BLOCKED: the open issues were not read, so the design links lane cannot be judged\n${r.shown}`);
  assert.ok(r.lines.some((line) => /^(FAIL \d+ links|design links and names: )/.test(line)), `the design links lane printed neither its FAIL line nor its passing line\n${r.shown}`);
  return r;
}

export function helpCommands() {
  const home = mkdtempSync(join(tmpdir(), 't3848-'));
  try {
    const r = run(['packages/cli/src/main.ts', '--help', '--all'], { HOME: home });
    assert.equal(r.status, 0, r.shown);
    const commands = [...new Set(r.lines.flatMap((line) => line.match(/^\s+deep ([a-z][a-z0-9-]*(?: \| [a-z][a-z0-9-]*)*)/)?.[1].split(' | ') ?? []))];
    for (const first of ['status', 'inbox', 'doctor', 'off', 'on', 'setup']) assert.ok(commands.includes(first), `deep --help --all lists no deep ${first}, so its commands were not read\n${r.shown}`);
    return commands;
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

export function cliRow() {
  const rows = readFileSync(join(ROOT, DESIGN), 'utf8').split(/\r?\n/).flatMap((line, i) => (/^\|\s*CLI\s*\|/.test(line) ? [{ number: i + 1, line }] : []));
  assert.equal(rows.length, 1, `${DESIGN} holds ${rows.length} table rows starting '| CLI |', not one`);
  const spans = [...rows[0].line.matchAll(/(`+)(.+?)\1/g)].map((m) => m[2].trim()).filter((code) => code.startsWith('deep '));
  const names = [...new Set(spans.flatMap((code) => code.slice(5).split('·').flatMap((part) => part.trim().split(/\s/)[0].split(/\\?\|/))).filter(Boolean))];
  assert.ok(names.length, `the CLI row (${DESIGN}:${rows[0].number}) names no command in code`);
  return { where: `${DESIGN}:${rows[0].number}`, names };
}
