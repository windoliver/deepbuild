import { join } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { Stand, childEnv, cleanup, deepShow, makeHome, own, startHub, t26, t393, uuidOf, type JsonObject } from '../806/helpers.ts';
import { App, blocked, buildApp, buildHubParts, onPixels, openInTheApp, requireAScreenToReadFrom, until, type Seen } from './window.ts';

const CRITERION = '#1454.913e347e';
const SESSION = uuidOf('1454-ac4-live-session');
const DOC = `01JB1454AC4${'0'.repeat(14)}1`;
const TITLE = 'QUAY 4217';
const CAPTION = 'TIDE NORTH';
const OPEN_MS = 120_000;
const DRAW_MS = 60_000;
const READ_MS = 30_000;

const big = (id: string, name: string, text: string, pos: [number, number], order: string, size: number): JsonObject =>
  ({ id, kind: 'text@1', name, order, params: { text, font: 'body', size, weight: 700, box: { w: 700, h: Math.ceil(size * 1.4) } }, at: { pos: [pos[0], pos[1], 0] } });

const FIGURE = t393.board('Harbour chart', [800, 600], [
  t393.rect('back', 'Backdrop', [0, 0, 800, 600], 'a0', 'ground'),
  big('title', 'Title', TITLE, [40, 40], 'a1', 64),
  t393.rect('bar-high', 'High water bar', [40, 200, 600, 48], 'a2'),
  t393.rect('bar-mid', 'Mid water bar', [40, 280, 420, 48], 'a3'),
  t393.rect('bar-low', 'Low water bar', [40, 360, 240, 48], 'a4'),
  big('caption', 'Caption', CAPTION, [40, 460], 'a5', 56),
]);

let app: App | undefined;
afterEach(async () => {
  await app?.stop();
  app = undefined;
  await cleanup();
}, 60_000);

let binary = '';
beforeAll(async () => {
  if (process.platform !== 'darwin') return;
  [binary] = await Promise.all([buildApp(), buildHubParts()]);
}, 3_600_000);

async function sessionPageOpened(home: string, env: NodeJS.ProcessEnv): Promise<void> {
  let said = '';
  const opened = await until(async () => (said = await openInTheApp(home, env, `session/${SESSION}`)).startsWith('opened '), OPEN_MS);
  if (!opened) blocked(`the app never opened the session's page through deep open in ${OPEN_MS} ms: ${said}; the app said: ${app?.err().slice(-800) ?? ''}`);
}

async function readingWhere(window: App, holds: (seen: Seen) => boolean, ms: number): Promise<Seen> {
  let last = undefined as Seen | undefined;
  let why = '';
  await until(async () => {
    const seen = await window.see();
    if (typeof seen === 'string') { why = seen; return false; }
    last = seen;
    return holds(seen);
  }, ms);
  return last ?? blocked(`no reading of the uncovered window could be made in ${ms} ms: ${why}`);
}

describe('the canvas a live session draws with deep_show, in the real app\'s window', () => {
  it(`${CRITERION} a figure a live session draws with deep_show appears on that session's page in the real app's window, launched with no flag`, async () => {
    if (process.platform !== 'darwin') blocked(`the app's window draws on macOS only; this is ${process.platform}`);
    await requireAScreenToReadFrom();
    const { tmp, home } = makeHome();
    const hub = await startHub(home);
    const work = t26.makeWorktree(join(tmp, 'work'));
    const stand = Stand.start(home, work.path, 'claude-code', SESSION);
    await stand.establish(hub);
    await t26.initialize(stand);

    const env = childEnv(home);
    const window = await App.launch(binary, env, own);
    app = window;
    await sessionPageOpened(home, env);
    const before = await readingWhere(window, () => true, READ_MS);
    expect(onPixels(before, TITLE) || onPixels(before, CAPTION), `before the session draws, its page shows no figure; the window read ${JSON.stringify(before.lines).slice(0, 800)}`).toBe(false);

    const shown = await deepShow(stand, { doc: DOC, document: FIGURE, t: '0s', size: [800, 600], include: ['issues'] }, 'the live session\'s deep_show');
    expect(shown.reply['outcome'], `the live session's deep_show presents the figure: ${JSON.stringify(shown.reply).slice(0, 800)}`).toBe('presented');

    const after = await readingWhere(window, (seen) => onPixels(seen, TITLE) && onPixels(seen, CAPTION), DRAW_MS);
    const read = JSON.stringify(after.lines).slice(0, 1500);
    const named = JSON.stringify(after.names.slice(0, 60)).slice(0, 1500);
    expect(onPixels(after, TITLE), `the real window's pixels show the figure's title "${TITLE}" on the session's page within ${DRAW_MS} ms; they read ${read}; its nodes are named ${named}; picture ${after.picture}`).toBe(true);
    expect(onPixels(after, CAPTION), `the real window's pixels show the figure's caption "${CAPTION}" on the session's page; they read ${read}; picture ${after.picture}`).toBe(true);
  }, 3_600_000);
});
