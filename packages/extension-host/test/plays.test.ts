import { afterAll, expect, it } from 'vitest';
import { openLeases, type LeaseTable } from '@deepbuild/leases';
import type { CheckSpec } from '@deepbuild/conformance';
import { canonical, heldOutSeeds, holdToInput, mislisted, runSeed, unplayed, type Played, type Running } from '../src/plays.js';
import { shellClocks, shellRefusal } from '../src/shell-plays.js';
import { cleanup, openCore, openHost, pkgOf, temp } from './package.js';

afterAll(cleanup);

const bundle = { export: { target: 'web', fallback: 'tour_only' } };
const refusal = (what: string): string => `deep.canvas.play: the ${what} isn't the one test/player's check input gives`;

it('a play\'s subject, play interface and clock script are the ones its check\'s input gives, or the play is refused, naming which', () => {
  expect(() => holdToInput('test/player', { subject: { export: { fallback: 'tour_only', target: 'web' } }, play: { turn: 'maze.turn' } }, { subject: bundle, play: { turn: 'maze.turn' } })).not.toThrow();
  expect(() => holdToInput('test/player', { subject: bundle }, {})).toThrow(refusal('subject'));
  expect(() => holdToInput('test/player', { subject: { export: { target: 'web', fallback: 'page' } } }, { subject: bundle })).toThrow(refusal('subject'));
  expect(() => holdToInput('test/player', { play: { turn: 'maze.turns' } }, { play: { turn: 'maze.turn' } })).toThrow(refusal('play interface'));
  expect(() => holdToInput('test/player', { clock: { start: 100, rate: 2 } }, { clock: { start: 100 } })).toThrow(refusal('clock script'));
});

it('a daily journey plays only the clocks and presses its input\'s runs give, and replays a level\'s track only under one of those clocks 3 days on', () => {
  const daily = { runs: [{ clock: { start: 100, offset: 540 }, actions: { hit: [5] } }, { clock: { start: 86_500 } }] };
  const given = { journeys: ['daily'], devices: ['keys'], sizes: [[1512, 982]], level: { span: 200 }, daily };
  const shell = { journey: 'daily', device: 'keys', size: [1512, 982] };
  const alone = { ...shell, journey: 'replay', of: 0 };
  const plays = (clock: unknown, of: unknown) => (): void => holdToInput('test/player', { clock }, {}, shellClocks(given, of));
  expect(plays({ offset: 540, start: 100 }, shell)).not.toThrow();
  expect(plays({ start: 86_500 }, shell)).not.toThrow();
  expect(plays({ start: 101, offset: 540 }, shell)).toThrow(refusal('clock script'));
  expect(plays({ start: 259_300, offset: 540 }, alone)).not.toThrow();
  expect(plays({ start: 100, offset: 540 }, alone)).toThrow(refusal('clock script'));
  expect(shellRefusal(given, { ...shell, level: { span: 200, actions: { hit: [5] } } })).toBeUndefined();
  expect(shellRefusal(given, { ...shell, level: { span: 200 } })).toBeUndefined();
  expect(shellRefusal(given, alone)).toBeUndefined();
  expect(shellRefusal(given, { ...shell, level: { span: 200, actions: { hit: [6] } } })).toBe('its level isn\'t the one it gives');
});

const bot = { policy: { keys: {} } };
const input = { seed: 7, runs: 1, held_out: 2, bots: [bot] };
const heldOut = heldOutSeeds(59, input);
const playOf = (seed: number): Played => ({ seed, bot: canonical(bot), track: `track ${seed}`, values: true, from: undefined, first: 0 });
const running: Running = { input, heldOut, tracks: new Set(), played: [runSeed(7, 0), ...heldOut].map(playOf) };
const listing = (seeds: number[]) => ({
  outcome: 'passed' as const, testsRun: 3, failures: [], evidence: running.played.map((p) => p.track), read: [], mask: null,
  held_out: seeds.map((seed, i) => ({ bot: 0, seed, track: `track ${heldOut[i]}` })),
});

it('a gate run\'s list names each held-out seed with the track that seed played, or it fails playtest.replay, naming the run', () => {
  expect(mislisted(running, listing(heldOut))).toEqual([]);
  expect(mislisted(running, listing([heldOut[0]!, heldOut[0]!]))).toEqual([{ test: 'bot 0 held-out run 1', message: expect.stringMatching(new RegExp(`^playtest\\.replay: bot 0 held-out run 1: its result lists seed ${heldOut[0]}, .*seed ${heldOut[1]}$`)) }]);
});

it('a pass that leaves a held-out run out of its list is refused, naming the run', () => {
  expect(unplayed(running, listing(heldOut))).toEqual([]);
  expect(unplayed(running, listing(heldOut.slice(0, 1)))).toEqual([`bot 0 held-out run 1 (seed ${heldOut[1]}) in its held_out list`]);
});

it('a model bot\'s run is the last play its replies grew, so a pass lists that play\'s track, not the first one\'s', () => {
  const model = { model: { provider: 'stand-in@1' } };
  const grown = ['nothing asked yet', 'every reply kept'].map((track): Played => ({ ...playOf(runSeed(7, 0)), bot: canonical(model), track }));
  const passed = { ...listing([]), held_out: [], testsRun: 1, evidence: ['every reply kept'] };
  expect(unplayed({ input: { seed: 7, runs: 1, bots: [model] }, tracks: new Set(), played: grown }, passed)).toEqual([]);
});

it('two runs of one package\'s check at once each play their own input\'s piece, one after the other', async () => {
  let playing = 0;
  let most = 0;
  let overlap = (): void => undefined;
  const overlapped = new Promise<void>((r) => { overlap = r; });
  const replica = async (call: Record<string, unknown>): Promise<Record<string, unknown>> => {
    most = Math.max(most, ++playing);
    if (playing > 1) overlap();
    await Promise.race([overlapped, new Promise((r) => setTimeout(r, 100))]); // deadline: how long a play waits for the other run's play to overlap it
    playing--;
    return { ok: true, piece: call.piece, track: 'a'.repeat(64), entries: [], values: {} };
  };
  const h = await openHost(await openCore(), { replica });
  const kind = 'ext.player.run';
  const code = `export default function (deep: any): void {
  deep.registerCheck('${kind}', async (spec: any) => {
    const failures: unknown[] = [];
    for (let i = 0; i < 2; i++) {
      try { await deep.canvas.play(spec.play.piece, { seed: spec.play.seed }); }
      catch (e) { failures.push({ test: spec.play.piece, file: '', line: 0, stack: null, assertion: false, message: String((e as Error).message) }); }
    }
    return { outcome: 'failed', testsRun: 2, failures, evidence: [], read: [], mask: null };
  });
}
`;
  const p = await h.install({ from: pkgOf('test/player', code, { checks: [kind], requires: { preview: ['deep.canvas.play'] }, access: { words: ['canvas'] } }), builtBy: null });
  expect((await h.check(p)).passed, 'the package passes its conformance').toBe(true);
  expect((await h.load(p)).status).toBe('loaded');
  const run = (piece: string) => h.runCheck(kind, { kind, runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: { piece, seed: 7 } } as unknown as CheckSpec, { checkout: temp(), deadline: 30_000 });
  const ran = await Promise.all([run('doc_a@1'), run('doc_b@1')]);
  expect(ran.map((r) => r.failures.map((f) => f.message))).toEqual([[], []]);
  expect(most, 'plays at once').toBe(1);
}, 60_000);

it('a check\'s play waiting its turn for the replica stops once the check has ended, and the freed replica goes to the next check\'s play', async () => {
  const core = await openCore();
  const table = await openLeases({ record: core.record, now: Date.now });
  await table.declare('core', { name: 'replica', match: 'pool(1)', cap: 1, cooldown: 0, cost: 0 });
  const launch = await table.lease({ holder: 'mcp:launch' }, { host: 'local', kind: 'replica', key: 'replica:launch' }, 'exclusive');
  if (launch.status !== 'granted') throw Error(`the launch's lease was refused: ${launch.message}`);
  let waiting = (): void => undefined;
  const waited = new Promise<void>((r) => { waiting = r; });
  const leases = new Proxy(table, {
    get: (t, name) => name === 'lease'
      ? async (...a: Parameters<LeaseTable['lease']>) => {
        const r = await t.lease(...a);
        if (a[0].holder.startsWith('ext:') && r.status === 'refused') waiting();
        return r;
      }
      : (Reflect.get(t, name) as (...args: unknown[]) => unknown).bind(t),
  });
  const played: unknown[] = [];
  const replica = async (call: Record<string, unknown>): Promise<Record<string, unknown>> => {
    played.push(call.piece);
    return { ok: true, piece: call.piece, track: 'a'.repeat(64), entries: [], values: {} };
  };
  const h = await openHost(core, { replica, leases });
  const kind = 'ext.waiter.run';
  const code = `export default function (deep: any): void {
  deep.registerCheck('${kind}', async (spec: any) => {
    await deep.canvas.play(spec.play.piece, { seed: spec.play.seed });
    return { outcome: 'failed', testsRun: 1, failures: [], evidence: [], read: [], mask: null };
  });
}
`;
  const p = await h.install({ from: pkgOf('test/waiter', code, { checks: [kind], requires: { preview: ['deep.canvas.play'] }, access: { words: ['canvas'] } }), builtBy: null });
  expect((await h.check(p)).passed, 'the package passes its conformance').toBe(true);
  expect((await h.load(p)).status).toBe('loaded');
  const run = (piece: string, deadline: number) => h.runCheck(kind, { kind, runner: 'deep.canvas.play', inputs: [], depth: 'journey', oracle: 'code', contract: null, play: { piece, seed: 7 } } as unknown as CheckSpec, { checkout: temp(), deadline });
  const ended = run('doc_a@1', 5_000);
  await waited;
  expect((await ended).outcome, 'the first check ends at its deadline while its play waits for the launch\'s replica').toBe('overran');
  expect((await h.load(p)).status, 'the package loads again after its overrun').toBe('loaded');
  await table.release(launch.lease.id, []);
  const next = await run('doc_b@1', 30_000);
  expect(next.failures).toEqual([]);
  expect(played, 'only the running check\'s play took the freed replica').toEqual(['doc_b@1']);
}, 60_000);
