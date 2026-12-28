import { availableParallelism, loadavg } from 'node:os';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanup, sleep } from '../29/h-d.ts';
import { HOLD_MS, INPUT, KINDS, RECORD_KINDS, checkPath, STOP_TIMEOUT_MS, claimStops, kindOf, recordLine, replay, replyText, runsIn, type Replay, type RunRow } from './replay.ts';

const SEED = Number(process.env.AC29_REPLAY_SEED ?? 2924);
const SCALE = 20;
afterAll(cleanup);

const bench = (await import(new URL('../../../scripts/benchmark.mjs', import.meta.url).href)) as {
  judgeMachine(): { status: 'PASS' | 'INCONCLUSIVE'; reason?: string };
  idleMark(): unknown; idleSince(mark: unknown): number | null;
};
async function offReference(): Promise<string | null> {
  const machine = bench.judgeMachine();
  if (machine.status !== 'PASS') return machine.reason ?? 'off the reference Macs';
  const cores = availableParallelism();
  for (let i = 0; i < 3; i++) {
    const mark = bench.idleMark();
    for (const end = Date.now() + 1000; Date.now() < end;) {
      await sleep(50); // deadline: the 1 s window idleSince reads the idle cores over
    }
    const idle = bench.idleSince(mark);
    if (idle === null) return 'the idle cores could not be read';
    if (idle < (cores - 1) * 1000) return `the machine is not quiet: ${(idle / 1000).toFixed(1)} of ${cores} cores idle (1-minute load ${loadavg()[0]!.toFixed(1)})`;
  }
  return null;
}

function lineProblem(text: string): string | null {
  const verdict = /\b(PASS|FAIL|BLOCKED|INVALID|INCONCLUSIVE) \d+\/\d+|sent back \d\/3/.test(text);
  const unfinished = [...text.matchAll(/(\d+) checks? (running|queued)( · about \d+ (s|min))?/g)];
  if (unfinished.some((m) => !m[3])) return `it counts ${unfinished.map((m) => m[0]).join(', ')} with no expected time`;
  return verdict || unfinished.length ? null : 'it carries neither a verdict nor a line naming the queued or running checks';
}

describe('#29.cfd7f948 on the reference Mac, with check slots at half its cores, 30 recorded sessions replayed with a stop every 20 s, checks of 5 to 90 s by their recorded runs: every hold replies within its 60 s with a verdict line or a line naming each queued or running check and its expected time, none cut off by the Stop timeout', () => {
  it('#29.cfd7f948 every hold of the replay replies within 60 s, with a verdict or each unfinished check counted with its time, and none is cut off; else it names the first stop', async (ctx) => {
    const off = await offReference();
    if (off) {
      console.log(`#29.cfd7f948 skipped, a timed reading: ${off}`);
      ctx.skip(`a timed reading off the reference Mac: ${off}`);
      return;
    }
    const r = await replay(SEED, 1, false);
    if (r.fired.length !== 30 * 6) throw Error(`BLOCKED: ${r.fired.length} of the 180 stops were fired`);
    const ordered = [...r.fired].sort((a, b) => a.at - b.at);
    const bad: string[] = [];
    for (const f of ordered) {
      const name = `${f.session} stop ${f.n}`;
      if (f.ran.timedOut) bad.push(`${name} was cut off by the agent's Stop timeout (${STOP_TIMEOUT_MS / 1000} s)`);
      else if (f.ran.ms > HOLD_MS) bad.push(`${name} was held ${(f.ran.ms / 1000).toFixed(1)} s, past its 60 s`);
      const why = lineProblem(replyText(f.ran));
      if (why) bad.push(`${name}'s reply line: ${why}: ${JSON.stringify(replyText(f.ran).slice(0, 300))}`);
    }
    console.log(`#29.cfd7f948 longest hold ${Math.max(...r.fired.map((f) => f.ran.ms)).toFixed(0)} ms over ${r.fired.length} stops; 1-minute load ${loadavg()[0]!.toFixed(1)} on ${availableParallelism()} cores`);
    expect(bad, `first: ${bad[0] ?? ''}`).toEqual([]);
  }, 30 * 60_000);
});

let played: Promise<Replay> | undefined;
const stepped = (): Promise<Replay> => (played ??= replay(SEED, SCALE, true));
const onSnapshot = (r: Replay, run: RunRow): boolean => run.commit !== r.w.base;

describe('#29.0ce6a434 in the replay of 30 recorded sessions, no run in flight is stopped for a newer snapshot, no check has more than one snapshot running and one queued for one ask, and no slow run starts on a snapshot whose fast-lane checks failed, whose stop kept the agent working, or whose check inputs a newer claim had changed', () => {
  it('#29.0ce6a434 the record shows none of the three, else it names the first run or place', async () => {
    const r = await stepped();
    const runs = runsIn(r.events);
    const stops = claimStops(r);
    if (r.fired.length !== 30 * 6) throw Error(`BLOCKED: ${r.fired.length} of the 180 stops were fired`);
    if (!runs.some((x) => x.lane === 'slow')) throw Error('BLOCKED: the replay started no slow run, so it proves nothing of the queue');
    const bad: string[] = [];
    for (const uuid of new Set(r.fired.map((f) => f.uuid))) {
      const turns = r.events.filter((e) => e.kind === 'agent.stop' && e.session === uuid).length;
      const own = r.fired.filter((f) => f.uuid === uuid);
      if (turns !== own.length) bad.push(`${own[0]!.session}: the record holds ${turns} agent.stop events for its ${own.length} stops, so its claims cannot be placed on their stops`);
    }
    for (const x of runs) {
      if (x.outcome === null) bad.push(`${x.run} (${x.check} on ${x.commit.slice(0, 7)}) never ended`);
      else if (x.outcome === 'stopped') bad.push(`${x.run} (${x.check} on ${x.commit.slice(0, 7)}) was stopped`);
    }
    const sessionOf = (claim: string) => stops.get(claim)?.fired.session;
    const byKey = new Map<string, RunRow[]>();
    for (const x of runs) { const s = sessionOf(x.claim); if (s) byKey.set(`${s} ${x.check}`, [...byKey.get(`${s} ${x.check}`) ?? [], x]); }
    for (const [key, list] of byKey) for (const a of list) for (const b of list) {
      if (a.run >= b.run || a.claim === b.claim) continue;
      if (a.started < (b.ended ?? Infinity) && b.started < (a.ended ?? Infinity)) bad.push(`${key}: ${a.run} on ${a.commit.slice(0, 7)} and ${b.run} on ${b.commit.slice(0, 7)} ran at once`);
    }
    const places = new Map<string, { key: string; claim: string; from: number; to: number }>();
    for (const e of r.events.filter((x) => x.kind === 'check.held' && x.data.reason === 'a check slot')) {
      const id = `${e.data.claim} ${e.data.check}`;
      const p = places.get(id) ?? { key: `${sessionOf(String(e.data.claim)) ?? e.data.session} ${e.data.check}`, claim: String(e.data.claim), from: Number(e.data.held_at), to: Infinity };
      if (e.data.started_at !== null && e.data.started_at !== undefined) p.to = Math.min(p.to, Number(e.data.started_at));
      else if (e.data.replaced_by !== null && e.data.replaced_by !== undefined) p.to = Math.min(p.to, e.ts);
      places.set(id, p);
    }
    const queued = [...places.values()];
    for (const a of queued) for (const b of queued) if (a.key === b.key && a.claim < b.claim && a.from < b.to && b.from < a.to) bad.push(`${a.key}: ${a.claim} and ${b.claim} waited queued at once`);
    const fastFailed = new Set(runs.filter((x) => x.lane === 'fast' && (x.outcome === 'failed' || x.outcome === 'overran')).map((x) => x.claim));
    for (const x of runs.filter((y) => y.lane === 'slow' && onSnapshot(r, y)).sort((a, b) => a.started - b.started)) {
      const own = stops.get(x.claim);
      const k = kindOf(x.check);
      if (!own || !k) { bad.push(`${x.run}: its claim ${x.claim} or check ${x.check} is no stop's of the replay; record: ${r.events.filter((e) => (e.kind === 'claim.made' && `claim:${e.id}` === x.claim) || (e.kind === 'run.started' && e.data.run === x.run)).map(recordLine).join(' | ')}`); continue; }
      const name = `${x.run} (${k.kind} of ${own.fired.session} on stop ${own.fired.n}'s snapshot ${x.commit.slice(0, 7)}, placed by ${own.by})`;
      if (fastFailed.has(x.claim)) bad.push(`${name}: a slow run started on a snapshot whose fast-lane checks failed`);
      if (own.fired.kept) bad.push(`${name}: a slow run started on a snapshot whose stop's reply kept the agent working${own.fired.shape.proceed ? ' (answered "proceed")' : ''}`);
      const newer = [...stops.values()].find((s) => s.fired.session === own.fired.session && s.fired.n > own.fired.n && s.replyAt <= x.started && s.fired.shape.changed.includes(INPUT[k.kind]));
      if (newer) bad.push(`${name}: a slow run started after stop ${newer.fired.n}'s claim ${newer.claim} changed its input ${INPUT[k.kind]}; record: ${[...r.events.filter((e) => e.kind === 'run.started' && e.data.run === x.run), newer.made, ...newer.held ? [newer.held] : []].map(recordLine).join(' | ')}`);
    }
    if (bad.length) console.log(`#29.0ce6a434 the replay's record:\n${r.events.filter((e) => RECORD_KINDS.includes(e.kind)).map(recordLine).join('\n')}`);
    if (bad.length) {
      const named = new Set(bad.flatMap((line) => [...line.matchAll(/\bof (R\d+) on stop\b|checks\/(R\d+)-|^(R\d+) /g)].map((m) => m[1] ?? m[2] ?? m[3]!)));
      for (const f of r.fired.filter((x) => named.has(x.session)).sort((a, b) => a.session.localeCompare(b.session) || a.n - b.n)) {
        const text = replyText(f.ran);
        const decision = !f.kept ? 'turn end' : /DeepBuild: proceed/.test(text) ? 'proceeded' : 'block';
        const readings = r.events.filter((e) => e.session === f.uuid && !RECORD_KINDS.includes(e.kind) && !e.kind.startsWith('run.') && !e.kind.startsWith('tool.'));
        console.log(`#29.0ce6a434 diagnostic ${f.session} stop ${f.n} (shape ${JSON.stringify(f.shape)}) at ${f.at}: exit ${String(f.ran.code)}, ${f.ran.ms.toFixed(0)} ms, timed out ${String(f.ran.timedOut)}, decision as its reply shows: ${decision}\n  reply: ${JSON.stringify(text.slice(0, 1500))}\n  stderr: ${JSON.stringify(f.ran.stderr.slice(0, 600))}`);
        if (f.n === 1) console.log(`#29.0ce6a434 diagnostic ${f.session} session readings and other events:\n${readings.map((e) => `  #${e.log_pos} ${e.ts} ${e.kind} ${JSON.stringify(e.data).slice(0, 800)}`).join('\n')}`);
      }
    }
    expect(bad, `first: ${bad[0] ?? ''}`).toEqual([]);
  }, 40 * 60_000);
});

describe('#29.3073a840 in the replay of 30 recorded sessions, every run records host local and needs equal to what its check declared, with its expected time', () => {
  it('#29.3073a840 every run.started records host local and its needs, with the expected time its check declares; else it names the run', async () => {
    const r = await stepped();
    const runs = runsIn(r.events);
    const declared = new Map<string, number>(r.sh.flatMap((s) => KINDS.map((k) => [checkPath(s.id, k), s.ms[k]] as const)));
    if (!runs.length) throw Error('BLOCKED: the replay started no run');
    if (!runs.some((x) => x.commit === r.w.base)) throw Error('BLOCKED: the replay made no run on the merge base, so its unit checks (on_base: fails) never proved their fix there');
    const bad: string[] = [];
    for (const x of runs) {
      const name = `${x.run} (${x.check}, ${x.lane} lane)`;
      if (x.host !== 'local') bad.push(`${name}: host ${JSON.stringify(x.host)}, not "local"`);
      const n = x.needs;
      if (!n) { bad.push(`${name}: no needs recorded`); continue; }
      if (n.cores !== 1) bad.push(`${name}: needs.cores ${JSON.stringify(n.cores)}, not the 1 a check that declares none needs`);
      if (n.stack_slot !== 0) bad.push(`${name}: needs.stack_slot ${JSON.stringify(n.stack_slot)}, not 0`);
      if (n.gpus !== 0) bad.push(`${name}: needs.gpus ${JSON.stringify(n.gpus)}, not 0`);
      if (typeof n.memory_mb !== 'number' || !Number.isInteger(n.memory_mb) || n.memory_mb < 0) bad.push(`${name}: needs.memory_mb ${JSON.stringify(n.memory_mb)} is no whole number of MB`);
      const want = declared.get(x.check);
      if (n.expected_ms !== want) bad.push(`${name}: needs.expected_ms ${JSON.stringify(n.expected_ms)}, not the ${want} ms its check declares`);
    }
    expect(bad, `first: ${bad[0] ?? ''}`).toEqual([]);
  }, 40 * 60_000);
});
