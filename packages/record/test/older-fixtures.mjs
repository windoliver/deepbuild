import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Database from 'better-sqlite3';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const FIXTURES = fileURLToPath(new URL('./fixtures/', import.meta.url));
const OLDER = join(FIXTURES, 'older');
const OLDER_FOLD = join(FIXTURES, 'older-fold');
const PACKAGES = ['contracts', 'evidence', 'record'];
const T0 = 1_760_013_451_000;
const FOLD_EVENTS = 1000;
const OPENED = 1_764_000_000_000;
const BUILDS = [
  ['01-554bebb6c', '554bebb6c'],
  ['02-5592207bc', '5592207bc'],
  ['03-805485f1d', '805485f1d'],
  ['04-f7090781d', 'f7090781d'],
  ['05-8424d64e2', '8424d64e2'],
  ['06-c9a73a032', 'c9a73a032'],
  ['07-fa0930126', 'fa0930126'],
  ['08-d8d4af485', 'd8d4af485'],
  ['09-9d0d58511', '9d0d58511'],
  ['10-e34816f67', 'e34816f67'],
  ['11-aa83057cf', 'aa83057cf'],
  ['12-0899f101d', '0899f101d'],
  ['13-a9f7667a9', 'a9f7667a9'],
  ['14-d3f53f4fa', 'd3f53f4fa'],
  ['15-e6d581869', 'e6d581869'],
  ['16-93ca52eda', '93ca52eda'],
  ['17-d806b1edc', 'd806b1edc'],
  ['18-50f9c14eb', '50f9c14eb'],
  ['19-bf4fde4c0', 'bf4fde4c0'],
  ['20-8f3ebdf4a', '8f3ebdf4a'],
  ['21-aff56680f', 'aff56680f'],
  ['22-57d9d7a1a', '57d9d7a1a'],
];
const FOLD_BUILD = '0899f101d';
const FOLD_PLANT = {
  file: 'packages/record/src/projections.ts',
  find: "this.up('commits', { sha: str(d.sha), session_id: e.session ?? sessionOf(e.subject), worktree: str(d.worktree), created: e.ts });",
  wrong: "this.up('commits', { sha: str(d.sha), session_id: e.session ?? sessionOf(e.subject), worktree: str(d.worktree), created: e.ts + 1 });",
};

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const base32 = (value, length) => {
  let s = '';
  let v = BigInt(value);
  for (let i = 0; i < length; i++) { s = CROCKFORD[Number(v & 31n)] + s; v >>= 5n; }
  return s;
};
const ulid = (ms, n) => base32(ms, 10) + base32(n, 16);

const run = (command, args, options = {}) => {
  const ran = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...options });
  if (ran.error) throw ran.error;
  return ran;
};
const git = (...args) => {
  const ran = run('git', ['-C', REPO, ...args]);
  if (ran.status !== 0) throw Error(`git ${args.join(' ')} exited ${ran.status}: ${ran.stderr}`);
  return ran.stdout;
};
const atCommit = (commit, path) => run('git', ['-C', REPO, 'cat-file', '-e', `${commit}:${path}`]).status === 0;

function scratch(name) {
  const root = join(tmpdir(), 'deep-older-fixtures.noindex');
  mkdirSync(root, { recursive: true });
  return mkdtempSync(join(root, `${name}-`));
}

function extract(source, dir) {
  const paths = [...PACKAGES.map((p) => `packages/${p}`), 'tsconfig.json', 'scripts/built-escapes.mjs'];
  if (source === 'worktree') {
    for (const path of paths) {
      if (!existsSync(join(REPO, path))) continue;
      cpSync(join(REPO, path), join(dir, path), { recursive: true, filter: (from) => !/(^|\/)(node_modules|dist)(\/|$)/.test(from.slice(REPO.length)) });
    }
    return `${git('rev-parse', 'HEAD').trim()}+worktree`;
  }
  const commit = git('rev-parse', '--verify', `${source}^{commit}`).trim();
  const tar = run('git', ['-C', REPO, 'archive', '--format=tar', commit, ...paths.filter((path) => atCommit(commit, path))], { encoding: 'buffer' });
  if (tar.status !== 0) throw Error(`git archive ${commit} exited ${tar.status}: ${tar.stderr}`);
  const untar = run('tar', ['-x', '-C', dir], { input: tar.stdout });
  if (untar.status !== 0) throw Error(`tar exited ${untar.status}: ${untar.stderr}`);
  return commit;
}

function linkModules(dir) {
  const modules = realpathSync(join(REPO, 'node_modules'));
  const into = join(dir, 'node_modules');
  mkdirSync(join(into, '@deepbuild'), { recursive: true });
  for (const entry of readdirSync(modules)) {
    if (entry === '@deepbuild') continue;
    symlinkSync(join(modules, entry), join(into, entry));
  }
  for (const p of PACKAGES) symlinkSync(join(dir, 'packages', p), join(into, '@deepbuild', p));
}

function plant(dir) {
  const file = join(dir, FOLD_PLANT.file);
  const text = readFileSync(file, 'utf8');
  const found = text.split(FOLD_PLANT.find).length - 1;
  if (found !== 1) throw Error(`the planted fold's line is in ${FOLD_PLANT.file} ${found} times, not once`);
  writeFileSync(file, text.replace(FOLD_PLANT.find, FOLD_PLANT.wrong));
}

function build(dir) {
  const env = { ...process.env, PATH: `${join(dir, 'node_modules', '.bin')}:${process.env.PATH}` };
  for (const p of PACKAGES) {
    const cwd = join(dir, 'packages', p);
    const ran = run('npm', ['run', 'build'], { cwd, env });
    if (ran.status === 0) continue;
    const said = `${ran.stdout}\n${ran.stderr}`.trim().split('\n').slice(-30).join('\n');
    if (!existsSync(join(cwd, 'dist', 'index.js'))) throw Error(`npm run build in packages/${p} exited ${ran.status} and wrote no dist/index.js:\n${said}`);
    process.stderr.write(`warning: npm run build in packages/${p} exited ${ran.status}; its dist was written, so the fixture uses it:\n${said}\n`);
  }
}

function eventKinds(dir) {
  const kinds = new Map();
  const folder = join(dir, 'packages', 'contracts', 'schemas');
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.json')).sort()) {
    const schema = JSON.parse(readFileSync(join(folder, file), 'utf8'));
    const kind = schema?.properties?.kind?.const;
    const v = schema?.properties?.v?.const;
    if (typeof kind === 'string' && typeof v === 'number') kinds.set(kind, [...(kinds.get(kind) ?? []), v].sort((a, b) => a - b));
  }
  return kinds;
}

const PLACEHOLDER_HOMES = [[/(?<![\w.-])\/Users\/you\//g, '/System/Volumes/Data/Users/you/'], [/(?<![\w.-])\/home\/you\//g, '/var/home/you/']];
const placeholderHomes = (text) => PLACEHOLDER_HOMES.reduce((t, [from, to]) => t.replace(from, to), text);

function examples(dir, kinds) {
  const folder = join(dir, 'packages', 'contracts', 'fixtures');
  const out = [];
  for (const [kind, versions] of kinds) {
    for (const v of versions) {
      const at = join(folder, `${kind}@${v}`);
      if (!existsSync(at)) continue;
      const first = readdirSync(at).filter((f) => f.endsWith('.json')).sort()[0];
      if (first) out.push(JSON.parse(placeholderHomes(readFileSync(join(at, first), 'utf8'))));
    }
  }
  const starts = out.filter((e) => e.kind === 'session.start');
  return [...starts, ...out.filter((e) => e.kind !== 'session.start')];
}

const SESSION = '01K74G1Z3X5V7T9R1P3N5M7K9H';
function planned(fixture, n) {
  const ts = T0 + n * 1000;
  const event = { v: fixture.v, id: ulid(ts, n), kind: fixture.kind, ts, data: fixture.data ?? {} };
  if (typeof fixture.subject === 'string') event.subject = fixture.subject;
  if (fixture.seq !== undefined) event.seq = String(BigInt(ts) * 1_000_000n);
  if (Array.isArray(fixture.evidence)) event.evidence = fixture.evidence;
  const connection = { writer: typeof fixture.writer === 'string' ? fixture.writer : 'core', actor: typeof fixture.actor === 'string' ? fixture.actor : 'you', scope: typeof fixture.scope === 'string' ? fixture.scope : 'you' };
  return { event, connections: [{ ...connection, session: SESSION }, connection] };
}

const APPENDER = `import { readFileSync, writeFileSync } from 'node:fs';
const [lib, path, planFile, outFile] = process.argv.slice(2);
const { openRecord } = await import(lib);
const plan = JSON.parse(readFileSync(planFile, 'utf8'));
let at = plan.t0;
const record = await openRecord({ path, now: () => at });
let kept = 0;
const refused = [];
for (const item of plan.events) {
  if (plan.want !== null && Number((await record.raw('SELECT count(*) AS n FROM events'))[0].n) >= plan.want) break;
  at = item.event.ts;
  let why = '';
  let done = false;
  for (const connection of item.connections) {
    try { await record.append(connection, item.event); done = true; break; } catch (error) { why = String(error && error.message ? error.message : error).slice(0, 300); }
  }
  if (done) kept++;
  else refused.push({ kind: item.event.kind, v: item.event.v, why });
}
await record.close();
writeFileSync(outFile, JSON.stringify({ kept, refused }));
`;

function write(dir, events, want) {
  const record = join(dir, 'record.db');
  writeFileSync(join(dir, 'plan.json'), JSON.stringify({ t0: T0, want, events }));
  writeFileSync(join(dir, 'append.mjs'), APPENDER);
  const lib = pathToFileURL(join(dir, 'packages', 'record', 'dist', 'index.js')).href;
  const ran = run(process.execPath, [join(dir, 'append.mjs'), lib, record, join(dir, 'plan.json'), join(dir, 'appended.json')], { cwd: dir });
  if (ran.status !== 0) throw Error(`writing the record exited ${ran.status}:\n${ran.stderr}`);
  const db = new Database(record);
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.pragma('journal_mode = DELETE');
  db.close();
  return { record, ...JSON.parse(readFileSync(join(dir, 'appended.json'), 'utf8')) };
}

const cell = (value) => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'bigint') return `int:${value}`;
  if (typeof value === 'number') return Number.isInteger(value) ? `int:${value}` : value;
  if (typeof value === 'string') return `text:${value}`;
  if (Buffer.isBuffer(value)) return `blob:${value.toString('hex')}`;
  return `other:${String(value)}`;
};

function tablesOf(file) {
  const db = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const all = db.prepare("SELECT name, sql FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all();
    const virtual = all.filter((t) => /^CREATE VIRTUAL TABLE/i.test(t.sql ?? '')).map((t) => t.name);
    const kept = all.filter((t) => !virtual.some((v) => t.name.startsWith(`${v}_`)));
    return kept.map((t) => ({ name: t.name, virtual: virtual.includes(t.name), columns: db.prepare('SELECT name FROM pragma_table_info(?)').all(t.name).map((c) => c.name) }));
  } finally {
    db.close();
  }
}

function dumpOf(file) {
  const tables = {};
  const db = new Database(file, { readonly: true, fileMustExist: true });
  db.defaultSafeIntegers(true);
  try {
    for (const t of tablesOf(file)) {
      if (t.virtual || t.name === 'meta') continue;
      const columns = t.columns;
      const rows = db.prepare(`SELECT ${columns.map((c) => `"${c}"`).join(', ')} FROM "${t.name}"`).raw(true).all().map((row) => row.map(cell));
      tables[t.name] = { columns, rows: rows.map((row) => JSON.stringify(row)).sort().map((row) => JSON.parse(row)) };
    }
  } finally {
    db.close();
  }
  return tables;
}

function shapeOf(file, kinds) {
  const tables = {};
  for (const t of tablesOf(file)) tables[t.name] = [...t.columns].sort();
  return { tables, kinds: Object.fromEntries([...kinds].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) };
}

function older(name, source) {
  const dir = scratch(name);
  try {
    const commit = extract(source, dir);
    linkModules(dir);
    build(dir);
    const kinds = eventKinds(dir);
    const events = examples(dir, kinds).map((fixture, n) => planned(fixture, n));
    const written = write(dir, events, null);
    if (written.kept === 0) throw Error(`build ${commit} recorded none of the ${events.length} example events`);
    const out = join(OLDER, name);
    rmSync(out, { recursive: true, force: true });
    mkdirSync(out, { recursive: true });
    copyFileSync(written.record, join(out, 'record.db'));
    writeFileSync(join(out, 'projection.json'), `${JSON.stringify({ commit, events: written.kept, tables: dumpOf(written.record) })}\n`);
    writeFileSync(join(out, 'shape.json'), `${JSON.stringify({ commit, ...shapeOf(written.record, kinds) })}\n`);
    process.stdout.write(`${name}: build ${commit}, ${written.kept} events recorded, ${written.refused.length} example events refused\n`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function olderFold(source) {
  const dir = scratch('fold');
  try {
    const commit = extract(source, dir);
    linkModules(dir);
    plant(dir);
    build(dir);
    const kinds = eventKinds(dir);
    const mixed = examples(dir, kinds);
    const commitMade = mixed.find((e) => e.kind === 'commit.made' && e.v === 1);
    if (!commitMade) throw Error(`build ${commit} has no commit.made@1 example`);
    const fill = Array.from({ length: FOLD_EVENTS }, (_, i) => ({ ...commitMade, data: { ...commitMade.data, sha: (i + 1).toString(16).padStart(40, '0') } }));
    const events = [...mixed, ...fill].map((fixture, n) => planned(fixture, n));
    const written = write(dir, events, FOLD_EVENTS);
    const recorded = new Database(written.record, { readonly: true }).prepare('SELECT count(*) AS n FROM events').get().n;
    if (recorded !== FOLD_EVENTS) throw Error(`build ${commit} with the planted fold recorded ${recorded} events, not ${FOLD_EVENTS}`);
    rmSync(OLDER_FOLD, { recursive: true, force: true });
    mkdirSync(OLDER_FOLD, { recursive: true });
    copyFileSync(written.record, join(OLDER_FOLD, 'record.db'));
    writeFileSync(join(OLDER_FOLD, 'projection.json'), `${JSON.stringify({ commit, plant: FOLD_PLANT, events: recorded, tables: dumpOf(written.record) })}\n`);
    process.stdout.write(`older-fold: build ${commit} with the planted fold, ${recorded} events recorded\n`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

async function reproject() {
  const { openRecord } = await import(pathToFileURL(join(REPO, 'packages/record/dist/index.js')).href);
  const head = git('rev-parse', 'HEAD').trim();
  for (const name of readdirSync(OLDER).sort()) {
    const dir = scratch(name);
    try {
      const copy = join(dir, 'record.db');
      copyFileSync(join(OLDER, name, 'record.db'), copy);
      const record = await openRecord({ path: copy, now: () => OPENED });
      await record.close();
      const was = JSON.parse(readFileSync(join(OLDER, name, 'projection.json'), 'utf8'));
      writeFileSync(join(OLDER, name, 'projection.json'), `${JSON.stringify({ commit: was.commit, replayedBy: head, events: was.events, tables: dumpOf(copy) })}\n`);
      process.stdout.write(`${name}: projection of build ${was.commit} replayed by ${head}\n`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [what, name, source] = process.argv.slice(2);
  if (what === 'all') {
    for (const [n, c] of BUILDS) older(n, c);
    olderFold(FOLD_BUILD);
    await reproject();
  } else if (what === 'older' && name && source) {
    older(name, source);
  } else if (what === 'reproject') {
    await reproject();
  } else if (what === 'fold') {
    olderFold(name ?? FOLD_BUILD);
  } else {
    process.stderr.write('usage: node packages/record/test/older-fixtures.mjs all | older <NN-name> <commit|worktree> | fold [commit] | reproject\n');
    process.exit(2);
  }
}
