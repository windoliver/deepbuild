import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ID = '#1905.dfe4d327';
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const PACKAGES = ['asks', 'budget', 'buying', 'record', 'resolver-decisions', 'conformance', 'checks-host', 'checks-numbers', 'checks-review', 'checks-work'];
const OUTCOME_SET = ['passed', 'failed', 'ran_nothing', 'missing', 'overran', 'stopped', 'uncounted'];

const sourceFiles = (dir) => readdirSync(join(ROOT, dir)).flatMap((name) => {
  const path = `${dir}/${name}`;
  if (statSync(join(ROOT, path)).isDirectory()) return sourceFiles(path);
  return /\.(?:[cm]?ts|tsx)$/.test(name) && !/\.d\.[cm]?ts$/.test(name) && !/\.test\.[cm]?tsx?$/.test(name) ? [path] : [];
});

const uncommented = (text) => text
  .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
  .replace(/(^|[\s;,{}()])\/\/.*$/gm, '$1');

const outcomeList = (line) => [...line.matchAll(/\[([^[\]]*)\]/g)].some(([, inside]) => {
  const items = inside.split(',').map((item) => item.trim()).filter(Boolean);
  return items.length === OUTCOME_SET.length && items.every((item) => /^(['"])[a-z_]+\1$/.test(item)) && OUTCOME_SET.every((o) => items.some((item) => item.slice(1, -1) === o));
});

const RULES = [
  { rule: 'isAgent, the agent writer predicate', home: 'record', hit: (l) => /(?:const|let|function)\s+isAgent\b/.test(l) || /([\w.]+)\s*===\s*'hook'\s*\|\|\s*\1\.startsWith\(\s*'mcp:'\s*\)/.test(l) },
  { rule: 'the { app, cli } writer set', home: 'record', hit: (l) => /\{\s*app\s*:\s*[^,{}]+,\s*cli\s*:\s*[^,{}]+\}|\{\s*cli\s*:\s*[^,{}]+,\s*app\s*:\s*[^,{}]+\}/.test(l) || /\[\s*'(?:app|cli)'\s*,\s*'(?:app|cli)'\s*\]/.test(l) || /([\w.]+)\s*===\s*'(?:app|cli)'\s*\|\|\s*\1\s*===\s*'(?:app|cli)'/.test(l) },
  { rule: 'the coverage bound Math.max(2 * lines, 50)', hit: (l) => /Math\.max\(\s*2\s*\*\s*[\w.]+\s*,\s*50\s*\)|Math\.max\(\s*50\s*,\s*2\s*\*\s*[\w.]+\s*\)/.test(l) },
  { rule: 'letters, a session or project ID by its letters and digits', hit: (l) => /(?:const|let|function)\s+letters\b/.test(l) || /\.replace\(\s*\/\[\^(?:0-9A-Za-z|A-Za-z0-9|a-zA-Z0-9|0-9a-zA-Z)\]\/g\s*,\s*(['"])\1\s*\)/.test(l) },
  { rule: 'the kit helper hold', home: 'conformance', hit: (l) => l.includes('the result lacks its testsRun, failures or read') },
  { rule: 'the kit helper grace', home: 'conformance', hit: (l) => /Math\.max\(\s*100\s*,\s*[\w.]+\s*\)/.test(l) },
  { rule: 'the kit helper broke', home: 'conformance', hit: (l) => /\bfail\(\s*[\w.[\]]+\.message\s*,\s*\[\s*[\w.[\]]+\.code\s*\]/.test(l) },
  { rule: 'the kit helper planted', home: 'conformance', hit: (l) => /codes:\s*\[\s*[\w.[\]]+\.code\s*\]\s*,\s*breaks:\s*[\w.[\]]+\.id\b/.test(l) },
  { rule: 'the kit helper OUTCOMES, the seven run outcomes', home: 'conformance', hit: outcomeList },
];

test(`${ID} AC1: each named rule has one definition in the packages that spelled it, and the copies are named`, () => {
  const lines = PACKAGES.flatMap((pkg) => sourceFiles(`packages/${pkg}/src`)).flatMap((path) => uncommented(readFileSync(join(ROOT, path), 'utf8')).split('\n').map((text, index) => ({ path, line: index + 1, text })));
  const problems = [];
  for (const { rule, home, hit } of RULES) {
    const sites = lines.filter(({ text }) => hit(text)).filter((site, index, all) => index === 0 || all[index - 1].path !== site.path || site.line - all[index - 1].line > 3).map(({ path, line }) => `${path}:${line}`);
    if (sites.length === 0) problems.push(`${rule}: no definition found in packages ${PACKAGES.join(', ')}`);
    else if (sites.length > 1) problems.push(`${rule}: ${sites.length} definitions, one wanted: ${sites.join(', ')}`);
    else if (home && !sites[0].startsWith(`packages/${home}/src/`)) problems.push(`${rule}: its one definition is at ${sites[0]}, not in packages/${home}, which the issue says exports it`);
  }
  assert.deepEqual(problems, [], `rules spelled more than once, or not where the issue puts them:\n${problems.join('\n')}`);
});
