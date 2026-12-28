import { createRequire, syncBuiltinESMExports } from 'node:module';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { FRAME_CPU_MS, HASH_EVERY, HIDDEN_S, HIDE_AT, LOGIC, OWED, STEPS, WEB_PLAYER, aimPlays, eightSeatPiece, type JsonObject, type JsonValue, type Piece } from './fixtures.ts';
import {
  Chrome, LIVE_MS, REPO, TIMEOUT, appCopy, arr, exportWeb, isObject, joinButton, linkIn, makeCerts, num, obj, replayAgainstWeb, serve, show, startRelay, useBins, useStops,
  type Bins, type Certs,
} from './helpers.ts';

const TAG = '#277.cda3f5b9';
const RUNS = 5;
const PLANTED = 'web_catch_up_jumps';

interface Load { start: number; end: number }
interface Judged { status: 'PASS' | 'FAIL' | 'INCONCLUSIVE' | 'BLOCKED'; margin?: number; reason?: string }
type Machine = Record<string, unknown>;
interface Benchmark {
  fingerprint(): Machine;
  judgeLimit(input: { limit: number; runs: number[]; fingerprint: Machine; loads: Load[]; idle: (number | null)[] }): Judged;
  idleMark(): unknown;
  idleSince(mark: unknown): number | null;
  references: { model: string; chip: string; memoryBytes: number }[];
}

const os = createRequire(import.meta.url)('node:os') as { loadavg: () => number[]; cpus: () => unknown[] };
const realLoadavg = os.loadavg;
beforeAll(() => {
  const planted = os.cpus().length * 2 + 1;
  os.loadavg = () => [planted, planted, planted];
  syncBuiltinESMExports();
});
afterAll(() => {
  os.loadavg = realLoadavg;
  syncBuiltinESMExports();
});

const bins = useBins();
const stops = useStops();
const temp = (): string => { const d = mkdtempSync(join(tmpdir(), 'deep-277-')); stops(() => rmSync(d, { recursive: true, force: true })); return d; };

interface Seat { step: number; player: number; state: string }
function seatsOf(report: JsonObject, what: string): Seat[] {
  return arr(report['seats'], `${what}: seats`).map((x, i) => {
    const s = obj(x, `${what}: seats[${i}]`);
    return { step: num(s['step'], `${what}: seats[${i}].step`), player: num(s['player'], `${what}: seats[${i}].player`), state: String(s['state']) };
  });
}
function hashAt(report: JsonObject, step: number): string | null {
  const h = (Array.isArray(report['hashes']) ? report['hashes'] : []).filter(isObject).find((x) => x['step'] === step);
  return typeof h?.['hash'] === 'string' ? h['hash'] : null;
}
const ownerOf = (rows: JsonObject[], step: number): JsonValue | undefined => {
  const a = isObject(rows[step]?.['arrays']) ? (rows[step]!['arrays'] as JsonObject)[`${LOGIC}.owner`] : undefined;
  return Array.isArray(a) ? a[WEB_PLAYER - 1] : undefined;
};

interface Ask { b: Bins; certs: Certs; chrome: Chrome; piece: Piece; button: [number, number]; origin: string; bench: Benchmark; timed: boolean }
interface Played { app: JsonObject; web: JsonObject; ranAtHide: number; replay: { steps: JsonObject[]; check: JsonObject }; load: Load; idle: number | null }

async function hiddenMatch(a: Ask, what: string): Promise<Played> {
  const linkFile = join(temp(), 'link');
  const app = appCopy({ bin: a.b.show, evidence: temp(), piece: a.piece, relayCa: a.certs.ca, button: a.button, steps: STEPS, plays: aimPlays(277, STEPS), linkTo: linkFile });
  app.catch(() => undefined);
  const ended = app.then((r): never => { throw Error(`${what}: the app's copy finished without writing its link: ${show(r)}`); });
  const link = await Promise.race([linkIn(linkFile, LIVE_MS), ended]); // deadline: the app's copy writes its link once the relay seats it
  const tab = await a.chrome.tab(`${a.origin}/index.html${link.slice(link.indexOf('#'))}`);
  stops(() => tab.close());
  await tab.ready();
  await tab.joinByClick();
  const before = await tab.matchWhen(`m.ran >= ${HIDE_AT}`, LIVE_MS); // deadline: bounds the wait for the web copy to reach step 1,200
  expect(before, `${what}: the web player's copy reaches match step ${HIDE_AT}`).not.toBeNull();
  await tab.hide();
  const away = await tab.matchWhen('m.away === true', 30_000); // deadline: a hidden page says absent at once
  expect(away, `${what}: hidden, the web player's copy is away (probe().match.away)`).not.toBeNull();
  const ranAtHide = num(away!['ran'], `${what}: the web copy's ran when hidden`);
  await tab.pageWait(HIDDEN_S * 1000); // deadline: the criterion's 20 s hidden, on the page's own clock
  const start = os.loadavg()[0]!;
  const mark = a.bench.idleMark();
  await tab.show();
  let idle: number | null = null;
  let end = start;
  if (a.timed) {
    const caught = await tab.matchWhen('m.away === false && Array.isArray(m.catch_ups) && m.catch_ups.length > 0', 300_000); // deadline: bounds the catch-up
    idle = a.bench.idleSince(mark);
    end = os.loadavg()[0]!;
    expect(caught, `${what}: back in view, the web copy catches up and is no longer away`).not.toBeNull();
  }
  const appReply = await app;
  const web = (await tab.matchWhen('m.end !== null && m.end !== undefined', 120_000)) ?? (await tab.match()); // deadline: the web copy's match ends once the app's copy leaves
  expect(web, `${what}: probe().match of the web copy`).not.toBeNull();
  const record = obj(appReply['record'], `${what}: the app copy's record`);
  const steps = Math.min(num(record['confirmed'], `${what}: record.confirmed`) + 1, num(web!['ran'], `${what}: the web copy's ran`), num(appReply['ran'], `${what}: the app copy's ran`));
  const replay = await replayAgainstWeb(a.b.show, temp(), a.piece, record['track'] ?? null, steps, web!['golden'] ?? null);
  return { app: appReply, web: web!, ranAtHide, replay, load: { start, end }, idle };
}

function honestFailures(p: Played, what: string): { failures: string[]; worstMs: number } {
  const f: string[] = [];
  if (p.app['ran'] !== STEPS) f.push(`${what}: the app's copy ran ${show(p.app['ran'])} of ${STEPS} steps (end ${show(p.app['end'])})`);
  const seats = { app: seatsOf(p.app, `${what}: the app's copy`), web: seatsOf(p.web, `${what}: the web copy`) };
  const of = (list: Seat[], state: string): Seat[] => list.filter((s) => s.player === WEB_PLAYER && s.state === state);
  for (const [side, list] of Object.entries(seats)) {
    if (of(list, 'absent').length !== 1) f.push(`${what}: the ${side} copy holds ${of(list, 'absent').length} seat {${WEB_PLAYER}, absent} entries, not one: ${show(list)}`);
    if (of(list, 'back').length !== 1) f.push(`${what}: the ${side} copy holds ${of(list, 'back').length} seat {${WEB_PLAYER}, back} entries, not one: ${show(list)}`);
    if (of(list, 'left').length) f.push(`${what}: the ${side} copy stamps player ${WEB_PLAYER} left: ${show(list)}`);
  }
  const absent = of(seats.app, 'absent')[0];
  const back = of(seats.app, 'back')[0];
  const worst = (): number => {
    const ups = Array.isArray(p.web['catch_ups']) ? p.web['catch_ups'].filter(isObject) : [];
    const frames = ups.flatMap((u) => (Array.isArray(u['frames']) ? u['frames'].filter(isObject) : []));
    const ms = frames.map((x) => x['ms']).filter((x): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0);
    return frames.length && ms.length === frames.length ? Math.max(...ms) : Number.NaN;
  };
  if (!absent || !back) return { failures: f, worstMs: worst() };
  if (of(seats.web, 'absent')[0]?.step !== absent.step) f.push(`${what}: the seat {${WEB_PLAYER}, absent} entry stands at step ${absent.step} on the app's copy and ${show(of(seats.web, 'absent')[0]?.step)} on the web copy`);
  if (of(seats.web, 'back')[0]?.step !== back.step) f.push(`${what}: the seat {${WEB_PLAYER}, back} entry stands at step ${back.step} on the app's copy and ${show(of(seats.web, 'back')[0]?.step)} on the web copy`);
  if (absent.step < HIDE_AT || absent.step >= HIDE_AT + HASH_EVERY) f.push(`${what}: the absent entry stands at step ${absent.step}, not at the hide from step ${HIDE_AT}`);
  const rows = p.replay.steps;
  if (ownerOf(rows, absent.step - 1) !== WEB_PLAYER) f.push(`${what}: before step ${absent.step} seat ${WEB_PLAYER} is played by ${show(ownerOf(rows, absent.step - 1))}, not player ${WEB_PLAYER}`);
  for (let k = absent.step; k < back.step; k++) if (ownerOf(rows, k) !== 0) { f.push(`${what}: at step ${k}, between the absent entry and the back entry, seat ${WEB_PLAYER} is played by ${show(ownerOf(rows, k))}, not the piece's bot (0)`); break; }
  if (ownerOf(rows, back.step) !== WEB_PLAYER) f.push(`${what}: at step ${back.step}, the back entry's, seat ${WEB_PLAYER} is played by ${show(ownerOf(rows, back.step))}, not player ${WEB_PLAYER}`);
  const ups = arr(p.web['catch_ups'] ?? null, `${what}: the web copy's catch_ups`).filter(isObject);
  if (ups.length !== 1) f.push(`${what}: the web copy ran ${ups.length} catch-ups, not one: ${show(ups)}`);
  const up = ups[0];
  if (up) {
    if (up['from'] !== p.ranAtHide) f.push(`${what}: the catch-up runs from step ${show(up['from'])}, not ${p.ranAtHide}, the first step the web copy hadn't run when hidden`);
    if (typeof up['steps'] !== 'number' || up['steps'] < OWED) f.push(`${what}: the catch-up ran ${show(up['steps'])} steps, fewer than the ${OWED} it owes for ${HIDDEN_S} s and those since`);
    const to = typeof up['to'] === 'number' ? up['to'] : Number.NaN;
    const next = (Math.floor(to / HASH_EVERY) + 1) * HASH_EVERY;
    const [mine, theirs] = [hashAt(p.web, next), hashAt(p.app, next)];
    if (mine === null || mine !== theirs) f.push(`${what}: at step ${next}, the next hash interval after the catch-up's last step ${show(up['to'])}, the web copy's full-state hash is ${show(mine)} and the app copy's ${show(theirs)}`);
  }
  if (!Number.isFinite(worst())) f.push(`${what}: the catch-up lists no frames with their CPU ms (catch_ups[].frames[].ms): ${show(up)}`);
  if (p.replay.check['verdict'] !== 'PASS' || !Array.isArray(p.replay.check['failures']) || p.replay.check['failures'].length) f.push(`${what}: logic.determinism (compare web) over the app copy's record and the web copy's golden reads ${show(p.replay.check)}, not PASS`);
  return { failures: f, worstMs: worst() };
}

describe(`${TAG} a hidden web player's tab in a two-copy match of the eight-seat piece`, () => {
  it(`${TAG} hiding the web player's tab at step 1,200 for 20 s stamps one absent seat on both copies, the bot plays it, the web copy runs every step it owes within the frame CPU and agrees at the next hash interval; a planted copy that jumps fails logic.determinism naming the step`, async (ctx: TestContext) => {
    const bench = (await import(join(REPO, 'scripts/benchmark.mjs'))) as Benchmark;
    const b = bins();
    const certs = makeCerts(temp());
    const relay = await startRelay(b.relay, certs);
    const piece = eightSeatPiece(relay);
    const button = await joinButton(b.show, temp(), piece, certs.ca);
    const [honestOut, plantedOut] = [join(temp(), 'web'), join(temp(), 'web')];
    await exportWeb(b.show, temp(), piece, honestOut);
    await exportWeb(b.show, temp(), piece, plantedOut, PLANTED);
    const [honest, planted] = [await serve(honestOut), await serve(plantedOut)];
    stops(() => honest.stop());
    stops(() => planted.stop());
    const chrome = await Chrome.open(certs.pin);
    stops(() => chrome.close());
    const base = { b, certs, chrome, piece, button, bench };
    const before = bench.fingerprint();
    const runs: number[] = [];
    const loads: Load[] = [];
    const idle: (number | null)[] = [];
    const real: number[] = [];
    for (let r = 1; r <= RUNS; r++) {
      const p = await hiddenMatch({ ...base, origin: honest.origin, timed: true }, `run ${r}`);
      const { failures, worstMs } = honestFailures(p, `run ${r}`);
      expect(failures, failures.join('\n')).toEqual([]);
      runs.push(worstMs);
      loads.push(p.load);
      idle.push(p.idle);
      real.push(realLoadavg()[0]!);
      console.log(`${TAG} run ${r}: worst catch-up frame ${worstMs.toFixed(3)} ms of ${FRAME_CPU_MS} ms; cores idle ${p.idle === null ? 'unread' : (p.idle / 1000).toFixed(2)}; planted load ${p.load.start}; real load ${real[r - 1]!.toFixed(2)}`);
    }

    const twin = await hiddenMatch({ ...base, origin: planted.origin, timed: false }, `planted ${PLANTED}`);
    const check = twin.replay.check;
    const named = (Array.isArray(check['failures']) ? check['failures'] : []).filter(isObject).map((x) => x['step']).filter((s): s is number => typeof s === 'number');
    expect(check['verdict'], `the planted copy that jumps to the confirmed step fails logic.determinism: ${show(check)}`).toBe('FAIL');
    expect(named.length ? Math.min(...named) : null, `logic.determinism names step ${twin.ranAtHide}, the first step the planted copy jumped over: ${show(check)}`).toBe(twin.ranAtHide);

    const after = bench.fingerprint();
    const fit = (m: Machine): boolean => bench.references.some((ref) => m['model'] === ref.model && m['chip'] === ref.chip && m['memoryBytes'] === ref.memoryBytes)
      && m['power'] === 'ac' && m['lowPowerMode'] === false && m['thermalState'] === 'nominal' && Boolean(m['macosBuild']);
    const judged = [before, after].map((m) => bench.judgeLimit({ limit: FRAME_CPU_MS, runs, fingerprint: m, loads, idle }));
    console.log(`${TAG} runs ${JSON.stringify(runs)} ms; idle ${JSON.stringify(idle)}; loads ${JSON.stringify(loads)}; real loads ${JSON.stringify(real)}; ${judged.map((j) => `${j.status}${j.reason ? ` (${j.reason})` : ''}`).join('; ')}`);
    for (const j of judged) if (j.status === 'BLOCKED') throw Error(`BLOCKED ${j.reason ?? ''}`);
    const inconclusive = judged.find((j) => j.status === 'INCONCLUSIVE');
    if (inconclusive && fit(before) && fit(after) && idle.every((i) => typeof i === 'number' && i >= 1000)) {
      const unloaded = loads.map(() => ({ start: 0, end: 0 }));
      const calm = [before, after].map((m) => bench.judgeLimit({ limit: FRAME_CPU_MS, runs, fingerprint: m, loads: unloaded, idle }));
      expect(judged.map((j) => `${j.status} ${j.reason ?? ''}`), `the judge read the load: INCONCLUSIVE (${inconclusive.reason ?? ''}) at the planted load above the cores, where the same runs at load 0 read ${calm.map((j) => `${j.status} ${j.reason ?? ''}`).join('; ')}, on a fit reference Mac where every run left at least one core idle (${JSON.stringify(idle)})`).toEqual(calm.map((j) => `${j.status} ${j.reason ?? ''}`));
    }
    if (inconclusive) { ctx.skip(`INCONCLUSIVE ${inconclusive.reason ?? ''}; worst catch-up frame per run ${JSON.stringify(runs)} ms`); return; }
    for (const j of judged) expect(j.status, `FAIL every run's worst catch-up frame ${JSON.stringify(runs)} ms is over the showpiece class's ${FRAME_CPU_MS} ms frame CPU by more than the ${((j.margin ?? 0) * 100).toFixed(1)}% margin: logic.budget on [web] fails its catch-up frames`).not.toBe('FAIL');
    expect(judged.map((j) => j.status)).toEqual(['PASS', 'PASS']);
  }, TIMEOUT); // deadline: builds, six live matches of a minute each and the replays
});
