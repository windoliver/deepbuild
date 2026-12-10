import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const HERE = fileURLToPath(new URL('./', import.meta.url));
export const AC1 = '#1425.3d839088';
export const AC3 = '#1425.229fbfbb';
export const MODULE = '@deepbuild/panel';
export const SAMPLE = 'docs/extension-guide/plugin/panel';
export const PANELS = [
  '338-canvas', '338-cap20', '338-drop-folded', '338-hide-newest', '338-home', '338-line',
  '338-list-superseded', '338-needs-you', '338-sidebar', '338-tab', 'claude-code', 'codex',
];
export const TREES = [...PANELS.map((name) => [name, `crates/deep-app/panels/${name}`]), ['sample', SAMPLE]];
export const SLOTS = [
  ['338-canvas', 'canvas'], ['338-cap20', 'needs-you'], ['338-drop-folded', 'needs-you'], ['338-hide-newest', 'needs-you'],
  ['338-home', 'home'], ['338-line', 'line'], ['338-list-superseded', 'needs-you'], ['338-needs-you', 'needs-you'],
  ['338-sidebar', 'sidebar'], ['338-tab', 'tab'],
];
export const RECORD = 'docs/spikes/338/fixtures/needs-you.events.jsonl';
export const baseTrees = () => JSON.parse(readFileSync(join(HERE, 'base-trees.json'), 'utf8'));

const blocked = (why) => assert.fail(`BLOCKED: ${why}`);
export const scratch = (name) => mkdtempSync(join(tmpdir(), `deep-1425-4375-${name}-`));

let app;
let unbuilt;
export function appWithRuntime() {
  if (app) return app;
  if (unbuilt) blocked(unbuilt);
  const result = spawnSync('cargo', ['build', '--release', '--locked', '-p', 'deep-panel-runtime', '-p', 'deep-app', '--features', 'deep-app/panel-check', '--message-format=json'], { cwd: REPO, encoding: 'utf8', maxBuffer: 1024 ** 3 });
  if (result.error || result.status !== 0) {
    unbuilt = `cargo build --release --locked -p deep-panel-runtime -p deep-app --features deep-app/panel-check failed: ${result.error?.message ?? result.stderr.trim().split('\n').slice(-1).join(' | ')}`;
    blocked(unbuilt);
  }
  const artifact = result.stdout.split('\n').filter((line) => line.startsWith('{')).map((line) => JSON.parse(line))
    .find((message) => message.reason === 'compiler-artifact' && message.target?.name === 'deep-app' && message.executable);
  if (!artifact) blocked('cargo built no deep-app executable');
  app = artifact.executable;
  return app;
}

export function imports(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' ')).replace(/(^|[^:"'`])\/\/[^\n]*/g, '$1');
  const patterns = [
    /\b(?:import|export)\s[^'"`;]*?\bfrom\s*(['"])([^'"]+)\1/g,
    /\bimport\s*(['"])([^'"]+)\1/g,
    /\bimport\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g,
    /\brequire\s*\(\s*(['"`])([^'"`]+)\1\s*\)/g,
  ];
  return patterns.flatMap((pattern) => [...code.matchAll(pattern)].map((m) => {
    const at = m.index + m[0].lastIndexOf(m[2]);
    return { specifier: m[2], line: code.slice(0, at).split('\n').length };
  }));
}

export function packageScripts(dir) {
  const seen = new Set();
  const open = [join(dir, 'main.js')];
  while (open.length) {
    const file = open.pop();
    if (seen.has(file) || !existsSync(file)) continue;
    seen.add(file);
    for (const { specifier } of imports(readFileSync(file, 'utf8'))) if (specifier.startsWith('.')) open.push(join(dirname(file), specifier));
  }
  return [...seen];
}

export function wrongImports(name, dir) {
  const scripts = packageScripts(dir);
  if (!scripts.length) return [`${name}: no main.js`];
  const wrong = [];
  let fromModule = 0;
  for (const file of scripts) {
    for (const { specifier, line } of imports(readFileSync(file, 'utf8'))) {
      if (specifier === MODULE) fromModule++;
      else if (!specifier.startsWith('.')) wrong.push(`${name}: ${relative(dir, file)}:${line} imports "${specifier}"`);
    }
  }
  if (!fromModule) wrong.push(`${name}: nothing is imported from ${MODULE}`);
  return wrong;
}

export function copied(dir, edit = (text) => text) {
  const copy = join(scratch('panel'), 'panel');
  mkdirSync(copy, { recursive: true });
  for (const file of packageScripts(join(REPO, dir))) {
    const to = join(copy, relative(join(REPO, dir), file));
    mkdirSync(dirname(to), { recursive: true });
    writeFileSync(to, edit(readFileSync(file, 'utf8')));
  }
  return copy;
}

export function writePanel(script) {
  const dir = join(scratch('example'), 'panel');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'main.js'), script);
  return dir;
}

export const shape = (node) => ({
  kind: node?.kind,
  ...(node?.text !== undefined ? { text: node.text } : {}),
  children: (node?.children ?? []).map(shape),
});

function walk(a, b, path) {
  if (a?.kind !== b?.kind) return `${path}: kind ${JSON.stringify(a?.kind)} at the base, ${JSON.stringify(b?.kind)} now`;
  if (a.text !== b.text) return `${path} (${a.kind}): text ${JSON.stringify(a.text)} at the base, ${JSON.stringify(b.text)} now`;
  const [x, y] = [a.children ?? [], b.children ?? []];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (!x[i] || !y[i]) return `${path}.${i}: ${x[i] ? 'gone now' : `not at the base, now ${JSON.stringify(shape(y[i]))}`}`;
    const found = walk(x[i], y[i], `${path}.${i}`);
    if (found) return found;
  }
  return null;
}
export const firstDifference = (base, now) => walk(shape(base), shape(now), 'root');

export const holdsKind = (node, kind) => node?.kind === kind || (node?.children ?? []).some((child) => holdsKind(child, kind));

export async function firstTree(dir, extra = []) {
  const out = join(scratch('check'), 'check.json');
  const child = spawn(appWithRuntime(), ['panel-check', '--panel', dir, '--origin', 'agent_built', '--window', '1512x982', '--scale', '2', '--panel-area', '0,0,1512,982', '--updates', '1', '--out', out, ...extra, '--serve'], { cwd: REPO, stdio: ['pipe', 'pipe', 'pipe'] });
  let stderr = '';
  child.stderr.on('data', (d) => { stderr += d; });
  const lines = createInterface({ input: child.stdout });
  const answer = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ error: 'no answer in 60 s' }), 60_000);
    let ready = false;
    lines.on('line', (line) => {
      let value;
      try { value = JSON.parse(line); } catch { return; }
      if (!ready && value.ready === true) { ready = true; child.stdin.write('{"cmd":"invalidate"}\n'); return; }
      if (ready && ('tree' in value || 'error' in value)) { clearTimeout(timer); resolve(value); }
    });
    child.on('close', (code) => { clearTimeout(timer); resolve({ error: `panel-check exited ${code} before a tree` }); });
  });
  child.stdin.end();
  if (child.exitCode === null) child.kill('SIGTERM');
  if (answer.tree === undefined) throw Error(`${answer.error ?? JSON.stringify(answer)}\n${stderr.slice(-2000)}`);
  return answer.tree;
}

export function catalogComponents() {
  const catalog = JSON.parse(readFileSync(join(REPO, 'crates/deep-app/panel-catalog.json'), 'utf8'));
  assert.ok(Array.isArray(catalog.components) && catalog.components.length > 0, 'the catalog has components');
  return catalog.components.map((entry) => ({ name: String(entry.name), example: String(entry.example) }));
}

export const examplePanel = (name, expression) =>
  `import { View, div, ${name} } from "${MODULE}";\n\nexport default class Example extends View {\n  render() {\n    return div().size_full().child(${expression});\n  }\n}\n`;
