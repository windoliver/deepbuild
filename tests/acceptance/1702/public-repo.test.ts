import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const ID = '#1702.d9f86bdc';
const TIMEOUT = 600_000;
const CHECKOUT = realpathSync(fileURLToPath(new URL('../../../', import.meta.url)));
const SCAN = 'scripts/fixture-scan.mjs';
const LEDGER = 'doneright/oracles/ledgers/quillmere.json';
const NOTES = 'docs/coverage/lattice.md';
const TEXT_LINE = 3;
const LINK_LINE = 5;
const KINDS = /ledger file|manual text|manual link/i;
const gitless = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

const fromReversed = (words: string[]) => `${[...words].reverse().join(' ')}.`;
const MANUAL_SENTENCE = fromReversed(['drift', 'seams', 'quillmere', 'the', 'before', 'twice', 'lattice', 'vorrid', 'each', 'Tamble']);
const OUR_SENTENCE = fromReversed(['nightly', 'sorted', 'shapes', 'gantry', 'its', 'keeps', 'note', 'brindlecove', 'own', 'Our']);
const MANUAL_HOST = ['quillmere', 'example'].join('.');
const OTHER_HOST = ['brindlecove', 'example'].join('.');
const pageLink = (host: string) => ['https:/', host, 'manual', '4.2', 'modeling', 'lattice.html'].join('/');

const ledgerText = () => `${JSON.stringify({
  tool: 'quillmere',
  release: '4.2',
  rows: [
    { path: 'modeling/lattice.html', section: 'Modeling', status: 'done', what: 'lattice.deform@1 bends a mesh by a lattice', evidence: [{ test: 'crates/deep-mesh/tests/lattice.rs', commit: '0a1b2c3d' }], issues: [] },
    { path: 'modeling/seams.html', section: 'Modeling', status: 'missing', what: '', evidence: [], issues: ['no issue'] },
    { path: 'interface/mouse.html', section: 'Interface', status: 'out_of_scope', what: 'mouse editing is interface, not what a feature is for', evidence: [], issues: [] },
  ],
}, null, 2)}\n`;
const notesText = (sentence: string, host: string) => ['# Lattice notes', '', sentence, '', `The page: ${pageLink(host)}`, ''].join('\n');
const plantedFiles = () => ({ [LEDGER]: ledgerText(), [NOTES]: notesText(MANUAL_SENTENCE, MANUAL_HOST) });
const cleanFiles = () => ({ [NOTES]: notesText(OUR_SENTENCE, OTHER_HOST) });

const made: string[] = [];
afterAll(() => {
  for (const dir of made) rmSync(dir, { recursive: true, force: true });
});

function freshFolder(name: string) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), `deep-1702-${name}-`)));
  made.push(dir);
  return dir;
}

function writeFiles(root: string, files: Record<string, string>) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

function git(cwd: string, args: string[]) {
  const run = spawnSync('git', args, { cwd, env: gitless, encoding: 'utf8', maxBuffer: 2 ** 28 });
  expect(run.status, `git ${args[0]} ran in ${cwd === CHECKOUT ? 'the checkout' : 'the scratch repo'}: ${run.stderr}`).toBe(0);
  return run.stdout;
}

function scratchRepoWithScripts() {
  const repo = freshFolder('repo');
  const files = git(CHECKOUT, ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', 'scripts']).split('\0').filter(Boolean);
  for (const file of files.filter((path) => existsSync(join(CHECKOUT, path)))) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    cpSync(join(CHECKOUT, file), join(repo, file));
  }
  return repo;
}

function runScan(cwd: string, paths: string[]) {
  const run = spawnSync(process.execPath, [SCAN, ...paths], { cwd, env: gitless, encoding: 'utf8', maxBuffer: 2 ** 28, timeout: TIMEOUT });
  const lines = `${run.stdout ?? ''}${run.stderr ?? ''}`.split('\n').filter(Boolean);
  return { status: run.status, lines, out: lines.join('\n') };
}

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const findingsNaming = (lines: string[], file: string, line: number | null, kind: string) =>
  lines.filter((text) => new RegExp(`^FAIL fixture scan: (?:.*/)?${escaped(file)}:${line ?? '\\d+'}: .*${kind}`, 'i').test(text));

function expectEachPlantNamed(lines: string[], out: string) {
  expect(findingsNaming(lines, LEDGER, null, 'ledger file').length, `a FAIL line names ${LEDGER} as a ledger file; the scan printed:\n${out}`).toBeGreaterThan(0);
  expect(findingsNaming(lines, NOTES, TEXT_LINE, 'manual text').length, `a FAIL line names ${NOTES}:${TEXT_LINE} as manual text; the scan printed:\n${out}`).toBeGreaterThan(0);
  expect(findingsNaming(lines, NOTES, LINK_LINE, 'manual link').length, `a FAIL line names ${NOTES}:${LINK_LINE} as a manual link; the scan printed:\n${out}`).toBeGreaterThan(0);
}

describe(`${ID} the preflight's fixture scan finds no ledger file, manual text or manual link in the public repo`, () => {
  it(`${ID} a folder given to the scan holding a ledger at its private path, a line of a manual's text and a link into that manual fails, naming the ledger, the text's line and the link's line and what each is; the same folder with our own sentence, a link elsewhere and no ledger passes`, () => {
    const planted = freshFolder('planted');
    writeFiles(planted, plantedFiles());
    const found = runScan(CHECKOUT, [planted]);
    expect(found.status, `the scan fails the planted folder; it printed:\n${found.out}`).not.toBe(0);
    expectEachPlantNamed(found.lines, found.out);

    const clean = freshFolder('clean');
    writeFiles(clean, cleanFiles());
    const passed = runScan(CHECKOUT, [clean]);
    expect(passed.lines.filter((text) => /^(?:FAIL|BLOCKED)/.test(text)), `the scan finds nothing in the clean folder; it printed:\n${passed.out}`).toEqual([]);
    expect(passed.status, `the scan passes the clean folder; it printed:\n${passed.out}`).toBe(0);
  }, TIMEOUT);

  it(`${ID} the scan as the preflight runs it, with no paths, names no ledger file, manual text or manual link in this checkout, and run the same way in a repo of the checkout's scripts with a ledger, a manual's text and a manual link planted outside every fixture folder it names each`, () => {
    const checkout = runScan(CHECKOUT, []);
    expect(checkout.lines.filter((text) => KINDS.test(text)), `the public repo holds no ledger file, manual text or manual link; the scan printed:\n${checkout.out}`).toEqual([]);

    const repo = scratchRepoWithScripts();
    writeFiles(repo, plantedFiles());
    git(repo, ['init', '-q']);
    git(repo, ['add', '-A']);
    const found = runScan(repo, []);
    expect(found.status, `the scan fails the repo with the plants; it printed:\n${found.out}`).not.toBe(0);
    expectEachPlantNamed(found.lines, found.out);
  }, TIMEOUT);
});
