// The file-size ratchet (#1432; technical design: Repo guards), run by the lint lane. Each hand-written source file
// over 1,500 lines has a ceiling, its size in lines, in its package's or crate's size-ceilings.json or scripts/'s (#3937). A file may shrink, and its ceiling
// drops with it in the same change; it never grows past its ceiling, and a ceiling never rises above the merge base's
// with origin/main, so a file new over 1,500 lines (no ceiling at the base) fails. Out of scope: generated files (a
// `@generated`, "auto-generated" or "do not edit" marker in their first five lines) and vendored code (a `vendor/`
// folder). Lines are lines of text, a last line without a newline counted, as the work tree holds them.
// A blind suite under tests/acceptance/ is never edited once it lands (AGENTS.md, Proof; #3139). So a planted twin, a
// file under a twins/ folder there, is out: it copies our own code at a base. A suite's own file is judged in the change
// that adds it; once the merge base holds it, a file with no ceiling is out.
// One `FAIL size: <path>: <lines> lines, …` line per finding, or one PASS line; exit 1 on a finding.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ceilingsOf, filesAt, filesIn, readText } from './split-lists.mjs';

const LIMIT = 1500;
const LIST = 'size-ceilings';
const CEILINGS = `scripts/${LIST}.json`;
const SOURCE = /\.(?:rs|ts|tsx|mts|cts|js|jsx|mjs|cjs|swift|py|wgsl|c|h|cc|cpp|m|mm|lean|sh)$/;
const GENERATED = /@generated|auto-generated|do not edit/i;
const BLIND = 'tests/acceptance/';
const TWIN = /^tests\/acceptance\/(?:[^/]+\/)*twins\//;

const root = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
const parse = (text, from) => {
  const ceilings = JSON.parse(text);
  if (!ceilings || typeof ceilings !== 'object' || Array.isArray(ceilings) || !Object.values(ceilings).every(Number.isInteger)) throw Error(`${from} isn't an object of whole numbers`);
  return ceilings;
};

let ceilings;
let holder;
try {
  const files = filesIn(root, LIST);
  if (files[0] !== CEILINGS) throw Error(`${CEILINGS} doesn't exist`);
  ({ all: ceilings, holder } = ceilingsOf(files, readText(root), parse));
} catch (error) {
  console.log(`INVALID size: ${CEILINGS} can't be read: ${error.message}\n  Fix: Restore ${CEILINGS}: a JSON object mapping each hand-written source file over ${LIMIT} lines to its size in lines.`);
  process.exit(1);
}
// The base's ceilings, or null when there is no origin/main or the base predates the ratchet (its first ceilings).
let base = null;
// The blind suites' files the merge base holds.
let landed = new Set();
let listed = [];
try {
  const at = git('merge-base', 'HEAD', 'origin/main').trim();
  landed = new Set(git('ls-tree', '-r', '-z', '--name-only', at, '--', BLIND).split('\0'));
  listed = filesAt(git, at, LIST);
  if (listed.length) base = ceilingsOf(listed, (path) => git('show', `${at}:${path}`), (text, path) => parse(text, `${path} at the merge base`)).all;
} catch (error) {
  if (listed.length > 1) {
    console.log(`BLOCKED size: the merge base's lists can't be read as one: ${error.message}\n  Fix: Merge origin/main, whose lists the lint lane reads as one, then run the ratchet again.`);
    process.exit(2);
  }
}
const listOf = (path) => holder.get(path) ?? CEILINGS;

const NEWLINE = 10;
const lineCount = (bytes) => {
  let count = 0;
  for (let at = bytes.indexOf(NEWLINE); at !== -1; at = bytes.indexOf(NEWLINE, at + 1)) count++;
  return bytes.length && bytes[bytes.length - 1] !== NEWLINE ? count + 1 : count;
};
const generated = (bytes) => {
  let end = 0;
  for (let line = 0; line < 5 && end < bytes.length; line++) {
    const next = bytes.indexOf(NEWLINE, end);
    end = next === -1 ? bytes.length : next + 1;
  }
  return GENERATED.test(bytes.subarray(0, end).toString('utf8'));
};

const findings = [];
const fail = (path, why, fix) => findings.push(`FAIL size: ${path}: ${why}\n  Fix: ${fix}`);
// How a file comes down to `lines` (#3422): by one concept moved out whole, never by names pushed to the nearest file.
const split = (lines) => `Bring the file to ${lines} lines or fewer: move one named concept to a file of its own, which imports what it needs by name. No \`use super::*\` in the new file, and no name moved to a shared file that only one file reads.`;
const sources = new Set(git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter((path) => SOURCE.test(path) && !/(?:^|\/)vendor\//.test(path) && !TWIN.test(path)));
let over = 0;
for (const path of sources) {
  let bytes;
  try {
    bytes = readFileSync(join(root, path));
  } catch {
    sources.delete(path); // deleted from the work tree, still in the index
    continue;
  }
  const ceiling = ceilings[path];
  // Fewer bytes than the limit can't hold more lines than it.
  if (ceiling === undefined && (bytes.length <= LIMIT || landed.has(path))) continue;
  if (generated(bytes)) {
    if (ceiling !== undefined) fail(path, `generated, with a ceiling of ${ceiling}`, `Remove its entry from ${listOf(path)}: generated files are out of scope.`);
    continue;
  }
  const lines = lineCount(bytes);
  if (lines > LIMIT) over++;
  const was = base && (base[path] ?? LIMIT);
  if (ceiling === undefined) {
    if (lines > LIMIT) fail(path, `${lines} lines, over ${LIMIT} with no ceiling`, `${split(LIMIT)} A file new over ${LIMIT} lines gets no ceiling.`);
  } else if (lines > ceiling) fail(path, `${lines} lines, over its ceiling of ${ceiling}`, `${split(ceiling)} A ceiling never rises.`);
  else if (lines <= LIMIT) fail(path, `${lines} lines, at most ${LIMIT}, under its ceiling of ${ceiling}`, `Remove its entry from ${listOf(path)}.`);
  else if (lines < ceiling) fail(path, `${lines} lines, under its ceiling of ${ceiling}; lower it to ${lines}`, `Set its ceiling in ${listOf(path)} to ${lines}.`);
  else if (was !== null && ceiling > was) fail(path, `${lines} lines, its ceiling of ${ceiling} above the merge base's ${was}`, `${split(was)} Set its ceiling to the size it comes to: a ceiling never rises.`);
}
for (const [path, ceiling] of Object.entries(ceilings))
  if (!sources.has(path)) fail(path, `not a hand-written source file the work tree holds, with a ceiling of ${ceiling}`, `Remove its entry from ${listOf(path)}.`);

if (findings.length) {
  console.log(findings.join('\n'));
  process.exit(1);
}
console.log(`PASS size: ${over} hand-written source file${over === 1 ? '' : 's'} over ${LIMIT} lines, each at its ceiling${base ? '' : '; no ceilings at a merge base with origin/main to compare with'}`);
