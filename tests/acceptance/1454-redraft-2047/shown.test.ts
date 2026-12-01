import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { expectPresented, CLAUDE, sessionId, showFigure } from '../806/figure.ts';
import { inconclusive, kept, pngSize, tasteCall, type Taste } from '../1002/first-screen-redraft/window.ts';
import {
  answerFailures, appBinary, canvasFailures, figureWorld, pressOption, raise, Recorder, REFERENCE, sessionWorld, settled, sha256File, t26, t806, useCleanup,
  type App,
} from '../1454/helpers.ts';
import {
  drawnInTheApp, holds, install, launch, LEDGER, ledgerPackage, listedCommands, loadedFailures, MINUTES, openedFailures, openEntry, see, uncovered,
} from './helpers.ts';

useCleanup();

const TASTE = fileURLToPath(new URL('./TASTE.json', import.meta.url));
const SHOTS = ['after-answer.png', 'canvas.png', 'commands.png', 'panel.png'];
const RECORDING = 'answer.gif';
const ALL = [...SHOTS, RECORDING, 'run.json'];

async function shot(app: App, name: string, out: string): Promise<void> {
  await uncovered(app);
  const picture = await app.capture(name);
  const [w, h] = pngSize(picture.path);
  if (w !== REFERENCE.width * REFERENCE.scale || h !== REFERENCE.height * REFERENCE.scale) inconclusive(`${name} is ${w} × ${h} px, not the reference window's, so this Mac can't take it`);
  copyFileSync(picture.path, join(out, name));
}

async function answered(out: string): Promise<string[]> {
  const world = await sessionWorld();
  const installed = loadedFailures('the package whose panel is shown', await install(world.home, ledgerPackage()));
  if (installed.length) return installed;
  const app = await launch(world.home);
  try {
    const asked = await raise(world, 'Which header should the release page use?');
    const recorder = new Recorder((await app.mainWindow()).id, join(t806.tempDir(), 'frames'));
    const pressed = await pressOption(app, asked);
    const reached = pressed.length ? undefined : await asked.wait();
    const answer = pressed.length ? pressed : await settled(async () => answerFailures(asked, await t26.events(world.hub), reached), 20_000);
    const recorded = await recorder.stop(join(out, RECORDING));
    if (answer.length) return answer;
    if (recorded.distinct < 2) return [`the recording of the card answered holds ${recorded.frames} frames of which ${recorded.distinct} differ, so it shows nothing answered`];
    await shot(app, 'after-answer.png', out);
    const commands = await listedCommands(app, 'commands-shown');
    if (commands.length) return commands;
    await shot(app, 'commands.png', out);
    const pressedEntry = await openEntry(app, LEDGER.pageEntry);
    const page = pressedEntry.length ? pressedEntry : await settled(async () => openedFailures(await see(app, 'page-shown')), 20_000);
    if (page.length) return page;
    const panel = await drawnInTheApp(app, 'panel-shown');
    if (panel.length) return panel;
    await shot(app, 'panel.png', out);
    return [];
  } finally {
    await app.stop();
  }
}

async function drawn(out: string): Promise<string[]> {
  const figures = await figureWorld();
  const shown = await showFigure(figures, CLAUDE, t806.t393.DOC.a);
  const sha = await expectPresented(figures, CLAUDE, shown.reply);
  const app = await launch(figures.home);
  try {
    const canvas = await canvasFailures(app, figures.home, sha, sessionId(CLAUDE));
    if (canvas.length) return canvas;
    await shot(app, 'canvas.png', out);
    return [];
  } finally {
    await app.stop();
  }
}

describe('#1454 the real app, shown to you', () => {
  it('#1454.f1f3739d screenshots of the real app after an answer, with ⌘K open, an installed panel and a canvas, taken at the reference window with a recording of one card answered, stay INCONCLUSIVE until one taste call on them is recorded', async () => {
    const out = process.env.DA1454R_SCREENS ?? t806.tempDir();
    mkdirSync(out, { recursive: true });
    const app = sha256File(await appBinary());
    const taste = JSON.parse(readFileSync(TASTE, 'utf8')) as Taste;
    const files = (): Record<string, string> => Object.fromEntries(ALL.filter((f) => existsSync(join(out, f))).map((f) => [f, sha256File(join(out, f))]));
    const run = join(out, 'run.json');
    const ran = existsSync(run) ? (JSON.parse(readFileSync(run, 'utf8')) as { app?: string }).app : undefined;
    if (!kept(taste, files(), ran, app)) {
      const failures = [...(await answered(out)), ...(await drawn(out))];
      holds('#1454.f1f3739d the window to show you isn\'t the state it should be:', failures);
      writeFileSync(run, `${JSON.stringify({ app, issue: 1454 })}\n`);
    }
    const got = files();
    expect(Object.keys(got).sort(), `the run wrote every picture and the recording to ${out}`).toEqual([...ALL].sort());
    console.log(`#1454 pictures from this run in ${out}:\n${Object.entries(got).map(([f, h]) => `  ${f}  ${h}`).join('\n')}`);
    tasteCall(taste, got);
  }, 19 * MINUTES);
});
