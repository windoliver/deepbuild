import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { openAsks } from '@deepbuild/asks';
import { openLeases, type LeaseTable } from '@deepbuild/leases';
import type { CheckSpec } from '@deepbuild/conformance';
import { openRecord } from '@deepbuild/record';
import { openSupervisor } from '@deepbuild/supervisor';
import { openExtensionHost, openTrust } from '../src/index.js';
import { canonical, heldOutSeeds, holdToInput, mislisted, runSeed, unplayed, type Played, type Running } from '../src/plays.js';
import { cleanup, closing, pkgOf, temp } from './package.js';

afterAll(cleanup);

const bundle = { export: { target: 'web', fallback: 'tour_only' } };
const refusal = (what: string): string => `deep.canvas.play: the ${what} isn't the one test/player's check input gives`;

it('a play\'s subject and play interface are the ones its check\'s input gives, or the play is refused, naming which', () => {
  expect(() => holdToInput('test/player', { subject: { export: { fallback: 'tour_only', target: 'web' } }, play: { turn: 'maze.turn' } }, { subject: bundle, play: { turn: 'maze.turn' } })).not.toThrow();
  expect(() => holdToInput('test/player', { subject: bundle }, {})).toThrow(refusal('subject'));
  expect(() => holdToInput('test/player', { subject: { export: { target: 'web', fallback: 'page' } } }, { subject: bundle })).toThrow(refusal('subject'));
  expect(() => holdToInput('test/player', { play: { turn: 'maze.turns' } }, { play: { turn: 'maze.turn' } })).toThrow(refusal('play interface'));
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
  const dir = temp();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  closing.push(record, supervisor);
  mkdirSync(join(dir, 'home'));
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
  const trust = await openTrust({ record, now: Date.now });
  const h = await openExtensionHost({ record, supervisor, trust, home: join(dir, 'home'), now: Date.now, release: [], replica });
  closing.push(h);
  await h.ready();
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
  const dir = temp();
  const record = await openRecord({ path: join(dir, 'ledger.db'), now: Date.now });
  const asks = await openAsks({ record, now: Date.now, deliver: () => undefined });
  const supervisor = await openSupervisor({ record, asks, now: Date.now, settings: { asks: { unblock: { deadline_ms: 86_400_000 } } } });
  closing.push(record, supervisor);
  mkdirSync(join(dir, 'home'));
  const table = await openLeases({ record, now: Date.now });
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
  const trust = await openTrust({ record, now: Date.now });
  const h = await openExtensionHost({ record, supervisor, trust, home: join(dir, 'home'), now: Date.now, release: [], replica, leases });
  closing.push(h);
  await h.ready();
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
