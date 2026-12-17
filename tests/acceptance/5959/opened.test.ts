import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import { ACTIONS, MOVES, RATE, THEME, actionIndex, actionsOnly, figure, logicGame, soundGame, type Piece } from './fixtures.ts';
import { AC, PLANTED, REPO, TIMEOUT, appHashes, appMix, exported, failsNaming, none, once, opened, shellGame, show, type Read, type Span } from './helpers.ts';

const STARTED = 30;
const game = once(logicGame);
const shipped = once(() => exported(game()));
const stays = (piece: Piece, at: Read): string => `${piece.name}: the opened page stays on step ${at.step}, paused ${at.paused}`;
const unlike = (piece: Piece, how: string, read: Read, app: string[]): string[] =>
  read.hash === app[read.step - 1] ? [] : [`${piece.name}, ${how} step ${read.step}: the page's step hash is ${read.hash} and the app's ${app[read.step - 1]}`];

async function openedAndPressed(planted?: string): Promise<string[]> {
  return opened(planted ? exported(game(), planted) : shipped(), async (page) => {
    const started = await page.until((r) => r.step >= STARTED);
    if (started.step < STARTED) return [stays(game(), started)];
    await page.key(ACTIONS.right);
    const pressed = await page.until((r) => r.entries.length > 0);
    const last = await page.until((r) => r.step >= pressed.step + STARTED);
    const written = last.entries.map(({ control, value }) => ({ control, value }));
    const press = [{ control: MOVES, value: { action: actionIndex('right'), repeat: 0 } }];
    return [
      ...(isDeepStrictEqual(written, press) ? [] : [`a press of ${ACTIONS.right} writes ${show(written)}, not ${show(press)}`]),
      ...unlike(game(), 'played to', last, appHashes(game(), last.entries, last.step)),
    ];
  });
}

async function startedOf(pieces: { piece: Piece; fragment?: string; at: number }[], planted?: string): Promise<string[]> {
  const failures: string[] = [];
  for (const { piece, fragment = '', at } of pieces) {
    const read = await opened(exported(piece, planted), (page) => page.twoSecondsAfterReady(), { fragment });
    const still = { paused: true, currentTime: at };
    if (!isDeepStrictEqual(read, [still, still])) failures.push(`${piece.name} at index.html${fragment} started: at ready and 2 s later it reads ${show(read)}`);
  }
  return failures;
}
const stillPieces = (): { piece: Piece; at: number }[] => [{ piece: figure(), at: 0 }, { piece: actionsOnly(), at: 0 }];

const CLICKED_AFTER = 2;
const SPAN = RATE / 10;
const BEFORE_THE_CLICK: Span[] = [0.1, 0.5, 0.9, 1.3, 1.7].map((s) => ({ from: s * RATE, frames: SPAN }));
const soundPiece = once(() => soundGame(REPO));
const loudest = (samples: Float32Array): number => samples.reduce((most, v) => Math.max(most, Math.abs(v)), 0);

async function soundAroundAClick(planted?: string): Promise<string[]> {
  const piece = await soundPiece();
  return opened(exported(piece, planted), async (page) => {
    const started = await page.until((r) => r.currentTime >= CLICKED_AFTER);
    if (started.currentTime < CLICKED_AFTER) return [stays(piece, started)];
    const early: string[] = [];
    for (const span of BEFORE_THE_CLICK) {
      const { mix } = await page.read({ mix: span });
      if (mix && loudest(mix) > 0) early.push(`before any click the page mixed the sound ${THEME} at ${span.from / RATE} s`);
    }
    if (early.length) return early;
    await page.click();
    const clicked = await page.read();
    let span: Span = { from: 0, frames: SPAN };
    let heard: Float32Array | null = null;
    for (const end = Date.now() + 15_000; !heard && Date.now() < end;) {
      const now = await page.until((r) => r.currentTime >= clicked.currentTime + 1);
      span = { from: Math.round((now.currentTime - 0.5) * RATE), frames: SPAN };
      heard = (await page.read({ mix: span })).mix;
    }
    const where = `after a click at ${clicked.currentTime} s, the sound ${THEME} at the piece's time ${span.from / RATE} s`;
    if (!heard) return [`${where} isn't mixed`];
    const [app] = appMix(piece, [span]);
    const off = loudest(heard.map((v, i) => v - app![i]!));
    return loudest(app!) > 0.1 && off < 0.001 ? [] : [`${where} differs from the app's mix by ${off}, whose loudest sample is ${loudest(app!)}`];
  });
}

const STEPS = [30, 90, 150] as const;

describe('an exported game opened in the web player', () => {
  it(`${AC[1]} the logic game's index.html, opened with no play(), click or focus, runs its steps, a press of D writes its action's entry, and the last step's hash is the app's on that entry`, async () => {
    none(await openedAndPressed(), 'the opened logic game');
  }, TIMEOUT);

  it(`${AC[1]} a planted player that ignores autoplay fails, naming the step it stays on`, async () => {
    failsNaming(await openedAndPressed(PLANTED.ignoresAutoplay), 'stays on step 0', 'the planted player');
  }, TIMEOUT);

  it(`${AC[2]} the shell game's index.html, opened the same way, runs its steps from the title screen, and the Down key moves the focus onto its first control and then its second`, async () => {
    await opened(exported(shellGame()), async (page) => {
      const row = (r: Read): { step: number; focus: string | null } => r.shell?.['steps']?.[0] ?? { step: -1, focus: null };
      const started = await page.until((r) => row(r).step >= STARTED);
      expect(row(started).step, `the opened shell game runs its steps; its shell reads ${show(started.shell?.['steps'])}, paused ${started.paused}`).toBeGreaterThanOrEqual(STARTED);
      const focus = [row(started).focus];
      for (let presses = 0; presses < 2; presses++) {
        await page.key('ArrowDown');
        focus.push(row(await page.until((r) => row(r).focus !== focus.at(-1))).focus);
      }
      expect(focus, 'the focus before a key and after each press').toEqual([null, 'levels_button', 'settings_button']);
      const rows = (await page.read({ shell: { from: 0, to: STARTED } })).shell!['steps'] as { step: number; screen: string }[];
      expect(rows.map(({ step, screen }) => [step, screen]), 'the steps the page ran first').toEqual(Array.from({ length: STARTED }, (_, step) => [step, 'title']));
    });
  }, TIMEOUT);

  it(`${AC[3]} a figure, a piece with an actions control and no logic item, and the logic game at index.html#t=1 each still read paused and the same currentTime 2 s after ready`, async () => {
    none(await startedOf([...stillPieces(), { piece: game(), fragment: '#t=1', at: 1 }]), 'the pieces that stay still');
  }, TIMEOUT);

  it(`${AC[3]} a planted export that writes autoplay for every piece fails, naming each piece that started`, async () => {
    const failures = await startedOf(stillPieces(), PLANTED.everyPiece);
    for (const { piece } of stillPieces()) failsNaming(failures, `${piece.name} at index.html started`, 'the planted export');
  }, TIMEOUT);

  it(`${AC[4]} the logic game with sound, opened where a page may sound with no gesture, plays 2 s and mixes none, and after one click mixes the app's sound at the piece's time`, async () => {
    none(await soundAroundAClick(), 'the opened game with sound');
  }, TIMEOUT);

  it(`${AC[4]} a planted player that isn't muted fails, naming the sound it mixed before the click`, async () => {
    failsNaming(await soundAroundAClick(PLANTED.notMuted), `before any click the page mixed the sound ${THEME}`, 'the planted player');
  }, TIMEOUT);

  it(`${AC[5]} the logic game's step hashes at three steps, read by a seek with the player paused, are the app's`, async () => {
    const app = appHashes(game(), [], STEPS.at(-1)!);
    none(await opened(shipped(), async (page) => {
      await page.pause();
      const failures: string[] = [];
      for (const step of STEPS) {
        const read = await page.seek(step);
        failures.push(...(read.step === step ? [] : [`a seek to step ${step} reads step ${read.step}`]), ...unlike(game(), 'sought to', read, app));
      }
      return failures;
    }), 'the sought steps');
  }, TIMEOUT);

  it(`${AC[5]} the play that started by itself has the app's step hashes too, and the same ones a seek back to its steps reads`, async () => {
    none(await opened(shipped(), async (page) => {
      const played: Read[] = [];
      for (const step of STEPS) {
        const read = await page.until((r) => r.step >= step);
        if (read.step < step) return [stays(game(), read)];
        played.push(read);
      }
      await page.pause();
      const app = appHashes(game(), [], played.at(-1)!.step);
      const failures: string[] = [];
      for (const read of played) failures.push(...unlike(game(), 'played to', read, app), ...unlike(game(), 'sought back to', await page.seek(read.step), app));
      return failures;
    }), 'the play that started by itself');
  }, TIMEOUT);
});
