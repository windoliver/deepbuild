import { copyFileSync, cpSync, existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { AC1, MINUTE, NODE, REPO, SYSTEM32, blocked, buildEnv, cleanup, freshHome, requireWindows, run, shown, tempFolder, tilde, type Ran } from './helpers.ts';
import { isPng } from './png.ts';
import { FILM, exportArgs, stillRecord, type StillRecord } from './fixtures/still.ts';

afterAll(cleanup);

const MAC_STILL = join(REPO, 'docs', 'evidence', '4155', 'still-darwin.json');
const CORE = /^deep-show(\.exe)?$/i;

let laidOut: Promise<string> | undefined;
function appFolder(): Promise<string> {
  laidOut ??= (async () => {
    requireWindows();
    if (!existsSync(join(REPO, 'packages', 'cli', 'dist', 'main.js'))) blocked('packages/cli/dist/main.js is missing; run npm run build --workspaces first');
    const app = join(tempFolder(), 'DeepBuild');
    const runtime = join(app, 'runtime');
    const r = await run(NODE, [join(REPO, 'scripts', 'app-runtime.mjs'), '--out', runtime], { cwd: REPO, env: buildEnv(), ms: 90 * MINUTE });
    if (r.code !== 0 || !existsSync(join(runtime, 'bin', 'deep.cmd'))) blocked(`the app's runtime folder couldn't be laid out: node scripts/app-runtime.mjs --out <app>\runtime: ${shown(r)}`);
    return app;
  })();
  return laidOut;
}

interface Still { ran: Ran; png: Buffer | null }
async function exportStill(app: string): Promise<Still> {
  const h = freshHome();
  const film = join(h.home, 'film.json');
  copyFileSync(FILM, film);
  const out = join(h.home, 'still.png');
  const deep = join(app, 'runtime', 'bin', 'deep.cmd');
  const line = [deep, ...exportArgs(film, out)].map((arg) => `"${arg}"`).join(' ');
  const ran = await run(join(SYSTEM32, 'cmd.exe'), ['/d', '/s', '/c', `"${line}"`], { cwd: h.home, env: h.env, verbatim: true, ms: 10 * MINUTE });
  return { ran, png: existsSync(out) ? readFileSync(out) : null };
}
const stillProblems = (s: Still): string[] => [
  ...(s.ran.code === 0 ? [] : [`deep export exited ${s.ran.code}`]),
  ...(s.png && isPng(s.png) ? [] : [s.png ? 'what it wrote at --out is no PNG' : 'it wrote nothing at --out']),
];

let drawn: Promise<Still> | undefined;
const theStill = (): Promise<Still> => (drawn ??= appFolder().then(exportStill));

function filesNamed(dir: string, name: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return filesNamed(path, name);
    return name.test(entry.name) ? [path] : [];
  });
}

describe(`${AC1} On Windows, deep export draws a still from the app's own folder, as on a Mac`, () => {
  it(`${AC1} from the app's folder, copied outside the checkout with a home of its own and nothing on PATH, deep export writes the release film's still as a PNG`, async () => {
    const s = await theStill();
    expect(stillProblems(s), `deep export from the app's folder: ${shown(s.ran)}`).toEqual([]);
  }, 120 * MINUTE);

  it(`${AC1} the still's pixels equal the still the Mac's app folder draws of the same film at the same frame`, async () => {
    const s = await theStill();
    expect(stillProblems(s), `deep export from the app's folder: ${shown(s.ran)}`).toEqual([]);
    const windows = stillRecord(s.png!, process.platform);
    if (!existsSync(MAC_STILL)) blocked(`no Mac's still is kept at docs/evidence/4155/still-darwin.json; on the reference Mac run node tests/acceptance/4155/fixtures/still.ts DeepBuild.app/Contents/Resources/runtime/bin/deep and keep its line there. This machine's: ${JSON.stringify(windows)}`);
    const mac = JSON.parse(readFileSync(MAC_STILL, 'utf8')) as StillRecord;
    if (mac.platform !== 'darwin' || mac.film !== windows.film || mac.still !== windows.still) blocked(`docs/evidence/4155/still-darwin.json is ${JSON.stringify(mac)}, not a Mac's still of film ${windows.film} at frame ${windows.still}`);
    expect({ width: windows.width, height: windows.height, pixels: windows.pixels }, "the Windows still's size and the SHA-256 of its RGBA pixels, against the Mac's").toEqual({ width: mac.width, height: mac.height, pixels: mac.pixels });
  }, 120 * MINUTE);

  it(`${AC1} (wrong program) the same app folder with every file named deep-show taken out draws no still, and the check fails it`, async () => {
    const app = await appFolder();
    const planted = join(tempFolder(), 'DeepBuild');
    cpSync(app, planted, { recursive: true });
    const cores = filesNamed(planted, CORE);
    if (!cores.length) blocked(`the app's folder holds no file named deep-show or deep-show.exe, the canvas core the issue names, so this wrong program can't be planted`);
    for (const core of cores) rmSync(core, { force: true });
    const s = await exportStill(planted);
    expect(stillProblems(s), `the app folder without ${cores.map((c) => tilde(c.slice(planted.length + 1))).join(', ')} still drew a still, so its still came from outside its folder: ${shown(s.ran)}`).not.toEqual([]);
  }, 120 * MINUTE);
});
