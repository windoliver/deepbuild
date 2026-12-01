import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const SOURCE = 'crates/deep-app/src';
const VIEW = `${SOURCE}/commands.rs`;
const PLANT = '        if decorations.is_none() { return div().id("commands"); }';
const made: string[] = [];
afterAll(() => { for (const dir of made) rmSync(dir, { recursive: true, force: true }); });

interface Linted { code: number | null; findings: string[]; said: string }
function lint(root?: string): Linted {
  const ran = spawnSync(process.execPath, [join(REPO, 'scripts/render-lint.mjs'), ...(root ? ['--root', root] : [])], { cwd: REPO, encoding: 'utf8' });
  const said = `${ran.stdout}${ran.stderr}`;
  return { code: ran.status, findings: said.split('\n').filter((line) => line.startsWith('FAIL render:')), said };
}
function copy(): string {
  const root = mkdtempSync(join(tmpdir(), 'da1454r-lint-'));
  made.push(root);
  cpSync(join(REPO, SOURCE), join(root, SOURCE), { recursive: true });
  return root;
}
function plant(root: string): number {
  const file = join(root, VIEW);
  const lines = readFileSync(file, 'utf8').split('\n');
  const view = lines.findIndex((line) => /^impl Render for \w+ \{$/.test(line));
  const render = lines.findIndex((line, at) => at > view && /^    fn render\(/.test(line) && line.trimEnd().endsWith('{'));
  if (view < 0 || render < 0) throw Error(`BLOCKED: ${VIEW} holds no impl Render for a view with a one-line fn render to plant in`);
  lines.splice(render + 1, 0, PLANT);
  writeFileSync(file, lines.join('\n'));
  return render + 2;
}

describe('#1454.cbcbeda8 render holds no branch on fixture state', () => {
  it('#1454.cbcbeda8 the render lint finds no read of fixture state in any view\'s render of the app\'s source, and says PASS', () => {
    const ran = lint();
    expect(ran.findings, `#1454.cbcbeda8 the app's render reads fixture state:\n${ran.said}`).toEqual([]);
    expect([ran.code, ran.said.includes('PASS render')], `#1454.cbcbeda8 the lint on the app's source said:\n${ran.said}`).toEqual([0, true]);
  });

  it('#1454.cbcbeda8 a decorations.is_none() planted in a view\'s render fails the lint, naming the file and the line, and the same source without it passes', () => {
    const clean = lint(copy());
    expect([clean.code, clean.findings], `#1454.cbcbeda8 a copy of the app's source, nothing planted, said:\n${clean.said}`).toEqual([0, []]);
    const root = copy();
    const line = plant(root);
    const ran = lint(root);
    const named = ran.findings.filter((finding) => finding.startsWith(`FAIL render: ${VIEW}:${line}:`));
    expect([ran.code, named.length, ran.findings.length], `#1454.cbcbeda8 the planted ${VIEW}:${line} must fail the lint, alone and by its line; it said:\n${ran.said}`).toEqual([1, 1, 1]);
  });
});
