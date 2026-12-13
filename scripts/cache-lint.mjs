// The cache lint (#1431, #3526; technical design: Numbers version 0 has to hold, "The app's footprint"): every
// long-lived cache declares a bound in entries and in bytes, `// cache: entries <bound>, bytes <bound>`, on the line
// that holds it or in the unbroken run of comment and attribute lines just above it; a table filled once at start may
// declare `// fixed: <what fills it, once>` instead. A holder is found by its shape: a `static` or `thread_local!` item
// whose type holds a map, a set, a vector or a string behind a lock or a cell, and each `Box::leak`, in the non-test
// code of every crate the app, the GPU layer, deep-show and the player link. Each field or static of type `Kept<...>`
// and each holder in NAMED declares both bounds. A cache is named `<Type>::<field>` for a field and by its own name for
// a static. One `FAIL cache: <path>:<line>: ...` line per finding, or one `PASS cache: ...` line; exit 1 on a finding.
// It reads the Rust files under crates/ and vendor/; `--root <dir>` checks another checkout.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { stripRust } from './rust-source.mjs';
import { lintRoot } from './lint-root.mjs';

const { root, needs, some } = lintRoot('cache', 'cache-lint');
needs('crates');

// The holders named by hand, each a cache that must declare its bounds where its file is: a struct's fields, or
// statics (struct null). A holder that changes type is still found here.
const NAMED = [
  ['crates/deep-marks-render/src/macos.rs', 'Session', ['images', 'placed', 'resampled']],
  ['crates/deep-app/src/show.rs', 'CanvasPanel', ['pictures']],
  ['crates/deep-gpu-layer/src/textures.rs', 'Made', ['ready']],
  ['crates/deep-scene3d-render/src/renderer.rs', 'Renderer', ['meshes']],
  ['crates/deep-scene3d-render/src/maps.rs', 'Store', ['textures', 'groups']],
  ['crates/deep-scene3d-render/src/proxy.rs', null, ['PROXIES']],
  ['crates/deep-shell/src/ui/render.rs', 'Renderer', ['images']],
  ['crates/deep-canvas-scene3d/src/memo.rs', 'Memo', ['ies']],
];
const PROCESSES = ['deep-app', 'deep-gpu-layer', 'deep-show', 'deep-player'];

const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const path = join(dir, entry.name);
  if (entry.isDirectory()) return entry.name === 'target' ? [] : files(path);
  return entry.name.endsWith('.rs') ? [path] : [];
});

function linkedCrates() {
  const linked = new Set();
  const visit = (name) => {
    const manifest = join(root, 'crates', name, 'Cargo.toml');
    if (linked.has(name) || !existsSync(manifest)) return;
    linked.add(name);
    const tables = readFileSync(manifest, 'utf8').split(/^\[/m).filter((t) => /^(?:target\.[^\]]*\.)?dependencies\]/.test(t));
    for (const table of tables) for (const m of table.matchAll(/path\s*=\s*"\.\.\/([\w-]+)"/g)) visit(m[1]);
  };
  PROCESSES.forEach(visit);
  return linked;
}

const CFG_TEST = /#\s*\[\s*cfg\s*\(\s*test\s*\)\s*\]\s*(?:#\s*\[[^\]]*\]\s*)*/g;
const VISIBLE = String.raw`(?:pub(?:\s*\([^)]*\))?\s+)?`;

function testModules(crateFiles) {
  const modules = [];
  for (const file of crateFiles) {
    const code = stripRust(readFileSync(file, 'utf8'));
    const name = file.split(sep).at(-1);
    const home = /^(?:lib|main|mod)\.rs$/.test(name) ? dirname(file) : join(dirname(file), name.slice(0, -3));
    for (const m of code.matchAll(CFG_TEST)) {
      const module = new RegExp(String.raw`^${VISIBLE}mod\s+(\w+)\s*;`).exec(code.slice(m.index + m[0].length))?.[1];
      if (module) modules.push(join(home, module));
    }
  }
  return modules;
}

function testSpans(code) {
  const spans = [];
  for (const m of code.matchAll(CFG_TEST)) {
    let end = m.index + m[0].length;
    for (let depth = 0; end < code.length; end++) {
      if ('([{'.includes(code[end])) depth++;
      else if (')]}'.includes(code[end]) && --depth === 0 && code[end] === '}') break;
      else if (code[end] === ';' && depth === 0) break;
    }
    spans.push([m.index, end + 1]);
  }
  return spans;
}

const DECLARATION = /^\s*\/\/\/?\s*cache:(.*)$/;
const FIXED = /^\s*\/\/\/?\s*fixed:\s*\S/;
const BOUND = /^(entries|bytes)\s+\S/;
const COMMENT_OR_ATTRIBUTE = /^\s*(\/\/|#\[|#!\[)/;
const STATIC = new RegExp(String.raw`^\s*${VISIBLE}(?:static|const)\s+(?:mut\s+)?([A-Za-z_]\w*)`);
const FIELD = new RegExp(String.raw`^\s*${VISIBLE}([A-Za-z_]\w*)\s*:(?!:)`);
const KEPT = /\bKept</;
const SHAPED = /\bstatic\s+(?:mut\s+)?([A-Za-z_]\w*)\s*:([^=;]*)/g;
const COLLECTION = /\b(?:HashMap|BTreeMap|HashSet|BTreeSet|Vec|VecDeque|BinaryHeap|LinkedList|String|Kept)\b/;
const LOCK_OR_CELL = /\b(?:Mutex|RwLock|RefCell|Cell|OnceCell|OnceLock|LazyCell|LazyLock|Lazy)\b/;
const LEAK = /\bBox\s*::\s*leak\b/g;
const ALIAS = /\btype\s+([A-Za-z_]\w*)(?:<[^=;]*>)?\s*=\s*([^;]*);/g;

/** A comment's `cache:` declaration: which bounds it gives, or null when it is prose that only starts with "cache:". */
function declaration(comment) {
  if (FIXED.test(comment)) return { fixed: true };
  const m = DECLARATION.exec(comment);
  if (!m) return null;
  const parts = m[1].split(',').map((p) => p.trim()).filter(Boolean);
  const bounds = parts.filter((p) => BOUND.test(p));
  if (parts.length && !bounds.length) return null;
  return { entries: bounds.some((p) => p.startsWith('entries')), bytes: bounds.some((p) => p.startsWith('bytes')) };
}

/** What a code line holds, as a cache is named: `<Type>::<field>` for a struct's field, a static's own name. */
function holder(code, owner) {
  const item = STATIC.exec(code);
  if (item) return { name: item[1], ident: item[1], kind: 'static' };
  const field = FIELD.exec(code);
  if (field && owner && !/^\s*(let|fn|pub fn|use|type|impl|return)\b/.test(code)) {
    return { name: `${owner}::${field[1]}`, ident: field[1], kind: 'field' };
  }
  const word = /[A-Za-z_]\w*/.exec(code);
  return { name: word ? word[0] : '?', ident: word ? word[0] : '?', kind: 'other' };
}

const findings = [];
let declared = 0;
const found = { shape: 0, leaks: 0, named: 0 };
const linked = linkedCrates();
const scanned = some(['crates', 'vendor'].map((d) => join(root, d)).filter((d) => existsSync(d)).flatMap(files), 'Rust file under crates or vendor');
const byCrate = Map.groupBy(scanned, (file) => relative(root, file).split(sep).slice(0, 2).join('/'));
const tests = new Set();
for (const [crate, crateFiles] of byCrate) {
  if (!crate.startsWith('crates/') || !linked.has(crate.slice('crates/'.length))) continue;
  const modules = testModules(crateFiles);
  for (const file of crateFiles) {
    const inCrate = relative(join(root, crate), file).split(sep);
    if (inCrate[0] !== 'src' || modules.some((m) => file === `${m}.rs` || file.startsWith(m + sep))) tests.add(file);
  }
}
for (const file of scanned) {
  const path = relative(root, file).split(sep).join('/');
  const text = readFileSync(file, 'utf8');
  // Comments kept, strings blanked: a `// cache:` inside a string declares nothing.
  const lines = stripRust(text, { keepComments: true }).split('\n');
  const code = stripRust(text).split('\n');
  // The struct each line is in, by its braces' depth.
  const owners = [];
  let owner = null;
  let depth = 0;
  let ownerDepth = -1;
  for (const line of code) {
    const struct = /^\s*(?:pub(?:\([^)]*\))?\s+)?struct\s+(\w+)[^;]*\{/.exec(line);
    if (struct && owner === null) {
      owner = struct[1];
      ownerDepth = depth;
    }
    owners.push(owner);
    depth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
    if (owner !== null && depth <= ownerDepth) owner = null;
  }
  const declares = new Set();
  const fixed = new Set();
  for (const [i, line] of lines.entries()) {
    const comment = line.indexOf('//');
    if (comment < 0) continue;
    const said = declaration(line.slice(comment));
    if (!said) continue;
    // On the holder's own line, or above it: the first line after the run of comments and attributes.
    let at = i;
    if (!code[i].trim()) {
      at = i + 1;
      while (at < lines.length && (COMMENT_OR_ATTRIBUTE.test(lines[at]) || !code[at].trim())) at++;
    }
    declared++;
    if (said.fixed) {
      fixed.add(at);
      continue;
    }
    declares.add(at);
    if (!said.entries || !said.bytes) {
      const has = said.bytes ? 'a byte bound and no entry bound' : said.entries ? 'an entry bound and no byte bound' : 'no bound';
      findings.push(`${path}:${i + 1}: ${holder(code[at] ?? '', owners[at]).name} declares ${has}; a long-lived cache declares both, in entries and in bytes`);
    }
  }
  const named = NAMED.filter(([file]) => file === path);
  const seen = new Set();
  for (const [i, line] of code.entries()) {
    const h = holder(line, owners[i]);
    if (h.kind === 'other') continue;
    const issue = named.some(([, struct, holders]) => holders.includes(h.ident) && (struct === null ? h.kind === 'static' : h.name === `${struct}::${h.ident}`));
    if (issue) seen.add(h.name);
    if ((issue || KEPT.test(line)) && !declares.has(i)) {
      findings.push(`${path}:${i + 1}: ${h.name} declares no bounds; a long-lived cache declares a bound in entries and in bytes (// cache: entries <n>, bytes <n>)`);
    }
  }
  found.named += seen.size;
  for (const [, struct, holders] of named) {
    for (const name of holders.map((h) => (struct ? `${struct}::${h}` : h)).filter((n) => !seen.has(n))) {
      findings.push(`${path}:1: ${name}, a named holder, isn't in this file; move its name in scripts/cache-lint.mjs with it`);
    }
  }
  const crate = path.split('/').slice(0, 2).join('/');
  if (!crate.startsWith('crates/') || !linked.has(crate.slice('crates/'.length)) || tests.has(file)) continue;
  const whole = code.join('\n');
  const spans = testSpans(whole);
  const lineAt = (index) => whole.slice(0, index).split('\n').length - 1;
  const live = (index) => !spans.some(([from, to]) => index >= from && index < to);
  const undeclared = (i) => !declares.has(i) && !fixed.has(i);
  const aliases = new Map([...whole.matchAll(ALIAS)].map((a) => [a[1], a[2]]));
  const spelled = (type, depth = 3) =>
    depth ? spelled(type.replace(/\b[A-Za-z_]\w*\b/g, (w) => (aliases.has(w) ? `${w}<${aliases.get(w)}>` : w)), depth - 1) : type;
  for (const m of whole.matchAll(SHAPED)) {
    const type = spelled(m[2]);
    if (!live(m.index) || !COLLECTION.test(type) || !LOCK_OR_CELL.test(type)) continue;
    found.shape++;
    const i = lineAt(m.index);
    if (undeclared(i)) {
      findings.push(`${path}:${i + 1}: ${m[1]}, a static holding a collection behind a lock or a cell, declares neither bounds nor what fills it (// cache: entries <n>, bytes <n>, or // fixed: <what fills it, once>)`);
    }
  }
  for (const m of whole.matchAll(LEAK)) {
    if (!live(m.index)) continue;
    found.leaks++;
    const i = lineAt(m.index);
    if (undeclared(i)) {
      findings.push(`${path}:${i + 1}: Box::leak, a holder for the process's life, declares neither bounds nor what fills it (// cache: entries <n>, bytes <n>, or // fixed: <what fills it, once>)`);
    }
  }
}

for (const f of findings) console.log(`FAIL cache: ${f}`);
if (findings.length) {
  console.log('  Fix: declare both bounds on the cache, `// cache: entries <n>, bytes <n>`, and hold it to them, or `// fixed: <what fills it, once>` on a table filled once at start.');
  process.exit(1);
}
console.log(`PASS cache: ${found.shape + found.leaks} holders found by shape (${found.shape} statics, ${found.leaks} Box::leak calls) and ${found.named} by name declare their bounds or what fills them once; ${declared} declarations in ${scanned.length} files read`);
