import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const RATCHET = 'tests/agent-name-branches.test.mjs';
export const HUB_SRC = 'packages/hub/src';
export const AGENT_NAMES = ['claude-code', 'claude', 'codex', 'pi', 'paseo', 'cursor', 'opencode', 'grok'];
const NAMES = AGENT_NAMES.join('|');
const QUOTED_NAME = new RegExp(`(['"\`])(?:${NAMES})\\1`, 'g');

export const COMPARISON = new RegExp(`[\\w$.?!\\[\\]]+\\s*[!=]==?\\s*'(?:${NAMES})'|'(?:${NAMES})'\\s*[!=]==?\\s*[\\w$.?!\\[\\]]+`, 'g');
export const FORMS = {
  set: { word: /\bsets?\b/i, site: new RegExp(`new Set\\(\\s*\\[\\s*(?:(['"])(?:${NAMES})\\1\\s*,?\\s*)+\\]\\s*\\)`) },
  sql: { word: /\bsql\b/i, site: new RegExp(`\\b(?:SELECT|WHERE|UPDATE|INSERT|DELETE|JOIN)\\b.*\\bagent\\s*(?:<>|!=(?!=)|(?<![=!<>])=(?!=))\\s*'(?:${NAMES})'`) },
  registry: { word: /\bregistry\b/i, site: new RegExp(`\\bregistry\\(\\)\\.get\\(\\s*(['"])(?:${NAMES})\\1\\s*\\)`) },
};

export const PLANTS = {
  set: {
    file: `${HUB_SRC}/zorvanthic-members.ts`,
    text: "const ZORVANTHIC_AGENTS = new Set(['codex', 'pi']);\nexport const zorvanthicHolds = (agent: string): boolean => ZORVANTHIC_AGENTS.has(agent);\n",
  },
  sql: {
    file: `${HUB_SRC}/zorvanthic-query.ts`,
    text: "export const ZORVANTHIC_QUERY = `SELECT log_pos FROM events WHERE session_id = ? AND agent = 'codex' ORDER BY log_pos DESC LIMIT 1`;\n",
  },
  registry: {
    file: `${HUB_SRC}/zorvanthic-facts.ts`,
    text: "import { registry } from './adapter-facts.js';\nexport const zorvanthicFacts = (): unknown => registry().get('codex').facts;\n",
  },
};

const isCode = (name) => /\.(ts|mts|mjs|js)$/.test(name) && !/\.test\.[mc]?[jt]s$/.test(name);
const isComment = (line) => /^\s*(\/\/|\*|\/\*)/.test(line);

export function hubSources(base) {
  const walk = (dir) => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return isCode(name) ? [path] : [];
  });
  return walk(join(base, HUB_SRC)).map((path) => relative(base, path)).sort();
}

export function comparisonCount(base) {
  let count = 0;
  for (const file of hubSources(base)) {
    for (const line of readFileSync(join(base, file), 'utf8').split('\n')) {
      if (!isComment(line)) count += [...line.matchAll(COMPARISON)].length;
    }
  }
  return count;
}

export function sitesOf(base, form) {
  const found = [];
  for (const file of hubSources(base)) {
    readFileSync(join(base, file), 'utf8').split('\n').forEach((line, index) => {
      if (isComment(line) || !FORMS[form].site.test(line)) return;
      const others = Object.keys(FORMS).filter((other) => other !== form && FORMS[other].site.test(line));
      found.push({ file, line: index + 1, text: line, alone: !others.length && ![...line.matchAll(COMPARISON)].length });
    });
  }
  return found;
}

export function neutralize(base, { file, line }) {
  const path = join(base, file);
  const lines = readFileSync(path, 'utf8').split('\n');
  lines[line - 1] = lines[line - 1].replace(QUOTED_NAME, (_, quote) => `${quote}zorvanthic${quote}`);
  writeFileSync(path, lines.join('\n'));
  return lines[line - 1];
}

export function makeCopy(t) {
  const copy = mkdtempSync(join(tmpdir(), 'deep-1891-'));
  t.after(() => rmSync(copy, { recursive: true, force: true }));
  const link = (from, to) => symlinkSync(join(CHECKOUT, from), join(copy, to ?? from));
  for (const name of readdirSync(CHECKOUT)) {
    if (name === '.git' || name === 'packages' || name === 'tests') continue;
    link(name);
  }
  mkdirSync(join(copy, 'packages/hub'), { recursive: true });
  for (const name of readdirSync(join(CHECKOUT, 'packages'))) if (name !== 'hub') link(`packages/${name}`);
  for (const name of readdirSync(join(CHECKOUT, 'packages/hub'))) if (name !== 'src') link(`packages/hub/${name}`);
  cpSync(join(CHECKOUT, HUB_SRC), join(copy, HUB_SRC), { recursive: true });
  mkdirSync(join(copy, 'tests'));
  for (const name of readdirSync(join(CHECKOUT, 'tests'))) {
    if (name.startsWith('agent-name-branches')) copyFileSync(join(CHECKOUT, 'tests', name), join(copy, 'tests', name));
    else link(`tests/${name}`);
  }
  return copy;
}

export function plant(copy, form) {
  writeFileSync(join(copy, PLANTS[form].file), PLANTS[form].text);
  return PLANTS[form].file;
}

export function runRatchet(copy) {
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('NODE_TEST')) delete env[key];
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=spec', join(copy, RATCHET)], { cwd: copy, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = `${r.stdout ?? ''}${r.stderr ?? ''}`;
  return { status: r.status, out, lines: out.split('\n') };
}

export const shown = (r, last = 60) => `exit ${r.status}\n${r.lines.slice(-last).join('\n')}`.replaceAll(CHECKOUT, '<checkout>/');

export function mentions(r, file, form) {
  const name = file.split('/').at(-1);
  return r.lines.filter((line) => line.includes(name) || FORMS[form].word.test(line)).length;
}

export function namesFileAndForm(r, file, form) {
  const name = file.split('/').at(-1);
  return r.lines.some((line) => line.includes(name) && FORMS[form].word.test(line.replace(name, '')));
}

export function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: CHECKOUT, ...options, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (status) => resolve({ status, out, lines: out.split('\n') }));
    child.on('error', (error) => resolve({ status: -1, out: String(error), lines: [String(error)] }));
  });
}
