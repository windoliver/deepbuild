// The app's surface inventory (#882, #1465): one row per panel the app's Rust source registers (`register_panel`), with
// its entry, the look's roles it draws with (`chrome.<role>`) and any color literal left in it, and one per page file in
// src/pages/ with a row in crates/deep-app/pages.json, written to crates/deep-app/inventory.json. `--check` writes nothing
// and fails, one `FAIL inventory:` line each, for a row that differs from a fresh one, is missing or is extra, and one
// `FAIL pages:` line each against the page table's rules. `--root <dir>` reads another checkout's app.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LITERAL } from './color-literal-guard.mjs';

const SOURCE = 'crates/deep-app/src';
const INVENTORY = 'crates/deep-app/inventory.json';

const at = process.argv.indexOf('--root');
if (at !== -1 && (!process.argv[at + 1] || process.argv[at + 1].startsWith('--'))) {
  console.log('BLOCKED inventory: --root takes a folder\n  Fix: node scripts/app-inventory.mjs [--check] [--root <checkout>]');
  process.exit(2);
}
const root = at === -1 ? fileURLToPath(new URL('../', import.meta.url)) : process.argv[at + 1];

const files = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? files(path) : name.endsWith('.rs') ? [path] : [];
});
const sources = files(join(root, SOURCE)).map((file) => ({ path: relative(root, file).replaceAll('\\', '/'), lines: readFileSync(file, 'utf8').split('\n') }));
const all = sources.flatMap(({ path, lines }) => lines.map((text, i) => ({ path, line: i + 1, text })));

/** A `const NAME: &str = "...";` anywhere in the app, a `pub const` first, so a test's own constant of that name
 * never stands for a panel's. */
const constant = (name) => {
  const found = all.map(({ text }) => [/^\s*pub const /.test(text), new RegExp(`const ${name}: &str = "([^"]+)"`).exec(text)?.[1]]).filter(([, v]) => v);
  return (found.find(([pub]) => pub) ?? found[0])?.[1];
};

/** The lines of `impl Render for <view>`'s body: from its line to the closing brace at its own indent. */
function render(view) {
  const start = all.findIndex(({ text }) => text.startsWith(`impl Render for ${view} {`));
  if (start === -1) return [];
  const end = all.findIndex(({ text, path }, i) => i > start && path === all[start].path && text === '}');
  return all.slice(start, end + 1);
}

/** For a `Shipped` view of `kind`: the render's lines before `match self.kind` and that kind's arm. */
function arm(kind) {
  const body = render('Shipped');
  const match = body.findIndex(({ text }) => text.includes('match self.kind'));
  const arms = body.map((l, i) => [i, /^(\s*)Kind::(\w+)(?:\(\w+\))? =>/.exec(l.text)]).filter(([i, m]) => m && i > match);
  const indent = Math.min(...arms.map(([, m]) => m[1].length));
  const top = arms.filter(([, m]) => m[1].length === indent);
  const k = top.findIndex(([, m]) => m[2] === kind);
  if (k === -1) return null;
  const end = top[k + 1]?.[0] ?? body.findLastIndex(({ text }) => /^\s*}\s*$/.test(text));
  return [...body.slice(0, match), ...body.slice(top[k][0], end)];
}

/** One panel's row from the lines that draw it. */
function row(panel, entry, lines) {
  const roles = [...new Set(lines.flatMap(({ text }) => [...text.matchAll(/\bchrome\.(\w+)/g)].map((m) => m[1])))].sort();
  const literals = lines.filter(({ text }) => !/^\s*\/\//.test(text) && LITERAL.test(text)).map(({ path, line, text }) => `${path}:${line}: ${text.trim()}`);
  return { panel, entry, roles, literals };
}

/** The view a registration's closure builds: `Shipped` of a kind, or another struct. */
function rowFor(panel, closure, kind) {
  const shipped = /Shipped::new\(Kind::(\w+)/.exec(closure)?.[1] ?? (/Shipped::new\(kind\b/.test(closure) ? kind : null);
  if (shipped) {
    const lines = arm(shipped) ?? [];
    const head = lines.find(({ text }) => text.includes(`Kind::${shipped} =>`)) ?? render('Shipped')[0];
    return row(panel, `${head?.path} Shipped, Kind::${shipped}`, lines);
  }
  const view = /cx\.new\(\|cx\|\s*(\w+)\s*\{/.exec(closure)?.[1] ?? /cx\.new\(\|cx\|\s*(\w+)::/.exec(closure)?.[1] ?? /Arc::new\((\w+)::new\(/.exec(closure)?.[1];
  const lines = render(view);
  return row(panel, lines.length ? `${lines[0].path} ${view}` : `${view}`, lines);
}

/** Every registration: `register_panel(cx, <name>, <closure>)`, over `Kind::ALL` when the name is `kind.name()`. */
function inventory() {
  const panels = [];
  all.forEach(({ text }, i) => {
    const call = /register_panel\(\s*cx,\s*([^,]+),(.*)$/.exec(text);
    if (!call) return;
    const closure = [call[2], ...all.slice(i + 1, i + 6).map((l) => l.text)].join('\n');
    const name = call[1].trim();
    if (name === 'kind.name()') {
      const kinds = /pub const ALL: \[Kind; \d+\] = \[([^\]]+)\]/s.exec(all.map((l) => l.text).join('\n'))?.[1].match(/Kind::(\w+)/g) ?? [];
      for (const kind of kinds.map((k) => k.slice(6))) {
        const constName = all.map(({ text }) => new RegExp(`^\\s*Kind::${kind} => (\\w+),`).exec(text)?.[1]).find(Boolean);
        panels.push(rowFor(constant(constName) ?? kind, closure, kind));
      }
      for (const { address, path, lines } of drawnPages()) panels.push(row(`deepbuild/${address}`, `${path} page`, [...(arm('Page') ?? []), ...lines.map((text, i) => ({ path, line: i + 1, text }))]));
    } else panels.push(rowFor(/^"(.+)"$/.exec(name)?.[1] ?? constant(name) ?? name, closure));
  });
  return panels.sort((a, b) => a.panel.localeCompare(b.panel));
}

const PAGES = 'crates/deep-app/pages.json';
const PAGE_FILES = `${SOURCE}/pages`;
const EMPTIES = { nothing: 'nothing here', reading: 'not read yet', unreachable: "couldn't check" };

function readPages() {
  try {
    return JSON.parse(readFileSync(join(root, PAGES), 'utf8'));
  } catch {
    return null;
  }
}

const drawnPages = () => (table?.pages ?? []).filter((page) => page.address).flatMap(({ name, address }) =>
  sources.filter(({ path, lines }) => pageOf(path) === name && lines.some((text) => text.startsWith('pub(super) fn page(')))
    .map(({ path, lines }) => ({ address, path, lines })));

const pageOf = (path) => /^crates\/deep-app\/src\/pages\/(\w+)\.rs$/.exec(path)?.[1].replaceAll('_', '-');

function pageRows(table) {
  const names = new Set((table?.pages ?? []).map((page) => page.name));
  return sources.filter(({ path }) => names.has(pageOf(path))).map(({ path, lines }) => {
    const { roles, literals } = row(null, null, lines.map((text, i) => ({ path, line: i + 1, text })));
    return { page: pageOf(path), entry: path, roles, literals };
  }).sort((a, b) => a.page.localeCompare(b.page));
}

function pageFindings(table) {
  if (!table) return [`FAIL pages: no readable ${PAGES}`];
  const rows = table.pages ?? [];
  const names = rows.map((page) => page.name);
  const words = JSON.parse(readFileSync(join(root, 'crates/deep-app/copy/en.json'), 'utf8'));
  const twice = [...new Set(names.filter((name, i) => names.indexOf(name) !== i))].map((name) => `FAIL pages: ${name} has more than one row in ${PAGES}`);
  const fileFindings = sources.map(({ path }) => pageOf(path)).filter((name) => name && !names.includes(name))
    .map((name) => `FAIL pages: ${name} has its file in ${PAGE_FILES} but no row in ${PAGES}`);
  const rowFindings = rows.flatMap((page) => [
    ...(Number.isInteger(page.issue) && page.issue > 0 ? [] : [`FAIL pages: ${page.name} has a row in ${PAGES} that no issue requires`]),
    ...Object.entries(EMPTIES).filter(([empty]) => !page.empties?.[empty]?.trim()).map(([empty, says]) => `FAIL pages: ${page.name} has no ${empty} empty (${says}) in ${PAGES}`),
    ...(page.reach?.length && page.reach.every((place) => ['view', 'commands'].includes(place)) ? [] : [`FAIL pages: ${page.name} is listed in neither the View menu nor ⌘K`]),
    ...(page.words === undefined || page.words in words ? [] : [`FAIL pages: ${page.name}'s words ${page.words} are not in the app's copy`]),
  ]);
  return [...twice, ...fileFindings, ...rowFindings];
}

function differences(key, fresh, committed) {
  const names = [...new Set([...fresh, ...committed].map((p) => p[key]))].sort();
  return names.flatMap((name) => {
    const [now, then] = [fresh, committed].map((list) => list.find((p) => p[key] === name));
    if (!then) return [`FAIL inventory: ${name} is drawn by the app but has no row in ${INVENTORY}`];
    if (!now) return [`FAIL inventory: ${name} has a row in ${INVENTORY} but the app no longer draws it`];
    return JSON.stringify(now) === JSON.stringify(then) ? [] : [`FAIL inventory: ${name}'s row differs from the app: ${JSON.stringify(now)}`];
  });
}

const table = readPages();
const fresh = { panels: inventory(), pages: pageRows(table) };
const file = join(root, INVENTORY);
if (!process.argv.includes('--check')) {
  writeFileSync(file, `${JSON.stringify(fresh, null, 2)}\n`);
  console.log(`PASS inventory: wrote ${INVENTORY}, ${fresh.panels.length} panels and ${fresh.pages.length} pages`);
} else {
  let committed = {};
  try {
    committed = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    console.log(`FAIL inventory: no readable ${INVENTORY}\n  Fix: node scripts/app-inventory.mjs`);
    process.exit(1);
  }
  const drift = [...differences('panel', fresh.panels, committed.panels ?? []), ...differences('page', fresh.pages, committed.pages ?? [])];
  const pages = pageFindings(table);
  for (const line of [...drift, ...pages]) console.log(line);
  if (drift.length) console.log('  Fix: regenerate the inventory with node scripts/app-inventory.mjs and commit it');
  if (pages.length) console.log(`  Fix: give each page one row in ${PAGES}, with the issue that requires it, its three empties' words and where a person finds it`);
  if (!drift.length && !pages.length) console.log(`PASS inventory: ${INVENTORY} matches the app's ${fresh.panels.length} panels and ${fresh.pages.length} pages`);
  process.exitCode = drift.length || pages.length ? 1 : 0;
}
