import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { NOW, REPO, buildPair } from './fixture.mjs';

export { REPO };
export const ID = {
  pair: '#3545.327bd924',
  since: '#3545.9a2cefe1',
  planted: '#3545.1313c980',
  equal: '#3545.3fdb0ab2',
  design: '#3545.5ca0558c',
  budget: '#3545.e9dfc29b',
};
export const LIMIT = 1.1;
export const CLI = join(REPO, 'packages', 'cli', 'dist', 'main.js');
export const ROWS = fileURLToPath(new URL('./rows.cjs', import.meta.url));
export const GOLDEN = fileURLToPath(new URL('./golden/', import.meta.url));
export const NODE = process.execPath;

export function scratch(t) {
  const base = realpathSync(mkdtempSync('/tmp/r3545-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  return base;
}

export async function pair(t) {
  const base = scratch(t);
  const built = await buildPair(join(base, 'p'));
  return { base, ...built };
}

export function envFor(home, extra = {}) {
  const env = {
    PATH: `${dirname(NODE)}:/usr/bin:/bin:/usr/sbin:/sbin`,
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    XDG_CACHE_HOME: join(home, '.cache'),
    CODEX_HOME: join(home, '.codex'),
    LC_ALL: 'C',
    TZ: 'UTC',
    NO_COLOR: '1',
    READS_NOW_3545: String(NOW),
  };
  for (const [key, value] of Object.entries(extra)) if (value !== undefined) env[key] = value;
  return env;
}

export function run(args, env) {
  return new Promise((done) => {
    const child = spawn(NODE, ['--require', ROWS, CLI, ...args], { cwd: env.HOME, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d) => (stderr = (stderr + d).slice(-20_000)));
    child.on('error', (error) => done({ code: null, stdout, stderr: `${stderr}${error.message}` }));
    child.on('close', (code) => done({ code, stdout, stderr }));
  });
}

export function rowsOf(log, from = 0, to = Infinity) {
  const bytes = existsSync(log) ? readFileSync(log) : Buffer.alloc(0);
  const defined = new Map();
  const counted = new Map();
  let at = 0;
  for (const line of bytes.toString('utf8').split('\n')) {
    const start = at;
    at += Buffer.byteLength(line) + 1;
    if (!line) continue;
    const entry = JSON.parse(line);
    if (entry.define) {
      defined.set(entry.define, entry);
      continue;
    }
    if (start < from || start >= to) continue;
    const { at: where, sql } = defined.get(entry.of) ?? { at: 'unknown', sql: '' };
    const held = counted.get(where) ?? { rows: 0, runs: 0, sql };
    held.rows += entry.rows;
    held.runs += 1;
    counted.set(where, held);
  }
  return counted;
}

export const sizeOf = (log) => (existsSync(log) ? readFileSync(log).length : 0);
export const total = (counted) => [...counted.values()].reduce((sum, { rows }) => sum + rows, 0);
export const sqlsOf = (log) => [...new Set((existsSync(log) ? readFileSync(log, 'utf8') : '').split('\n').filter(Boolean).map((line) => JSON.parse(line)).filter((entry) => entry.define).map((entry) => `${entry.at}\t${entry.sql}`))];

export function grown(newer, older) {
  return [...new Set([...newer.keys(), ...older.keys()])]
    .map((where) => ({ where, sql: (older.get(where) ?? newer.get(where)).sql, newer: newer.get(where)?.rows ?? 0, older: older.get(where)?.rows ?? 0 }))
    .filter((s) => s.older > LIMIT * s.newer)
    .sort((a, b) => b.older - b.newer - (a.older - a.newer));
}

export function pairMessage(surface, newer, older) {
  const n = total(newer);
  const o = total(older);
  const lines = grown(newer, older).map((s) => `  ${s.where}: ${s.older} rows on the older record, ${s.newer} on the newer: ${s.sql.slice(0, 160)}`);
  return `${surface} returns ${o} rows on the older record and ${n} on the newer (${n ? (o / n).toFixed(2) : 'no rows'}x; at most ${LIMIT}x). The statements that grew:\n${lines.join('\n') || '  none by itself'}`;
}

export function within(newer, older) {
  return total(older) <= LIMIT * total(newer);
}

export const golden = (name) => readFileSync(join(GOLDEN, name), 'utf8');

export function deepHook() {
  try {
    const pkg = execFileSync(NODE, ['-e', `console.log(require.resolve('@deepbuild/deep-hook-${process.platform}-${process.arch}/package.json'))`], { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const hook = join(dirname(pkg), 'bin', 'deep-hook');
    if (existsSync(hook)) return hook;
  } catch {
    return ['release', 'debug'].map((profile) => join(REPO, 'target', profile, 'deep-hook')).find((file) => existsSync(file));
  }
  return ['release', 'debug'].map((profile) => join(REPO, 'target', profile, 'deep-hook')).find((file) => existsSync(file));
}

export function startHub(home, log) {
  const confirm = join(home, 'confirm');
  writeFileSync(confirm, 'confirmed\n');
  const env = envFor(home, { READS_LOG_3545: log, DEEP_HUB_TEST_CONFIRM: confirm });
  const child = spawn(NODE, ['--require', ROWS, CLI, 'hub', 'run'], { cwd: home, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.setEncoding('utf8').on('data', (d) => (stderr = (stderr + d).slice(-20_000)));
  const exited = new Promise((done) => child.on('close', (code) => done(code)));
  const ready = new Promise((done) => {
    let out = '';
    child.stdout.setEncoding('utf8').on('data', (d) => {
      out += d;
      const at = out.indexOf('\n');
      if (at >= 0) {
        let line;
        try {
          line = JSON.parse(out.slice(0, at));
        } catch {
          line = undefined;
        }
        done(line);
      }
    });
    exited.then(() => done(undefined));
  });
  const stop = async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await exited;
  };
  return { child, ready, exited, stop, stderr: () => stderr, root: join(home, '.deepbuild') };
}

export function call(socket, token, method, params) {
  return new Promise((done, fail) => {
    const sock = net.connect(socket);
    let buffer = '';
    let step = 0;
    sock.setEncoding('utf8');
    sock.on('error', fail);
    sock.on('data', (chunk) => {
      buffer += chunk;
      let at;
      while ((at = buffer.indexOf('\n')) >= 0) {
        const line = JSON.parse(buffer.slice(0, at));
        buffer = buffer.slice(at + 1);
        if (step === 0) {
          step = 1;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if (step === 1 && line.role !== undefined) {
          step = 2;
          sock.write(`${JSON.stringify({ v: 1, id: 1, method, params })}\n`);
        } else if (step === 1 && line.error) {
          sock.destroy();
          fail(Error(`the hub refused the hello: ${JSON.stringify(line.error)}`));
        } else if (step === 2 && line.id === 1) {
          sock.destroy();
          if (line.error) fail(Error(`${method} refused: ${JSON.stringify(line.error)}`));
          else done(line.result);
        }
      }
    });
  });
}

export function clone(home) {
  const repo = join(home, 'src', 'shop');
  mkdirSync(repo, { recursive: true });
  const git = (...args) => execFileSync('/usr/bin/git', ['-C', repo, ...args], { env: { PATH: '/usr/bin:/bin', HOME: home, GIT_CONFIG_NOSYSTEM: '1' }, stdio: 'ignore' });
  git('init', '-q', '-b', 'main');
  git('remote', 'add', 'origin', 'https://github.com/octo/shop.git');
  return repo;
}

export function readLedger(root, sql) {
  const out = execFileSync(NODE, ['-e', `const D=require(require.resolve('better-sqlite3',{paths:[${JSON.stringify(join(REPO, 'packages', 'record'))}]}));const db=new D(process.argv[1],{readonly:true,fileMustExist:true});process.stdout.write(JSON.stringify(db.prepare(process.argv[2]).all()));`, join(root, 'ledger.db'), sql], { encoding: 'utf8', maxBuffer: 1 << 28 });
  return JSON.parse(out);
}

export function plans(root, sqls) {
  const out = execFileSync(NODE, ['-e', `const D=require(require.resolve('better-sqlite3',{paths:[${JSON.stringify(join(REPO, 'packages', 'record'))}]}));const db=new D(process.argv[1],{readonly:true,fileMustExist:true});const sqls=JSON.parse(process.argv[2]);process.stdout.write(JSON.stringify(sqls.map((sql)=>{try{const n=(sql.match(/\\?/g)||[]).length;return db.prepare('EXPLAIN QUERY PLAN '+sql).all(...Array(n).fill(null)).map((r)=>r.detail);}catch(e){return ['UNPLANNED '+e.message];}})));`, join(root, 'ledger.db'), JSON.stringify(sqls)], { encoding: 'utf8', maxBuffer: 1 << 28 });
  return JSON.parse(out);
}

export function shown(r) {
  return `exit ${r.code}\n--- stdout\n${r.stdout.slice(-2000)}\n--- stderr\n${r.stderr.slice(-2000)}`;
}
