import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { REPO } from './helpers.mjs';

const SERVE = 'crates/deep-show/src/serve.rs';
const BASE = '5aee25592';
const SQL = String.raw`(?:INSERT\s+INTO|SELECT\b[\s\S]{0,400}?\bFROM|UPDATE\s+\w+\s+SET|DELETE\s+FROM|\bBEGIN\b\s*;|\bCOMMIT\b\s*;)`;

function sqliteShellsAndBuiltSql(source) {
  const found = [];
  for (const m of source.matchAll(/Command::new\(\s*"[^"]*sqlite3"\s*\)/g)) found.push(`a sqlite3 shell: ${m[0]}`);
  for (const m of source.matchAll(new RegExp(String.raw`format!\(\s*r?#*"(?:[^"\\]|\\.)*?${SQL}`, 'g'))) found.push(`SQL built with format!: ${m[0].slice(0, 120)}`);
  for (const m of source.matchAll(new RegExp(String.raw`push_str\(\s*(?:&\s*)?(?:format!\(\s*)?r?#*"(?:[^"\\]|\\.)*?${SQL}`, 'g'))) found.push(`SQL built with push_str: ${m[0].slice(0, 120)}`);
  for (const m of source.matchAll(new RegExp(String.raw`String::from\(\s*"(?:[^"\\]|\\.)*?${SQL}`, 'g'))) found.push(`SQL built from a String: ${m[0].slice(0, 120)}`);
  for (const m of source.matchAll(/\.replace\(\s*'\\''\s*,\s*"''"\s*\)/g)) found.push(`SQL quoting by hand: ${m[0]}`);
  return found;
}

test('AC3: crates/deep-show/src/serve.rs contains zero Command::new("sqlite3") calls and zero string-interpolated SQL statements', () => {
  const found = sqliteShellsAndBuiltSql(readFileSync(join(REPO, SERVE), 'utf8'));
  assert.deepEqual(found, [], `${SERVE}:\n${found.join('\n')}`);
});

test('AC3: the base serve.rs, with its sqlite3 shells and quoted SQL, fails the same check', () => {
  const base = execFileSync('git', ['-C', REPO, 'show', `${BASE}:${SERVE}`], { encoding: 'utf8', maxBuffer: 1 << 26 });
  const found = sqliteShellsAndBuiltSql(base);
  assert.ok(found.filter((line) => line.startsWith('a sqlite3 shell')).length >= 3, `the base's three sqlite3 shells must be found: ${found.join('\n')}`);
  assert.ok(found.some((line) => line.startsWith('SQL built with format!')), `the base's format!-built INSERT must be found: ${found.join('\n')}`);
  assert.ok(found.some((line) => line.startsWith('SQL quoting by hand')), `the base's hand quoting must be found: ${found.join('\n')}`);
});
