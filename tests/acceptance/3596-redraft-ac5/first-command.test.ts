import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { blocked, cleanup, deep, hubAnswers, makeHome, rootOf, shown, type Home, type Ran } from '../1100/helpers.ts';

afterAll(cleanup, 120_000);

const AC5 = '#3596.52b5aa54';
const PLANT = 'first-command-sets-up-over-hooks';
const HOOKS = 'claude-hooks.json';
const RECORDS = ['setup-finished.json', 'setup-stopped.json'];
const FINISHED = 'h/.deepbuild/setup-finished.json';
const HOOKS_PATH = `h/.deepbuild/${HOOKS}`;
const LOGIN_SERVICE = /^(launcher|launchctl|systemctl)\b/;

const asHome = (path: string): string => (path.startsWith('h/') ? `~/${path.slice(2)}` : path);

function listingOf(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (at: string, from: string): void => {
    let names: string[];
    try { names = readdirSync(at).sort(); } catch { return; }
    for (const name of names) {
      const path = join(at, name);
      const rel = from ? `${from}/${name}` : name;
      try {
        const st = lstatSync(path);
        if (st.isDirectory()) { out.set(rel, 'dir'); walk(path, rel); }
        else if (st.isFile()) out.set(rel.replace(/(\/originals\/)[0-9a-f]{64}$/, '$1<digest>'), createHash('sha256').update(readFileSync(path)).digest('hex'));
        else out.set(rel, 'other');
      } catch { continue; }
    }
  };
  walk(dir, '');
  return out;
}

function loginServiceCalls(h: Home): string[] {
  const file = join(h.bin, 'calls.log');
  return existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter((line) => LOGIN_SERVICE.test(line)) : [];
}

interface Left { h: Home; ran: Ran; changed: string[]; serviceCalls: string[] }

async function runAndSeeWhatChanged(h: Home, args: readonly string[], plant?: string): Promise<Left> {
  const before = listingOf(h.tmp);
  const callsBefore = loginServiceCalls(h).length;
  const ran = await deep(h, args, plant ? { plant } : {});
  const after = listingOf(h.tmp);
  const paths = new Set([...before.keys(), ...after.keys()]);
  const changed = [...paths].filter((path) => before.get(path) !== 'dir' && after.get(path) !== 'dir' && before.get(path) !== after.get(path)).sort();
  return { h, ran, changed, serviceCalls: loginServiceCalls(h).slice(callsBefore) };
}

function withFolderNothingSetUp(h: Home): Home {
  mkdirSync(rootOf(h), { recursive: true, mode: 0o700 });
  return h;
}

function withHooks(h: Home, hooks: string): Home {
  writeFileSync(join(rootOf(withFolderNothingSetUp(h)), HOOKS), hooks, { mode: 0o600 });
  return h;
}

function setUpProblems(left: Left, where: string): string[] {
  const out: string[] = [];
  const said = `${AC5} ${where}, the first deep status must set up`;
  if (!left.changed.includes(FINISHED)) out.push(`${said}, yet it wrote no ${asHome(FINISHED)}: ${shown(left.ran)}`);
  if (!left.changed.includes(HOOKS_PATH)) out.push(`${said}, yet it wrote no ${asHome(HOOKS_PATH)}: ${shown(left.ran)}`);
  if (!left.serviceCalls.length) out.push(`${said}, yet it called no login service: ${shown(left.ran)}`);
  return out;
}

function noSetupProblems(left: Left, setupFiles: readonly string[]): string[] {
  const said = `${AC5} with ~/.deepbuild/${HOOKS} there and neither setup record, the first deep status must run no setup`;
  const out: string[] = [];
  if (left.ran.code === null) out.push(`${said}, and it must still run, yet it never ended: ${shown(left.ran)}`);
  for (const record of RECORDS) if (existsSync(join(rootOf(left.h), record))) out.push(`${said}, yet it wrote the setup record ~/.deepbuild/${record}: ${shown(left.ran)}`);
  if (left.serviceCalls.length) out.push(`${said}, yet it called the login service: ${JSON.stringify(left.serviceCalls.map((call) => call.replaceAll(left.h.tmp, '<tmp>')))}`);
  for (const path of left.changed.filter((p) => setupFiles.includes(p))) out.push(`${said}, yet it changed ${asHome(path)}, a file deep setup writes`);
  return out;
}

function sharedOnce<T>(make: () => Promise<T>): () => Promise<T> {
  let made: Promise<T> | undefined;
  return () => (made ??= make());
}

interface World { setupFiles: string[]; empty: Left; hooks: Left; planted: Left; again: Left }

const world = sharedOnce(async (): Promise<World> => {
  const reference = makeHome();
  const setup = await runAndSeeWhatChanged(reference, ['setup']);
  if (setup.ran.code !== 0) blocked(`${AC5} deep setup in a fresh home must exit 0 to name the files of setup's: ${shown(setup.ran)}`);
  if (!existsSync(join(rootOf(reference), HOOKS))) blocked(`${AC5} deep setup wrote no ~/.deepbuild/${HOOKS} to lay in a home: ${shown(setup.ran)}`);
  const setupFiles = setup.changed.filter((path) => path.startsWith('h/'));
  const hooksText = readFileSync(join(rootOf(reference), HOOKS), 'utf8');
  const hooksFor = (h: Home): string => hooksText.replaceAll(reference.tmp, h.tmp);
  const empty = await runAndSeeWhatChanged(withFolderNothingSetUp(makeHome()), ['status']);
  const hooksHome = makeHome();
  const hooks = await runAndSeeWhatChanged(withHooks(hooksHome, hooksFor(hooksHome)), ['status']);
  const plantedHome = makeHome();
  const planted = await runAndSeeWhatChanged(withHooks(plantedHome, hooksFor(plantedHome)), ['status'], PLANT);
  if (!(await hubAnswers(reference))) blocked(`${AC5} after deep setup no hub answers in its home, so deep setup --undo can't be confirmed there`);
  const undo = await deep(reference, ['setup', '--undo']);
  if (undo.code !== 0) blocked(`${AC5} deep setup --undo, confirmed, must exit 0 before the first deep status after it can be read: ${shown(undo)}`);
  const again = await runAndSeeWhatChanged(reference, ['status']);
  return { setupFiles, empty, hooks, planted, again };
});

describe(`AC5 ${AC5} In a \`~/.deepbuild\` with neither setup record and no \`claude-hooks.json\`, the first \`deep status\` sets up. With \`claude-hooks.json\` there it runs no setup: it writes no setup record, calls no login service and changes no file of setup's. After \`deep setup --undo\`, the first \`deep status\` sets up again. A planted first command that sets up over \`claude-hooks.json\` fails this test`, () => {
  it(`AC5 ${AC5}: with a ~/.deepbuild that holds neither setup record nor claude-hooks.json the first deep status sets up; with claude-hooks.json there it writes no setup record, calls no login service and changes no file deep setup writes; after deep setup --undo the first deep status sets up again`, async () => {
    const w = await world();
    const problems = [
      ...setUpProblems(w.empty, 'in a ~/.deepbuild that holds neither setup record nor claude-hooks.json'),
      ...noSetupProblems(w.hooks, w.setupFiles),
      ...setUpProblems(w.again, 'after deep setup --undo'),
    ];
    expect(problems, `${AC5} the first deep status in each home`).toEqual([]);
  }, 30 * 60_000);

  it(`AC5 ${AC5} (planted first command ${PLANT}) a first command that sets up over claude-hooks.json fails the check, naming claude-hooks.json`, async () => {
    const w = await world();
    const problems = noSetupProblems(w.planted, w.setupFiles);
    expect(problems.some((p) => p.startsWith(AC5) && p.includes(HOOKS)), `${AC5} the check must fail on DEEP_HUB_PLANT=${PLANT}, naming ${HOOKS}: ${shown(w.planted.ran)}; changed ${JSON.stringify(w.planted.changed.map(asHome))}`).toBe(true);
  }, 30 * 60_000);
});
