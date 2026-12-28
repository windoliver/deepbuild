import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect } from 'vitest';
import { packageDigest } from '../../../packages/extension-host/src/index.ts';
import {
  App, appBinary, blocked, named, ocr, onThePage, probeBinary, reads, REPO, sees, settled, sha256File, t26, t806,
  type Line, type Picture,
} from '../1454/helpers.ts';

export const SUITE = fileURLToPath(new URL('./', import.meta.url));
export const MINUTES = 60_000;
export const AC2 = '#1454.ecdbb26a';
export const AC3 = '#1454.a94aca43';
export const AC6 = '#1454.2c46f342';
export const AC7 = '#1454.f1f3739d';
export const KIT = 'panel@1';

export const LEDGER = {
  id: 'blind/ledger',
  view: 'ext.ledger.board',
  panelText: 'Ledger board ready',
  pageEntry: 'Ledger: north',
  pageText: 'Ledger book north',
  command: 'Count ledger books',
  query: 'ledger',
} as const;
export const FAINT = {
  id: 'blind/faint',
  view: 'ext.faint.board',
  faint: 'Faint tally board',
  clear: 'Tally board loaded',
} as const;

const LEDGER_INDEX = `const strict = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

export default async function (deep) {
  await deep.registerAction('ext.ledger.count', {
    declares: 'read',
    input: strict({}),
    output: strict({ books: { type: 'array', items: { type: 'string' } } }),
  }, async () => ({ books: ['north', 'south'] }));
  await deep.registerView('ext.ledger.board', 'panel', 'sidebar', {
    pages: [{ name: 'Ledger', param: 'book', values: ['north', 'south'] }],
    commands: [{ name: 'Count ledger books', action: 'ext.ledger.count' }],
  });
}
`;
const LEDGER_PANEL = `import { View, div, v_flex } from "@deepbuild/panel";

export default class Ledger extends View {
  init(props) {
    this.page = props && props.page ? props.page : null;
  }

  render(cx) {
    const book = this.page && this.page.params ? this.page.params.book : null;
    const words = this.page ? (book ? "Ledger book " + book : "Ledger page with no book") : "Ledger board ready";
    return v_flex()
      .id("ledger")
      .size_full()
      .p(8)
      .bg(cx.theme().colors.background)
      .text_color(cx.theme().colors.foreground)
      .child(div().child(words));
  }
}
`;
const FAINT_INDEX = `export default async function (deep) {
  await deep.registerView('ext.faint.board', 'panel', 'sidebar', {});
}
`;
const FAINT_PANEL = `import { View, div, v_flex } from "@deepbuild/panel";

export default class Faint extends View {
  init(props) {
    this.page = props && props.page ? props.page : null;
  }

  render(cx) {
    return v_flex()
      .id("faint")
      .size_full()
      .p(8)
      .bg("#ffffff")
      .child(div().text_color("#9a9a9a").child("Faint tally board"))
      .child(div().text_color("#111111").child("Tally board loaded"));
  }
}
`;

function writePackage(name: string, manifest: Record<string, unknown>, index: string, panel: string): string {
  const dir = join(t806.tempDir(), name);
  mkdirSync(join(dir, 'panel'), { recursive: true });
  writeFileSync(join(dir, 'index.ts'), index);
  writeFileSync(join(dir, 'panel', 'main.js'), panel);
  const file = join(dir, 'deepbuild.json');
  const write = (digest: string): void => writeFileSync(file, `${JSON.stringify({ ...manifest, digest }, null, 2)}\n`);
  write(`d1:${'0'.repeat(64)}`);
  write(packageDigest(dir));
  return dir;
}
export const ledgerPackage = (): string => writePackage('ledger', {
  id: LEDGER.id, version: '1.0.0', actions: ['ext.ledger.count'], requires: { preview: ['deep.registerAction', 'deep.registerView'] },
}, LEDGER_INDEX, LEDGER_PANEL);
export const faintPackage = (): string => writePackage('faint', {
  id: FAINT.id, version: '1.0.0', requires: { preview: ['deep.registerView'] },
}, FAINT_INDEX, FAINT_PANEL);

export interface Installed { code: number | null; said: string }
export async function install(home: string, dir: string): Promise<Installed> {
  const ran = await t26.deep(home, ['install', dir]);
  const said = `${ran.stdout}\n${ran.stderr}`;
  if (/platform sandbox: it exited \(SIG/.test(said)) blocked(`this Mac can't run a sandboxed package, so nothing installed can load: ${said.trim().slice(-300)}`);
  if (/reads BLOCKED on panel@1/.test(said)) blocked(`panel@1 couldn't run here, so no installed panel can load: ${said.trim().slice(-300)}`);
  return { code: ran.code, said };
}
export function loadedFailures(what: string, ran: Installed): string[] {
  const out: string[] = [];
  if (ran.code !== 0) out.push(`deep install of ${what} exited ${ran.code}: ${ran.said.trim().slice(-600)}`);
  if (/not loaded/i.test(ran.said)) out.push(`deep install of ${what} says it is not loaded: ${ran.said.trim().slice(-600)}`);
  return out;
}
export function refusedInstallFailures(ran: Installed): string[] {
  const out: string[] = [];
  if (!ran.said.includes(KIT)) out.push(`deep install of a panel that fails its kit must name the kit, ${KIT}: it said ${JSON.stringify(ran.said.trim().slice(-600))}`);
  if (!ran.said.includes(FAINT.view)) out.push(`deep install of a panel that fails its kit must name the panel, ${FAINT.view}: it said ${JSON.stringify(ran.said.trim().slice(-600))}`);
  if (!/not loaded/i.test(ran.said)) out.push(`deep install of a panel that fails its kit must say it is not loaded: it said ${JSON.stringify(ran.said.trim().slice(-600))}`);
  return out;
}

const BIN = join(tmpdir(), `da1454r-bin-${userInfo().uid}`);
const run = (cmd: string, args: string[]): Promise<string> => new Promise((resolve, reject) => {
  execFile(cmd, args, { maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
    if (error) reject(Error(`${cmd} ${args.join(' ')}: ${error.message}; ${stderr.slice(-800)}`));
    else resolve(stdout);
  });
});
let compiled: Promise<string> | undefined;
function coverBinary(): Promise<string> {
  compiled ??= (async () => {
    mkdirSync(BIN, { recursive: true });
    const source = join(SUITE, 'cover.swift');
    const out = join(BIN, `cover-${sha256File(source).slice(0, 12)}`);
    if (!existsSync(out)) await run('swiftc', ['-O', '-module-cache-path', join(BIN, 'swift-cache'), source, '-o', out]);
    return out;
  })();
  return compiled;
}
export interface Cover { locked: boolean; onscreen: boolean; covered: number }
export const COVERED_MOST = 0.01;
export function coverProblem(cover: Cover): string | null {
  if (cover.locked) return 'the screen is locked, so no window draws';
  if (!cover.onscreen) return 'the app\'s window is on no screen, so its pixels are not what a person sees';
  if (cover.covered > COVERED_MOST) return `another app's window covers ${Math.round(cover.covered * 100)}% of the app's window, so its frames may be stale`;
  return null;
}
export async function uncovered(app: App): Promise<void> {
  const bin = await coverBinary();
  const read = async (): Promise<string | null> => {
    const win = await app.mainWindow();
    return coverProblem(JSON.parse(await run(bin, [String(app.pid), String(win.id)])) as Cover);
  };
  const problem = await settled(async () => {
    const found = await read();
    if (found) await app.front();
    return found ? [found] : [];
  }, 10_000);
  if (problem.length) blocked(problem[0]!);
}

export async function launch(home: string): Promise<App> {
  const app = await App.launch({ home, binary: await appBinary(), env: { DEEP_APP_APPEARANCE: 'light' } });
  await uncovered(app);
  return app;
}

export interface Seen { names: string[]; lines: Line[]; picture: Picture }
export async function see(app: App, name: string): Promise<Seen> {
  const names = named(await app.tree()).map((n) => n.name);
  const picture = await app.capture(name);
  return { names, lines: await ocr(picture), picture };
}
const listed = (names: readonly string[]): string => JSON.stringify(names.slice(0, 40));

export function listFailures(s: Pick<Seen, 'names' | 'lines'>): string[] {
  const out: string[] = [];
  for (const [what, entry] of [['page', LEDGER.pageEntry], ['command', LEDGER.command]] as const) {
    if (!s.names.includes(entry)) out.push(`⌘K lists no ${what} named "${entry}" on the window's tree; its names are ${listed(s.names)}`);
    if (!reads(s.lines, entry)) out.push(`⌘K's ${what} "${entry}" isn't on the window's pixels: they read ${sees(s.lines)}`);
  }
  return out;
}
export function openedFailures(s: Seen): string[] {
  const out: string[] = [];
  const line = s.lines.find((l) => reads([l], LEDGER.pageText));
  if (!line) out.push(`opening "${LEDGER.pageEntry}" from ⌘K didn't fill the page: the window's pixels lack "${LEDGER.pageText}" and read ${sees(s.lines)}`);
  else if (!onThePage(line, s.picture)) out.push(`"${LEDGER.pageText}" drew at ${line.box[0]} px of ${s.picture.width}: in the list, not the page`);
  if (s.names.includes(LEDGER.pageEntry)) out.push('⌘K stayed open over the page it opened');
  return out;
}
export function drawnFailures(s: Seen): string[] {
  const line = s.lines.find((l) => reads([l], LEDGER.panelText));
  if (!line) return [`the panel deep install installed isn't drawn in the window: its pixels lack "${LEDGER.panelText}" and read ${sees(s.lines)}`];
  return onThePage(line, s.picture) ? [] : [`"${LEDGER.panelText}" drew at ${line.box[0]} px of ${s.picture.width}: in the list, not the page`];
}
const squash = (text: string): string => text.toLowerCase().replace(/[^a-z0-9]/g, '');
export function refusedFailures(s: Pick<Seen, 'names' | 'lines'>): string[] {
  const out: string[] = [];
  for (const text of [FAINT.faint, FAINT.clear]) {
    if (reads(s.lines, text)) out.push(`the panel that failed ${KIT} was loaded anyway: the window draws "${text}"`);
    if (s.names.some((n) => n.includes(text))) out.push(`the panel that failed ${KIT} was loaded anyway: the window's tree holds "${text}"`);
  }
  if (s.names.includes(FAINT.view)) out.push(`the panel that failed ${KIT} was loaded anyway: ⌘K lists its page "${FAINT.view}"`);
  const node = s.names.some((n) => n.includes(FAINT.view) && n.includes(KIT));
  const pixels = squash(s.lines.map((l) => l.text).join(''));
  const drawn = pixels.includes(squash(FAINT.view)) && pixels.includes(squash(KIT));
  if (!node && !drawn) out.push(`the window must say ${FAINT.view} didn't load, naming its kit ${KIT}: no node says so (${listed(s.names)}) and its pixels read ${sees(s.lines)}`);
  return out;
}

const KEYS: Record<string, number> = { a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, c: 8, b: 11, e: 14, r: 15, t: 17, o: 31, u: 32, i: 34, l: 37, k: 40, n: 45 };
export async function typeWords(app: App, words: string): Promise<void> {
  const probe = await probeBinary();
  for (const letter of words) {
    const code = KEYS[letter] ?? blocked(`this suite has no key code for "${letter}"`);
    await run(probe, ['key', String(app.pid), String(code)]);
  }
}
export async function openCommands(app: App, shows: string): Promise<string[]> {
  await app.commandK();
  let tries = 0;
  return settled(async () => {
    const names = named(await app.tree()).map((n) => n.name);
    if (names.includes(shows)) return [];
    if (++tries % 6 === 0) await app.commandK();
    return [`⌘K didn't open in the real app, or lists no entry named "${shows}"; the window's names are ${listed(names)}`];
  }, 20_000);
}
export async function listedCommands(app: App, shot: string): Promise<string[]> {
  const opened = await openCommands(app, LEDGER.pageEntry);
  if (opened.length) return [...opened, ...listFailures(await see(app, shot))];
  await typeWords(app, LEDGER.query);
  return settled(async () => listFailures(await see(app, shot)), 10_000);
}
export async function openEntry(app: App, entry: string): Promise<string[]> {
  const press = await app.press(entry);
  return press.found && press.pressed ? [] : [`⌘K's entry "${entry}" took no press: ${JSON.stringify(press)}`];
}
export async function drawnInTheApp(app: App, shot: string): Promise<string[]> {
  const first = await settled(async () => drawnFailures(await see(app, shot)), 8000);
  if (!first.length) return [];
  const opened = await openCommands(app, LEDGER.view);
  if (opened.length) return [...first, `and ⌘K lists no page named "${LEDGER.view}" to open it from: ${opened.join('; ')}`];
  const pressed = await openEntry(app, LEDGER.view);
  if (pressed.length) return pressed;
  return settled(async () => drawnFailures(await see(app, shot)), 15_000);
}

export const holds = (id: string, failures: readonly string[]): void => expect(failures, `${id} ${failures.join('\n')}`).toEqual([]);

export interface Reported { ancestorTitles?: string[]; title: string; status: string; failureMessages?: string[] }
export interface SuiteRun { tests: Reported[]; said: string }
export const tagOf = (issue: number): RegExp => new RegExp(`#${issue}\\.[0-9a-f]{8}`);
export function runSuite(file: string, issue: number, ms: number): Promise<SuiteRun> {
  const report = join(t806.tempDir(), 'report.json');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('VITEST') && key !== 'DEEP_PROOF_VITEST_REPORT')) as NodeJS.ProcessEnv;
  const args = [join(REPO, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--no-file-parallelism', `--testNamePattern=${tagOf(issue).source}`, '--reporter=json', `--outputFile.json=${report}`, file];
  return new Promise((resolve) => {
    execFile(process.execPath, args, { cwd: REPO, env, timeout: ms, maxBuffer: 256 * 1024 * 1024 }, (error, stdout, stderr) => {
      const said = `${error?.killed ? `stopped after ${ms} ms; ` : ''}${stdout.slice(-1500)}\n${stderr.slice(-1500)}`;
      if (error?.killed || !existsSync(report)) return resolve({ tests: [], said });
      const read = JSON.parse(readFileSync(report, 'utf8')) as { testResults?: { assertionResults?: Reported[] }[] };
      resolve({ tests: (read.testResults ?? []).flatMap((f) => f.assertionResults ?? []), said });
    });
  });
}
export interface SuiteReading { blocked?: string; inconclusive?: string; failures: string[]; tagged: number }
export function suiteReading(run: SuiteRun, issue: number, file: string): SuiteReading {
  const tag = tagOf(issue);
  const name = (t: Reported): string => [...(t.ancestorTitles ?? []), t.title].join(' ');
  const words = (t: Reported): string => (t.failureMessages ?? []).join('\n');
  const tagged = run.tests.filter((t) => tag.test(name(t)));
  if (!tagged.some((t) => t.status === 'passed' || t.status === 'failed')) {
    return { blocked: `${file} ran no test tagged #${issue}.<id>, so its first-screen criteria were not judged: ${run.said.trim().slice(-800)}`, failures: [], tagged: 0 };
  }
  const stopped = tagged.find((t) => t.status === 'failed' && words(t).includes('BLOCKED:'));
  if (stopped) return { blocked: `${file}: "${name(stopped)}" was BLOCKED: ${words(stopped).slice(0, 600)}`, failures: [], tagged: tagged.length };
  const open = tagged.filter((t) => t.status !== 'passed');
  const failures = open.map((t) => `${file}: "${name(t)}" ${t.status === 'failed' ? `failed: ${words(t).slice(0, 900)}` : `did not run (${t.status})`}`);
  const unsure = open.filter((t) => t.status === 'failed' && words(t).includes('INCONCLUSIVE:'));
  if (open.length && unsure.length === open.length) return { inconclusive: `${file}: "${name(unsure[0]!)}" was INCONCLUSIVE: ${words(unsure[0]!).slice(0, 600)}`, failures, tagged: tagged.length };
  return { failures, tagged: tagged.length };
}

export async function refusedInTheApp(app: App, shot: string): Promise<string[]> {
  await openCommands(app, LEDGER.pageEntry);
  return settled(async () => refusedFailures(await see(app, shot)), 15_000);
}
