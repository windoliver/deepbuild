import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
export const BASE = 'd9aba5856';
export const DESIGN = 'docs/technical-design.md';
export const PLAIN = 'contracts/plain-words.json';
export const STATES = 'contracts/plain-states.json';
export const COPY = 'crates/deep-app/copy/en.json';
export const CHECK = 'scripts/plain-states-check.mjs';
export const TASTE = 'docs/evidence/3418/taste-call.json';

export const here = (path) => readFileSync(join(CHECKOUT, path), 'utf8');
export const atBase = (path) => {
  const shown = spawnSync('git', ['show', `${BASE}:${path}`], { cwd: CHECKOUT, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (shown.status !== 0) throw new Error(`git show ${BASE}:${path} failed: ${shown.stderr}`);
  return shown.stdout;
};

export function treeWith(files) {
  const root = mkdtempSync(join(tmpdir(), 'deep-3418-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

export const currentFiles = () => ({
  [CHECK]: here(CHECK),
  [DESIGN]: here(DESIGN),
  [PLAIN]: here(PLAIN),
  [STATES]: here(STATES),
  [COPY]: here(COPY),
});

export const baseLists = () => ({ ...currentFiles(), [DESIGN]: atBase(DESIGN), [PLAIN]: atBase(PLAIN), [STATES]: atBase(STATES), [COPY]: atBase(COPY) });

export function runCheck(files) {
  const root = treeWith(files);
  const ran = spawnSync(process.execPath, [join(root, CHECK)], { cwd: root, encoding: 'utf8', timeout: 120_000 });
  return { status: ran.status, output: `${ran.stdout}${ran.stderr}` };
}

const wordIn = (text, word) => new RegExp(`(^|[^A-Za-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^A-Za-z0-9]|$)`, 'i').test(text);
export { wordIn };

export function statesTable(design) {
  const section = design.slice(design.indexOf('\n### States people see\n'));
  const lines = section.slice(section.indexOf('\n| Word on every surface |')).split('\n').slice(3);
  const rows = [];
  for (const line of lines) {
    if (!line.startsWith('|')) break;
    const cells = line.split('|').slice(1, -1).map((cell) => cell.trim());
    rows.push({ word: cells[0], comes: cells[1] });
  }
  return rows;
}

export const stateWordFor = (design, pattern) => statesTable(design).find((row) => pattern.test(row.comes))?.word ?? null;
export const plainWordFor = (plainJson, key) => JSON.parse(plainJson).words[key] ?? null;

export function shownStrings(dump) {
  const found = [];
  const walk = (value) => {
    if (typeof value === 'string') return;
    if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') {
      if (typeof value.text === 'string') found.push(value.text);
      Object.values(value).forEach(walk);
    }
  };
  walk(dump);
  return found;
}

export function judgePair(shown, changeWord, sessionWord, names) {
  const problems = [];
  const changeString = shown.find((text) => changeWord && wordIn(text, changeWord));
  const sessionString = shown.find((text) => sessionWord && wordIn(text, sessionWord));
  if (!changeString) problems.push(`no string shown holds "${changeWord}", the word for ${names[0]}`);
  if (!sessionString) problems.push(`no string shown holds "${sessionWord}", the word for ${names[1]}`);
  if (changeWord && sessionWord && changeWord.toLowerCase() === sessionWord.toLowerCase()) {
    const both = shown.filter((text) => wordIn(text, changeWord));
    problems.push(`${names[0]} and ${names[1]} share the word "${changeWord}": ${both.map((text) => JSON.stringify(text)).join(' and ')}`);
  }
  return problems;
}

export function producedDump() {
  const path = process.env.DEEP_PLAIN_WORDS_DUMP_FILE;
  if (path && existsSync(path)) return { dump: JSON.parse(readFileSync(path, 'utf8')) };
  return { why: `INCONCLUSIVE: no dump of the page's strings; the replica draws on macOS only (run it there with DEEP_PLAIN_WORDS_DUMP=<file>, then set DEEP_PLAIN_WORDS_DUMP_FILE=<file>)` };
}
export { cpSync };
