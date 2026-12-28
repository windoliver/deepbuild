import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { DEEPEST, GAME, TRANSITION, sha256, type Obj } from './game.ts';
import {
  AC, TIMEOUT, determinism, exported, failsNaming, game, inReplica, none, playing, rowFailures, same, shipped, show, type Device, type PagePlayed, type Played, type Player, type Row,
} from './helpers.ts';

const once = <T>(make: () => Promise<T>): (() => Promise<T>) => { let made: Promise<T> | undefined; return () => (made ??= make()); };
const replayOf = (page: PagePlayed): Promise<Played> => inReplica(page.inputs, page.size, page.rows.length);

async function enterLevelOne(p: Player): Promise<void> {
  await p.activate('levels_button');
  await p.activate('level_1_button');
  await p.toLevelStep(5);
}
async function collectAndFinish(p: Player): Promise<void> {
  await p.act('collect');
  await p.act('finish');
  await p.steps(TRANSITION + 8);
}
async function titleToTheEndOfLevelTwo(p: Player): Promise<PagePlayed> {
  await p.activate('credits_button');
  await p.activate('credits_back');
  await enterLevelOne(p);
  await p.act('fall');
  await p.steps(TRANSITION + 8);
  await p.activate('game_over_levels_button');
  await p.activate('level_1_button');
  await p.act('collect');
  await p.pause();
  await p.steps(TRANSITION + 30);
  await p.activate('resume_button');
  await collectAndFinish(p);
  await p.activate('level_2_button');
  await collectAndFinish(p);
  await p.activate('pick_1_button');
  return p.played();
}
const byKeys = once(() => playing({}, titleToTheEndOfLevelTwo));

const DESIGNED_ARRAYS = ['screen', 'level', 'selected', 'unlocked', 'paused', 'opened_by', 'text_size', 'reduced_motion', 'volume', 'bindings', 'toggle', 'done', 'custom', 'focus_stack'];
function deviceFailures(keys: PagePlayed, other: PagePlayed, device: Device): string[] {
  const names = [...new Set([...Object.keys(keys.arrays), ...Object.keys(other.arrays)])];
  return [
    ...names.filter((n) => !DESIGNED_ARRAYS.includes(n)).map((n) => `the shell's array "${n}" is none the design gives it`),
    ...names.filter((n) => !same(keys.arrays[n], other.arrays[n])).map((n) => `the shell's array "${n}" ends as ${show(keys.arrays[n])} by keys and ${show(other.arrays[n])} by ${device}`),
    ...(keys.rows.at(-1)!.hash === other.rows.at(-1)!.hash ? [] : [`the journey ends on ${keys.rows.at(-1)!.hash} by keys and ${other.rows.at(-1)!.hash} by ${device}`]),
  ];
}

interface Reloaded { before: PagePlayed; kept: string[]; first: Row; keptAfter: string[]; entered: Obj | undefined }
async function reloadedInLevelTwo(p: Player): Promise<Reloaded> {
  await enterLevelOne(p);
  await collectAndFinish(p);
  await p.activate('level_2_button');
  await p.toLevelStep(5);
  const [before, kept] = [await p.played(), await p.records()];
  await p.reload();
  const [first, keptAfter] = [(await p.played()).rows[0]!, await p.records()];
  if (!first.unlocked[1]) return { before, kept, first, keptAfter, entered: undefined };
  await p.activate('levels_button');
  await p.activate('level_2_button');
  return { before, kept, first, keptAfter, entered: (await p.played()).entered.at(-1) };
}
function lostRecords({ before, kept, first, keptAfter, entered }: Reloaded): string[] {
  const record = String(before.carry[0]?.['sha256']);
  return [
    ...(kept.includes(record) ? [] : [`the carry record ${record} level 1 wrote isn't in the browser's storage, which holds ${show(kept)}`]),
    ...(keptAfter.includes(record) ? [] : [`the carry record ${record} is lost on the reload`]),
    ...(same([first.unlocked, first.done], [[true, true], [true, false]]) ? [] : [`the profile record is lost on the reload: unlocked is ${show(first.unlocked)} and done ${show(first.done)}`]),
    ...(entered?.['carry'] === record ? [] : [`level 2 starts without the carry record ${record} after the reload: ${show(entered)}`]),
  ];
}

const [PAUSED_AT, HELD_FOR, PRESSED_AT, PLAYED_TO] = [400, 600, 450, 700];
async function pausedInLevelOne(p: Player): Promise<PagePlayed> {
  await p.activate('levels_button');
  await p.activate('level_1_button');
  await p.toLevelStep(PAUSED_AT);
  const { step } = await p.pause();
  await p.steps(TRANSITION + 8);
  await p.send({ key: 'ArrowDown' });
  await p.toStep(step + HELD_FOR - 1);
  await p.send({ key: 'Enter' });
  await p.toLevelStep(PRESSED_AT);
  await p.act('collect');
  await p.toLevelStep(PLAYED_TO);
  return p.played();
}
async function neverPaused({ rows, inputs, size }: PagePlayed): Promise<Row[]> {
  const started = rows.find((r) => r.level_step === 1)!.step;
  const { step, ...collect } = inputs.at(-1)!;
  const presses = [...inputs.filter((i) => i['step'] < started), { step: started + rows[step - 1]!.level_step, ...collect }];
  return (await inReplica(presses, size, started + rows.at(-1)!.level_step)).rows;
}
function pauseFailures(paused: Row[], unpaused: Row[]): string[] {
  const reached = (rows: Row[], n: number): Row | undefined => rows.find((r) => r.level === 0 && r.level_step >= n);
  return Array.from({ length: paused.at(-1)!.level_step }, (_, i) => i + 1)
    .filter((n) => reached(paused, n)?.hash !== reached(unpaused, n)?.hash)
    .map((n) => `level 1's step ${n} hashes to ${String(reached(paused, n)?.hash)} in the run paused at ${PAUSED_AT}, and to ${String(reached(unpaused, n)?.hash)} in one never paused`);
}

async function pastTheDeepestLayer(p: Player): Promise<PagePlayed> {
  await p.activate('deep_button');
  for (let opened = 1; opened < DEEPEST; opened++) await p.activate('deeper');
  await p.activate('deeper');
  return p.played();
}
function ninthLayerFailures({ rows, track, refusals }: PagePlayed): string[] {
  const step = Number(track.filter((e) => e['shell']?.['control'] === 'deeper')[DEEPEST - 1]?.['step'] ?? -1);
  const [before, after] = [rows[step - 1], rows[step]];
  if (!before || !after) return ['the ninth activation writes no entry'];
  const refusal = refusals.map((r) => [r['code'], r['step'], r['screen'], r['control'], r['modal']]);
  return [
    ...(before.layers.length === DEEPEST + 1 ? [] : [`${before.layers.length - 1} modal layers are open before step ${step}, not ${DEEPEST}`]),
    ...(after.layers.length === before.layers.length ? [] : [`the activation at step ${step} opens ${after.layers.at(-1)} as modal layer ${after.layers.length - 1}`]),
    ...(after.hash === before.hash ? [] : [`the activation at step ${step} changes the full-state hash`]),
    ...(same(refusal, [['ui.modal_depth', step, 'deep', 'deeper', 'deep']]) ? [] : [`the run's refusals are ${show(refusal)}, not ui.modal_depth at step ${step}`]),
  ];
}

describe('the game shell in the web player', () => {
  it(`${AC[1]} the fixture game, driven by keys from the title to the end of level 2, gives at every step the screen, the focus and the full-state hash of the replica's run on the same inputs`, async () => {
    const page = await byKeys();
    const shown = new Set(page.rows.map((r) => r.screen ?? `level ${r.level + 1}`));
    expect([...shown].sort(), 'the journey shows each of these').toEqual(['credits', 'game_over', 'level 1', 'level 2', 'levels', 'pause', 'title']);
    expect(page.rows.at(-1), 'the journey ends on the level select with both levels done').toMatchObject({ screen: 'levels', done: [true, true] });
    none(rowFailures(page.rows, (await replayOf(page)).rows), 'the web player against the replica, row by row');
  }, TIMEOUT);

  it(`${AC[1]} a planted player that draws the screens and never loads a level's document fails, naming the level`, async () => {
    const page = await playing({ planted: 'web_shell_never_loads_level' }, async (p) => {
      await p.activate('levels_button');
      await p.activate('level_1_button');
      await p.steps(30);
      return p.played();
    });
    failsNaming(rowFailures(page.rows, (await replayOf(page)).rows), ['in level 1', 'level_step is 0'], 'the player that loads no level');
  }, TIMEOUT);

  it(`${AC[2]} the same journey by a pad and by touches writes the same entries, gives the replica's rows and ends on the same full-state hash as by keys`, async () => {
    const keys = await byKeys();
    for (const device of ['pad', 'touch'] as const) {
      const page = await playing({ device }, titleToTheEndOfLevelTwo);
      expect(page.track.map((e) => e['shell']), `the shell's entries by ${device}`).toEqual(keys.track.map((e) => e['shell']));
      none(rowFailures(page.rows, (await replayOf(page)).rows), `the web player by ${device} against the replica`);
      none(deviceFailures(keys, page, device), `the journey by ${device} against the one by keys`);
    }
  }, TIMEOUT);

  it(`${AC[2]} a planted player that keeps the focused control in the shell's arrays fails, naming the array`, async () => {
    const pick = (device: Device): Promise<PagePlayed> => playing({ device, planted: 'web_shell_focus_in_arrays' }, async (p) => {
      await p.activate('levels_button');
      await p.activate('pick_1_button');
      return p.played();
    });
    const failures = deviceFailures(await pick('keys'), await pick('touch'), 'touch');
    failsNaming(failures, ['"focus" ends as', 'by touch'], 'the player that hashes focus');
    failsNaming(failures, ['the journey ends on'], 'the player that hashes focus');
  }, TIMEOUT);

  it(`${AC[3]} the bundle lists and holds every screen's and level's document by hash, and a planted export that leaves out level 2's fails its read-back, naming the file, and writes no bundle`, () => {
    const { screens, levels } = game();
    const whole = shipped();
    expect(whole.reply['outcome'], `the fixture game exports: ${show(whole.reply)}`).toBe('exported');
    const listed = (whole.reply['receipt']['files'] as Obj[]).map((f) => ({ path: String(f['path']), stored: f['sha256'], document: f['inflated']?.['sha256'] ?? f['sha256'] }));
    const fileOf = (sha: string | undefined): string | undefined => listed.find((f) => f.document === sha && sha256(readFileSync(join(whole.folder, f.path))) === f.stored)?.path;
    const missing = Object.entries({ ...screens, 'level 1': levels[0], 'level 2': levels[1] }).filter(([, sha]) => !fileOf(sha)).map(([name]) => name);
    expect(missing, 'the documents the bundle lacks').toEqual([]);
    const short = exported('web_shell_leaves_out_level');
    expect([short.reply['outcome'], short.reply['code'], short.reply['file']], `the read-back fails on level 2's file: ${show(short.reply)}`).toEqual(['failed', 'export.fidelity', fileOf(levels[1])]);
    expect(existsSync(short.folder), 'the planted export writes no bundle').toBe(false);
  }, TIMEOUT);

  it(`${AC[4]} finishing level 1 writes its carry record, level 2 starts with it at step 0 on the replica's hash, and a reload keeps level 2 unlocked, level 1 done and the record`, async () => {
    const run = await playing({}, reloadedInLevelTwo);
    const replica = await replayOf(run.before);
    none(rowFailures(run.before.rows, replica.rows), 'the web player against the replica');
    expect(run.before.carry, 'the carry record level 1 writes').toEqual(replica.carry);
    expect(run.before.carry, 'level 1 writes one carry record').toMatchObject([{ level: 0, arrays: { collects: [1] } }]);
    expect(run.before.entered.at(-1), 'level 2 starts with that record').toMatchObject({ level: 1, carry: replica.carry[0]!['sha256'], arrays: replica.carry[0]!['arrays'] });
    none(lostRecords(run), 'the records across the reload');
  }, TIMEOUT);

  it(`${AC[4]} a planted player that keeps the carry record and the profile record in memory loses them on the reload and fails, naming each`, async () => {
    const run = await playing({ planted: 'web_shell_records_in_memory' }, reloadedInLevelTwo);
    const failures = lostRecords(run);
    failsNaming(failures, [`the carry record ${String(run.before.carry[0]?.['sha256'])}`, 'lost on the reload'], 'the player that keeps its records in memory');
    failsNaming(failures, ['the profile record is lost'], 'the player that keeps its records in memory');
  }, TIMEOUT);

  it(`${AC[5]} a level paused at its step ${PAUSED_AT} for ${HELD_FOR} shell steps reaches at each later step the hash of a run never paused, and a seek past the pause equals playing to it`, async () => {
    const { page, sought } = await playing({ held: true }, async (p) => {
      const played = await pausedInLevelOne(p);
      const at = (n: number): Row => played.rows.find((r) => r.level_step === n)!;
      return { page: played, sought: [[await p.seek(at(100).step), at(100)], [await p.seek(at(PRESSED_AT + 50).step), at(PRESSED_AT + 50)]] };
    });
    expect(page.rows.filter((r) => r.paused).map((r) => r.level_step), 'every paused step holds the level at its step').toEqual(Array(HELD_FOR).fill(PAUSED_AT));
    expect(page.rows.at(-1)!.level_step, 'the level plays on after the pause').toBeGreaterThanOrEqual(PLAYED_TO);
    none(pauseFailures(page.rows, await neverPaused(page)), 'the paused run against one never paused');
    for (const [landed, played] of sought) expect(landed, `a seek to the pause run's step ${played!.step}`).toEqual(played);
  }, TIMEOUT);

  it(`${AC[5]} a planted player that steps the level behind the pause screen fails, naming the first step`, async () => {
    const page = await playing({ held: true, planted: 'web_shell_runs_paused_level' }, pausedInLevelOne);
    failsNaming(pauseFailures(page.rows, await neverPaused(page)).slice(0, 1), ['level 1', `step ${PAUSED_AT + 1} `], 'the player that runs the paused level');
  }, TIMEOUT);

  it(`${AC[6]} with eight modal layers open, the activation that would open a ninth writes its entry, changes nothing and is recorded as ui.modal_depth, as in the replica`, async () => {
    const page = await playing({}, async (p) => { await pastTheDeepestLayer(p); await p.send({ key: 'Escape' }); return p.played(); });
    none(ninthLayerFailures(page), 'the ninth activation');
    const replica = await replayOf(page);
    none(rowFailures(page.rows, replica.rows), 'the web player against the replica');
    expect([page.track, page.refusals], 'the entries and refusals').toEqual([replica.track, replica.refusals]);
  }, TIMEOUT);

  it(`${AC[6]} a planted player that opens the ninth modal layer fails, naming the layer`, async () => {
    failsNaming(ninthLayerFailures(await playing({ planted: 'web_shell_opens_ninth_layer' }, pastTheDeepestLayer)), ['opens deep as modal layer 9'], 'the player that opens a ninth layer');
  }, TIMEOUT);

  it(`${AC[7]} logic.determinism with compare: web reads the fixture game's shell, passes on the web player's own run and fails on one that parts from it, naming the step`, async () => {
    const verdict = (check: Obj): unknown[] => [check['verdict'], ...(check['failures'] as Obj[]).map((f) => [f['item'], f['step']])];
    const [unplayed] = determinism([], [1280, 720], [{ steps: 60, golden: [] }]);
    expect(verdict(unplayed!), 'a web run with no step fails at the first').toEqual(['FAIL', [GAME.item, 0]]);
    const page = await byKeys();
    const golden = page.rows.map((r) => r.hash);
    const parted = golden.map((hash, k) => (k === 40 ? '0'.repeat(hash.length) : hash));
    const [own, other] = determinism(page.inputs, page.size, [golden, parted].map((g) => ({ steps: g.length, golden: g })));
    expect(verdict(own!), `the web player's own run: ${show(own)}`).toEqual(['PASS']);
    expect(verdict(other!), `a web run that parts at step 40: ${show(other)}`).toEqual(['FAIL', [GAME.item, 40]]);
  }, TIMEOUT);
});
