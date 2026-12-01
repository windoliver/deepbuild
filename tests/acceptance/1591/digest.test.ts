import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { AC, NODE, NOW, REPO, removeTemps, requireRecordBuilt, tempDir } from './fixtures.ts';

afterAll(() => removeTemps());

const FOLD_FILE = 'src/projections.ts';
const FOLD_LINE = "this.up('commits', { sha: str(d.sha), session_id: e.session ?? sessionOf(e.subject), worktree: str(d.worktree), created: e.ts });";
const FOLD_CHANGED = "this.up('commits', { sha: str(d.sha), session_id: e.session ?? sessionOf(e.subject), worktree: str(d.worktree), created: e.ts + 1 });";
const COMMITS = 200;

const RUNNER = `import { readFileSync, writeFileSync } from 'node:fs';
const [lib, op, path, out, count, now] = process.argv.slice(2);
const { openRecord, PROJECTIONS } = await import(lib);
let told = 0;
const record = await openRecord({ path, now: () => Number(now), replaying: (at) => { if (at === undefined) told++; } });
if (op === 'write') {
  const core = { writer: 'core', actor: 'you', scope: 'you' };
  for (let i = 1; i <= Number(count); i++) {
    const ts = Number(now) + i;
    let id = '';
    for (let v = i, k = 0; k < 16; k++, v = Math.floor(v / 32)) id = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'[v % 32] + id;
    id = '01K74FKZVK' + id;
    await record.append(core, { v: 1, id, kind: 'commit.made', ts, subject: 'session:01K74G1Z3X5V7T9R1P3N5M7K9H', data: { sha: i.toString(16).padStart(40, '0'), worktree: '/work/app', branch: 'main' } });
  }
}
if (op === 'replay') await record.rebuild();
const tables = {};
if (op !== 'write') for (const name of PROJECTIONS) tables[name] = (await record.table(name)).rows;
await record.close();
writeFileSync(out, JSON.stringify({ told, tables }, (_, v) => (typeof v === 'bigint' ? v + 'n' : v)));
`;

function tree(dir: string, change: boolean): string {
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  copyFileSync(join(REPO, 'tsconfig.json'), join(dir, 'tsconfig.json'));
  copyFileSync(join(REPO, 'scripts/built-escapes.mjs'), join(dir, 'scripts/built-escapes.mjs'));
  symlinkSync(realpathSync(join(REPO, 'node_modules')), join(dir, 'node_modules'));
  const pkg = join(dir, 'packages/record');
  const from = join(REPO, 'packages/record');
  cpSync(from, pkg, { recursive: true, filter: (path) => !/^\/(dist|test|node_modules)(\/|$)/.test(path.slice(from.length)) });
  if (change) {
    const file = join(pkg, FOLD_FILE);
    const text = readFileSync(file, 'utf8');
    const found = text.split(FOLD_LINE).length - 1;
    if (found !== 1) throw Error(`BLOCKED: the fold line this test changes is in packages/record/${FOLD_FILE} ${found} times, not once: ${FOLD_LINE}`);
    writeFileSync(file, text.replace(FOLD_LINE, FOLD_CHANGED));
  }
  // deadline: a build that hangs fails the test instead of holding the run
  const built = spawnSync('npm', ['run', 'build'], { cwd: pkg, encoding: 'utf8', timeout: 300_000, env: { ...process.env, PATH: `${join(REPO, 'node_modules/.bin')}:${process.env.PATH}` } });
  if (built.status !== 0) throw Error(`npm run build of packages/record in a copy${change ? ' whose fold changed' : ''} exited ${built.status}: ${`${built.stdout}\n${built.stderr}`.trim().split('\n').slice(-20).join('\n')}`);
  return pathToFileURL(join(pkg, 'dist/index.js')).href;
}

function run(dir: string, lib: string, op: 'write' | 'open' | 'replay', path: string): { told: number; tables: Record<string, unknown[]> } {
  const out = join(dir, `${op}-${Math.random().toString(36).slice(2)}.json`);
  // deadline: a record that never opens fails the test instead of holding the run
  const ran = spawnSync(NODE, [join(dir, 'runner.mjs'), lib, op, path, out, String(COMMITS), String(NOW)], { cwd: dir, encoding: 'utf8', timeout: 300_000 });
  if (ran.status !== 0 || !existsSync(out)) throw Error(`the ${op} of the record exited ${ran.status}: ${ran.stderr.slice(-2000)}`);
  return JSON.parse(readFileSync(out, 'utf8')) as { told: number; tables: Record<string, unknown[]> };
}

describe("the record's digest of the fold's built code", () => {
  // deadline: two builds of packages/record and three opens, bounded so a hang fails
  it(`${AC.typed} a record a build wrote is rebuilt by a build whose fold's code changed, so it serves the changed fold's rows`, async () => {
    requireRecordBuilt();
    if (!existsSync(join(REPO, 'packages/contracts/dist/index.js'))) throw Error('BLOCKED: packages/contracts is not built; run npm run build --workspaces first');
    const dir = tempDir('d1591-fold-');
    writeFileSync(join(dir, 'runner.mjs'), RUNNER);
    const before = tree(join(dir, 'a'), false);
    const changed = tree(join(dir, 'b'), true);
    const record = join(dir, 'written.db');
    run(dir, before, 'write', record);
    const opened = join(dir, 'opened.db');
    const replayed = join(dir, 'replayed.db');
    copyFileSync(record, opened);
    copyFileSync(record, replayed);
    const served = run(dir, changed, 'open', opened);
    const fresh = run(dir, changed, 'replay', replayed);
    const differs = Object.keys(fresh.tables).find((name) => JSON.stringify(served.tables[name]) !== JSON.stringify(fresh.tables[name]));
    expect(differs, `after the fold's code changed, the record serves the old fold's rows of ${differs}; a stored digest that doesn't follow the fold's built code never rebuilds it`).toBeUndefined();
    expect(served.told, 'the changed build rebuilt the record once at its open').toBe(1);
  }, 900_000);
});
