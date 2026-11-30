// #1689, #1891: the hub never branches on an agent's name (design: One event log, with tables built from it; Five ways in).
// Each branch that is still there is listed in agent-name-branches.json by form, file and expression with its count:
// a comparison, a set of names, SQL text or a registry literal. The list only shrinks: a new branch fails, naming its
// file, line and form, and so does an entry the code no longer needs, so the list says exactly what is left to move
// into a cap or a fact its adapter declares.
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const allowed = JSON.parse(readFileSync(new URL('./agent-name-branches.json', import.meta.url), 'utf8'));
const AGENTS = 'claude-code|claude|codex|pi|paseo|cursor|opencode|grok';
const NAMED = `'(?:${AGENTS})'`;
const NAMES = `\\[\\s*(?:${NAMED}\\s*,?\\s*)+\\]`;
const FORMS = {
  comparison: {
    pattern: new RegExp(`[\\w$.?!\\[\\]]+\\s*[!=]==?\\s*${NAMED}|${NAMED}\\s*[!=]==?\\s*[\\w$.?!\\[\\]]+`, 'g'),
    says: "branches on an agent's name",
  },
  set: {
    pattern: new RegExp(`new Set\\(\\s*${NAMES}\\s*\\)|${NAMES}\\.(?:includes|indexOf)\\(`, 'g'),
    says: 'names an agent in a set',
  },
  sql: {
    pattern: new RegExp(`\\b[\\w.]*agent\\s*(?:<>|!=(?!=)|(?<![=!<>])=(?!=))\\s*${NAMED}|\\b[\\w.]*agent\\s+(?:NOT\\s+)?IN\\s*\\([^)]*${NAMED}[^)]*\\)`, 'g'),
    within: /\b(?:SELECT|WHERE|UPDATE|INSERT|DELETE|JOIN)\b/,
    says: 'names an agent in SQL text',
  },
  registry: {
    pattern: new RegExp(`(?:registry\\(\\)\\.(?:get|has)|\\b(?:adapterOf|coverage|coveredBy))\\(\\s*${NAMED}(?=\\s*[,)])`, 'g'),
    says: 'names an agent in a registry literal',
  },
};
const sources = (dir) => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  if (statSync(path).isDirectory()) return sources(path);
  return /\.(ts|mts|mjs|js)$/.test(name) && !/\.test\.[mc]?[jt]s$/.test(name) ? [path] : [];
});

export function branches(base) {
  const found = Object.fromEntries(Object.keys(FORMS).map((form) => [form, new Map()]));
  for (const file of sources(join(base, 'packages/hub/src'))) {
    readFileSync(file, 'utf8').split('\n').forEach((line, index) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      for (const [form, { pattern, within }] of Object.entries(FORMS)) {
        if (within && !within.test(line)) continue;
        for (const [expression] of line.matchAll(pattern)) {
          const key = `${relative(base, file)} ${expression.replace(/\s+/g, ' ')}`;
          found[form].set(key, [...(found[form].get(key) ?? []), index + 1]);
        }
      }
    });
  }
  return found;
}

export function problems(found) {
  const out = [];
  for (const [form, { says }] of Object.entries(FORMS)) {
    const listed = allowed[form] ?? {};
    for (const [key, lines] of found[form]) {
      const [file, ...expression] = key.split(' ');
      const room = listed[key] ?? 0;
      if (lines.length > room) out.push(`${file}:${lines.slice(room).join(',')} ${says} (${expression.join(' ')}); read a cap or a fact its adapter declares instead`);
    }
    for (const [key, count] of Object.entries(listed)) {
      const now = found[form].get(key)?.length ?? 0;
      if (now < count) out.push(`agent-name-branches.json allows ${count} of the ${form} form "${key}" and the code has ${now}: lower it`);
    }
  }
  return out;
}

test("the hub's branches on an agent's name are only those agent-name-branches.json lists", () => {
  assert.deepEqual(problems(branches(root)), []);
});

test('a planted branch on an agent\'s name fails, naming its file and line', (t) => {
  const copy = mkdtempSync(join(tmpdir(), 'deep-agent-name-'));
  t.after(() => rmSync(copy, { recursive: true, force: true }));
  cpSync(join(root, 'packages/hub/src'), join(copy, 'packages/hub/src'), { recursive: true });
  const file = join(copy, 'packages/hub/src/core.ts');
  const lines = readFileSync(file, 'utf8').split('\n');
  writeFileSync(file, [...lines, "const planted = (meta: { agent: string }) => meta.agent === 'codex';", ''].join('\n'));
  assert.deepEqual(problems(branches(copy)), [`packages/hub/src/core.ts:${lines.length + 1} branches on an agent's name (meta.agent === 'codex'); read a cap or a fact its adapter declares instead`]);
});
