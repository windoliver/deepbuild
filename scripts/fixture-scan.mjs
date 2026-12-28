// The fixture scan (issue #458): no canvas fixture, and no evidence of one, holds a secret, a path of the machine
// that made it, or a name borrowed from another work. It reads every line for secret patterns (the repo's own, as
// scripts/repo-rules.mjs has them), the local paths /Users/, /private/tmp/ and /Volumes/, and the names on the scan's
// list of character and film names, kept as salted hashes in scripts/fixture-names.json, so the list names nothing.
// Nor does any file hold a coverage ledger's rows, an outside tool's manual text or a link into its manual (#1702):
// scripts/manual-marks.json keeps the manuals' sentences and link folders as salted hashes, built in the private repo.
//
//   node scripts/fixture-scan.mjs [<path> …]
//
// Given paths, it scans every file under each. With none, it scans every canvas fixture and its evidence: each
// fixture the kit's manifest lists, as the built deep-show answers it, the shipped suite file, the fixture files under
// a fixtures/parity folder, the kit's corpus, the goldens and this suite's evidence; and every file git lists for the
// ledgers, manual text and links. One line per finding, `FAIL fixture scan: <file>:<line>: <what>`, exit 0 only with
// none; what it can't read is BLOCKED, never clean. Never on push or pull request.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { matcher } from './studied-names.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const names = matcher(JSON.parse(readFileSync(new URL('./fixture-names.json', import.meta.url), 'utf8')));
const marks = JSON.parse(readFileSync(new URL('./manual-marks.json', import.meta.url), 'utf8'));
const marked = (list) => {
  const entries = new Set(list);
  return (form) => entries.has(createHash('sha256').update(marks.salt + form.toLowerCase()).digest('hex').slice(0, 12));
};
const manualLink = marked(marks.links);
const manualSentence = marked(marks.text.flatMap((run) => run.match(/.{12}/g)));
const STATUSES = ['done', 'partial', 'missing', 'out_of_scope'];
const ROW_STATUS = new RegExp(`"status"\\s*:\\s*"(?:${STATUSES.join('|')})"`);
const LINK = /https?:\/\/([\w.-]+)(?::\d+)?([^\s'"<>()[\]`]*)/gi;
const WORD = /[\p{L}\p{N}]+(?:['’._-][\p{L}\p{N}]+)*/gu;
const SENTENCE_END = /[.!?]+(?=\s|$)|\n[ \t]*\n/g;
const SENTENCE_WORDS = 8;
const patterns = [
  ['a private key', /-----BEGIN[A-Z0-9 ]* PRIVATE KEY(?: BLOCK)?-----/],
  ['a GitHub token', /gh[pousr]_[A-Za-z0-9]{36}|github_pat_\w{22,}/],
  ['an API key', /(?<![\w-])sk-[\w-]{20,}/],
  ['an AWS access key', /A(?:KI|SI)A[A-Z0-9]{16}/],
  ...['/Users/', '/private/tmp/', '/Volumes/'].map((path) => [`the local path ${path}`, new RegExp(`(?<![\\w.-])${path}`)]),
];

let failed = false;
const say = (state, message) => {
  failed = true;
  console.log(`${state} fixture scan: ${message}`);
};
const isRow = (value) => typeof value?.path === 'string' && STATUSES.includes(value.status) && 'evidence' in value && 'issues' in value;
const holdsRow = (value) => value !== null && typeof value === 'object' && (isRow(value) || Object.values(value).some(holdsRow));
function holdsLedger(text) {
  try { return holdsRow(JSON.parse(text)); } catch { return false; }
}
function scanManuals(file, text) {
  const lineOf = (offset) => text.slice(0, offset).split('\n').length;
  const status = text.search(ROW_STATUS);
  if (status !== -1 && holdsLedger(text)) say('FAIL', `${file}:${lineOf(status)}: a ledger file, rows of an outside tool's coverage ledger, which stay in the private repo`);
  for (const link of text.matchAll(LINK)) {
    const host = link[1].toLowerCase();
    const folders = link[2].replace(/[?#].*/, '').split('/').filter(Boolean).map((folder) => `${host}/${folder}`);
    if ([host, ...folders].some(manualLink)) say('FAIL', `${file}:${lineOf(link.index)}: a manual link, into an outside tool's manual on the scan's list`);
  }
  let start = 0;
  for (const end of [...text.matchAll(SENTENCE_END), { index: text.length, 0: '' }]) {
    const words = text.slice(start, end.index).match(WORD) ?? [];
    if (words.length >= SENTENCE_WORDS && manualSentence(words.join(' '))) say('FAIL', `${file}:${lineOf(start + text.slice(start).search(/[\p{L}\p{N}]/u))}: manual text, a sentence of an outside tool's manual on the scan's list`);
    start = end.index + end[0].length;
  }
}
function scan(file, text) {
  for (const [index, line] of text.split('\n').entries()) {
    for (const [what, pattern] of patterns) if (pattern.test(line)) say('FAIL', `${file}:${index + 1}: ${what}`);
    for (const name of names.findings(line)) say('FAIL', `${file}:${index + 1}: "${name}", a name on the scan's list of character and film names`);
  }
  scanManuals(file, text);
}
/** A file's text, or null for a binary one. */
function textOf(path) {
  const bytes = readFileSync(path);
  return bytes.includes(0) ? null : bytes.toString('utf8');
}
function walk(path) {
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1)).flatMap((entry) => walk(join(path, entry.name)));
}

const given = process.argv.slice(2);
let scanned = 0;
if (given.length) {
  for (const path of given) {
    let files;
    try { files = walk(path); } catch (error) {
      say('BLOCKED', `${path} can't be read (${error.code ?? error.message})`);
      continue;
    }
    for (const file of files) {
      const text = textOf(file);
      if (text !== null) scan(file, text);
      scanned += 1;
    }
  }
} else {
  const listed = (paths) => {
    const run = spawnSync('git', ['ls-files', '-z', '--', ...paths], { cwd: root, encoding: 'utf8', maxBuffer: 2 ** 28 });
    if (run.status !== 0) say('BLOCKED', `git can't list the checkout's files: ${run.error?.message ?? run.stderr.trim()}`);
    return (run.stdout ?? '').split('\0').filter(Boolean);
  };
  const fixtures = new Set(listed(['scripts/parity-suite.json', 'crates/deep-show/kit-corpus', 'tests/goldens', 'docs/evidence/458', ':(glob)**/fixtures/parity/**']));
  for (const file of listed([])) {
    let text;
    try { text = textOf(join(root, file)); } catch (error) {
      say('BLOCKED', `${file} can't be read (${error.code ?? error.message})`);
      continue;
    }
    if (text !== null) (fixtures.has(file) ? scan : scanManuals)(file, text);
    scanned += 1;
  }
  // The kit's fixtures are documents its modules register, so the built binary lists them.
  const evidence = mkdtempSync(join(tmpdir(), 'deep-fixture-scan-'));
  try {
    const run = spawnSync(join(root, process.env.CARGO_TARGET_DIR ?? 'target', 'debug', 'deep-show'), ['run'], { cwd: root, input: `${JSON.stringify({ evidence, calls: [{ call: 'manifest' }] })}\n`, encoding: 'utf8', maxBuffer: 2 ** 30 });
    let fixtures;
    try { fixtures = JSON.parse(run.stdout.split('\n')[0]).replies[0].fixtures; } catch { fixtures = undefined; }
    if (!Array.isArray(fixtures) || !fixtures.length) say('BLOCKED', `deep-show listed no fixture (${run.error?.message ?? `status ${run.status}`}); build it with cargo build --locked --bin deep-show`);
    for (const f of fixtures ?? []) {
      scan(`${f.name} (the kit's manifest)`, JSON.stringify({ document: f.document, sidecar: f.sidecar }, null, 2));
      scanned += 1;
    }
  } finally {
    rmSync(evidence, { recursive: true, force: true });
  }
}
if (!failed) console.log(`fixture scan: ${scanned} file${scanned === 1 ? '' : 's'} and fixtures clean`);
process.exitCode = failed ? 1 : 0;
