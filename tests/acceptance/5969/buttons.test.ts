import { isDeepStrictEqual } from 'node:util';
import { describe, it } from 'vitest';
import { ACTIONS, MOVES, SAVE_STEP, SLOT, actionIndex, carryRecord, profileGame, profileRecord, saveGame, type Obj } from './fixtures.ts';
import { AC, PLANTED, TIMEOUT, appHashes, exported, failsNaming, none, once, opened, shellGame, show, written, type Page, type Read } from './helpers.ts';

const RUN_ON = 30;
const PLAYED = SAVE_STEP + 120;
const HELD = 30;
const game = once(saveGame);
const profiled = once(profileGame);
const moves = (r: Read): Obj[] => r.entries.filter((e) => e['control'] === MOVES).map(({ control, value }) => ({ control, value }));
const saved = (r: Read): boolean => r.saves.some((s) => s['slot'] === SLOT && s['step'] === SAVE_STEP);

interface Keyed { stepOf: (r: Read) => number; key: string; took: (before: Read, after: Read) => boolean; wrote: (before: Read, after: Read) => string | null }
const logicKeys: Keyed = {
  stepOf: (r) => r.step,
  key: ACTIONS.right,
  took: (before, after) => moves(after).length > moves(before).length,
  wrote: (before, after) => {
    const added = moves(after).slice(moves(before).length);
    const press = [{ control: MOVES, value: { action: actionIndex('right'), repeat: 0 } }];
    return isDeepStrictEqual(added, press) ? null : `a press of ${ACTIONS.right} writes ${show(added)}, not ${show(press)}`;
  },
};
const keysOf = (r: Read): string[] => r.shell?.keys ?? [];
const shellKeys: Keyed = {
  stepOf: (r) => r.shell?.step ?? -1,
  key: 'ArrowDown',
  took: (before, after) => keysOf(after).length > keysOf(before).length,
  wrote: (before, after) => {
    const added = keysOf(after).slice(keysOf(before).length);
    return isDeepStrictEqual([added, after.shell?.focus], [['ArrowDown'], 'levels_button']) ? null : `a press of ArrowDown enters ${show(added)} and leaves the focus on ${after.shell?.focus}, not one ArrowDown onto levels_button`;
  },
};

interface Went { failures: string[]; back?: Read; last?: Read }
async function goesOnAfter(page: Page, button: string, keyed: Keyed, file?: string): Promise<Went> {
  const { stepOf } = keyed;
  const before = await page.read();
  const missing = await page.press(button, file);
  if (missing.length) return { failures: missing };
  const back = await page.until((r) => stepOf(r) < stepOf(before));
  if (stepOf(back) >= stepOf(before)) return { failures: [`after ${button} the page reads step ${stepOf(back)}, past step ${stepOf(before)} where it was clicked`] };
  const ran = await page.until((r) => stepOf(r) >= stepOf(back) + RUN_ON);
  if (stepOf(ran) < stepOf(back) + RUN_ON) return { failures: [`after ${button} the page stays on step ${stepOf(ran)}, paused ${ran.paused}`], back };
  await page.key(keyed.key);
  const pressed = await page.until((r) => keyed.took(ran, r));
  if (!keyed.took(ran, pressed)) return { failures: [`after ${button} a press of ${keyed.key} reaches no game: the keyboard is on ${await page.focused()}`], back };
  const last = await page.until((r) => stepOf(r) >= stepOf(pressed) + RUN_ON);
  const wrote = keyed.wrote(ran, last);
  return { failures: wrote ? [`after ${button} ${wrote}`] : [], back, last };
}

const playedToTheSave = async (page: Page): Promise<string[]> => {
  const played = await page.until((r) => saved(r) && r.step >= PLAYED, 60_000);
  return saved(played) && played.step >= PLAYED ? [] : [`the opened game lists no save of slot ${SLOT} at step ${SAVE_STEP} by step ${PLAYED}: it reads step ${played.step}, paused ${played.paused}, saves ${show(played.saves)}`];
};

async function aSaveOpened(button: 'Open save' | 'Import save', planted?: string): Promise<string[]> {
  return opened(exported(game(), planted), async (page) => {
    const unsaved = await playedToTheSave(page);
    if (unsaved.length) return unsaved;
    const file = button === 'Import save' ? await page.exportSave() : undefined;
    const { failures, back, last } = await goesOnAfter(page, button, logicKeys, file);
    if (back && back.step < SAVE_STEP) failures.push(`after ${button} the page went back to step ${back.step}, before the save's step ${SAVE_STEP}`);
    if (failures.length || !last) return failures;
    const app = appHashes(game(), last.entries, last.step);
    return last.hash === app[last.step - 1] ? [] : [`after ${button} the page's step hash at step ${last.step} is ${last.hash} and the app's ${app[last.step - 1]}`];
  });
}

async function aProfileButton(button: 'Start fresh' | 'Import profile'): Promise<string[]> {
  const file = button === 'Import profile' ? written(profileRecord()) : undefined;
  return opened(exported(profiled()), async (page) => {
    const played = await page.until((r) => r.step >= PLAYED, 60_000);
    if (played.step < PLAYED) return [`before ${button} the opened game reads step ${played.step}, paused ${played.paused}`];
    return (await goesOnAfter(page, button, logicKeys, file)).failures;
  });
}

async function aRecordImported(): Promise<string[]> {
  const shell = shellGame();
  const file = written(carryRecord(shell.levelOne, shell.levelOneDoc));
  return opened(exported(shell), async (page) => {
    const played = await page.until((r) => shellKeys.stepOf(r) >= PLAYED, 60_000);
    if (shellKeys.stepOf(played) < PLAYED) return [`before Import record the opened shell game reads step ${shellKeys.stepOf(played)}, paused ${played.paused}`];
    return (await goesOnAfter(page, 'Import record', shellKeys, file)).failures;
  });
}

async function pausedFirst(planted?: string): Promise<string[]> {
  return opened(exported(game(), planted), async (page) => {
    const unsaved = await playedToTheSave(page);
    if (unsaved.length) return unsaved;
    const file = await page.exportSave();
    await page.pause();
    const failures: string[] = [];
    for (const [button, chosen] of [['Open save', undefined], ['Import save', file]] as const) {
      await page.seek(PLAYED / 60);
      const before = await page.read();
      const missing = await page.press(button, chosen);
      if (missing.length) { failures.push(...missing); continue; }
      await page.until((r) => r.step !== before.step);
      await page.frames(HELD);
      const after = await page.read();
      if (!after.paused) failures.push(`after ${button} the page plays: it reads paused false at step ${after.step}, where a script had paused it`);
      else if (after.step !== SAVE_STEP) failures.push(`after ${button} the paused page reads step ${after.step}, not the save's step ${SAVE_STEP}`);
    }
    return failures;
  });
}

describe('an exported game after its player presses one of the page\'s save buttons', () => {
  it(`${AC[1]} the logic game left playing runs on from the save a click on Open save opens, with no play(), a press of D writes its action's entry, and the step hash is the app's`, async () => {
    none(await aSaveOpened('Open save'), 'the game after Open save');
  }, TIMEOUT);

  it(`${AC[1]} the logic game left playing runs on from the save a click on Import save opens from the file Export save gave, and a press of D writes its action's entry`, async () => {
    none(await aSaveOpened('Import save'), 'the game after Import save');
  }, TIMEOUT);

  it(`${AC[1]} a planted player that stays paused after the button fails, naming the step it stays on`, async () => {
    failsNaming(await aSaveOpened('Open save', PLANTED.staysPaused), `stays on step ${SAVE_STEP}`, 'the planted player');
  }, TIMEOUT);

  it(`${AC[2]} the game with a profile record runs on from its start after a click on Start fresh, and after a click on Import profile, and a press of D writes its action's entry`, async () => {
    const failures: string[] = [];
    for (const button of ['Start fresh', 'Import profile'] as const) failures.push(...(await aProfileButton(button)));
    none(failures, 'the game after Start fresh and after Import profile');
  }, TIMEOUT);

  it(`${AC[2]} the shell@1 game runs on from its start after a click on Import record, and a press of ArrowDown moves its focus onto its first control`, async () => {
    none(await aRecordImported(), 'the shell game after Import record');
  }, TIMEOUT);

  it(`${AC[3]} the logic game paused first by a script reads paused at the save's step after a click on Open save and after one on Import save`, async () => {
    none(await pausedFirst(), 'the game paused first');
  }, TIMEOUT);

  it(`${AC[3]} a planted player that plays after each button fails, naming the button it played after`, async () => {
    failsNaming(await pausedFirst(PLANTED.playsPaused), 'after Open save the page plays', 'the planted player');
  }, TIMEOUT);
});
