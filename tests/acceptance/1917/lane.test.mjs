import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { constants, copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PHRASES_GONE = '#1917.951b9ad1';
const ISSUES_NAMED = '#1917.bace039e';
const LATER = 'until a time you pick';
const SEND = 'Send stays off';
const LOCK = 'only after one ask about it';
const INTERRUPT = 'which is your Esc in its focused terminal tab';
const INDEX = 'three levels deep';
const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
const DESIGN = 'docs/technical-design.md';

let copy;
function scratchCopy() {
  if (copy) return copy;
  const listed = spawnSync('git', ['ls-files', '-z', '-co', '--exclude-standard'], { cwd: CHECKOUT, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (listed.status !== 0) throw new Error(`git can't list the checkout's files, so no copy was made: ${listed.error?.message ?? listed.stderr}`);
  const sandbox = realpathSync(mkdtempSync(join(tmpdir(), 'deep-1917-')));
  process.once('exit', () => rmSync(sandbox, { recursive: true, force: true }));
  const repo = join(sandbox, 'repo');
  const folders = new Set();
  for (const file of listed.stdout.split('\0').filter(Boolean)) {
    const kind = lstatSync(join(CHECKOUT, file), { throwIfNoEntry: false });
    if (!kind?.isFile() && !kind?.isSymbolicLink()) continue;
    const folder = dirname(join(repo, file));
    if (!folders.has(folder)) mkdirSync(folder, { recursive: true });
    folders.add(folder);
    if (kind.isSymbolicLink()) symlinkSync(readlinkSync(join(CHECKOUT, file)), join(repo, file));
    else copyFileSync(join(CHECKOUT, file), join(repo, file), constants.COPYFILE_FICLONE);
  }
  if (existsSync(join(CHECKOUT, 'node_modules'))) symlinkSync(join(CHECKOUT, 'node_modules'), join(repo, 'node_modules'), 'junction');
  writeFileSync(join(sandbox, 'open-issues.json'), '[]');
  copy = { repo, issues: join(sandbox, 'open-issues.json'), design: readFileSync(join(repo, DESIGN), 'utf8') };
  return copy;
}

let laneCommands;
function designLinksLaneCommands() {
  if (laneCommands) return laneCommands;
  const lanes = `const { checks } = await import(${JSON.stringify(pathToFileURL(join(scratchCopy().repo, 'scripts/lanes.mjs')).href)});
console.log(JSON.stringify(checks.filter(({ name }) => /\\blinks?\\b/i.test(name) && !/catalogue|drift/i.test(name)).flatMap(({ commands }) => commands)));`;
  const read = spawnSync(process.execPath, ['--input-type=module', '-e', lanes], { cwd: scratchCopy().repo, encoding: 'utf8', timeout: 120_000 });
  const commands = read.status === 0 ? JSON.parse(read.stdout.trim().split('\n').at(-1)) : [];
  if (!commands.length) throw new Error(`scripts/lanes.mjs names no command of a design links lane, so no lane ran: ${read.error?.message ?? read.stderr}`);
  laneCommands = commands;
  return commands;
}

function designLinksLaneOn(design) {
  const { repo, issues } = scratchCopy();
  writeFileSync(join(repo, DESIGN), design);
  const runs = designLinksLaneCommands().map(([command, ...args]) => spawnSync(command, args, { cwd: repo, env: { ...process.env, DEEP_OPEN_ISSUES: issues }, encoding: 'utf8', timeout: 120_000, maxBuffer: 1 << 28 }));
  const stopped = runs.find(({ status }) => status === null);
  if (stopped) throw new Error(`the design links lane did not run to its end: ${stopped.error?.message ?? stopped.signal}`);
  return { failed: runs.some(({ status }) => status !== 0), lines: runs.flatMap(({ stdout, stderr }) => `${stdout}${stderr}`.split('\n')) };
}

const designWithLastLine = (line) => `${scratchCopy().design}\n${line}\n`;
const lastLineNumber = () => scratchCopy().design.split('\n').length + 1;
const namesLastLine = (line) => new RegExp(`technical-design\\.md(?::|#L| line )${lastLineNumber()}(?!\\d)`).test(line);

let withNoPhrase;
function failsNamingItsLine(phrase) {
  withNoPhrase ??= designLinksLaneOn(designWithLastLine('A line planted by the tests of #1917 that holds none of the phrases.'));
  const planted = designLinksLaneOn(designWithLastLine(`A line planted by the tests of #1917: ${phrase}.`));
  const findings = planted.lines.filter((line) => namesLastLine(line) && !withNoPhrase.lines.includes(line));
  assert.ok(findings.length, `no finding of the design links lane names ${DESIGN}:${lastLineNumber()}, a planted line that holds "${phrase}"`);
  assert.ok(planted.failed, `the design links lane passed a design whose line ${lastLineNumber()} holds "${phrase}"`);
}

const linksLandingNowhere = ({ lines }) => (lines.some((line) => /^design links and names: \d+ links checked\b/.test(line)) ? 0
  : Number(lines.map((line) => line.match(/^FAIL (\d+) links into docs\/\*\.md land on no heading/)?.[1]).find(Boolean)));

test(`${PHRASES_GONE} a planted design that holds "${LATER}" fails the check, naming the line`, () => failsNamingItsLine(LATER));
test(`${PHRASES_GONE} a planted design that holds "${SEND}" fails the check, naming the line`, () => failsNamingItsLine(SEND));
test(`${PHRASES_GONE} a planted design that holds "${LOCK}" fails the check, naming the line`, () => failsNamingItsLine(LOCK));
test(`${PHRASES_GONE} a planted design that holds "${INTERRUPT}" fails the check, naming the line`, () => failsNamingItsLine(INTERRUPT));
test(`${PHRASES_GONE} a planted design that holds "${INDEX}" fails the check, naming the line`, () => failsNamingItsLine(INDEX));

test(`${ISSUES_NAMED} the design's link check passes`, () => {
  const planted = linksLandingNowhere(designLinksLaneOn(designWithLastLine('[A link planted by the tests of #1917](#no-heading-of-the-design-1917)')));
  if (!(planted >= 1)) throw new Error(`the design links lane counts ${planted} links that land on no heading in a design with one planted, so its count says nothing of the design's own links`);
  const landing = linksLandingNowhere(designLinksLaneOn(scratchCopy().design));
  assert.equal(landing, 0, `the design links lane counts ${landing} links from the design that land on no heading`);
});
