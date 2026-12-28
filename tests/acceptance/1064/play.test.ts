import { describe, expect, it } from 'vitest';
import {
  PACKAGE as FOLEY_PLUGIN, PACK_REF, RATE, SAMPLE, foleyPlanCall, foleyPlanOf, generator, installFoley, jobArgs, mixCall, mixOf, pcmOf, runShow, sOf, useShow,
  type JsonObject, type Mix, type SegmentAsk,
} from '../155/helpers.ts';
import { STEP_60, assemble, putEvidence } from '../293/helpers.ts';
import { interleaved } from '../499/mix/helpers.ts';
import {
  AC, PROMPT, TIMEOUT, done, evidenceOf, failsNaming, job, mustInstall, none, proof, read, sha256, shaOf, soundArgs, soundResult, soundWorld, type Line,
} from './helpers.ts';

const bin = useShow();
const TOOL = 'stub-sound@1.0.0';
const FOLEY_JOB = 'foley.metal.hit';
const SOUND_ID = 'coin';
const COINS = 72;
const EVERY = 6;
const coinT = (n: number): number => (n + 1) * EVERY * STEP_60;
const levelOf = (n: number): number => (Math.floor(n / 3) % 3) + 1;
const SPAN = (COINS + 8) * EVERY * STEP_60;
const MID = coinT(36) + 500 * SAMPLE;

const COINS_WAT = `
(module
  (memory (export "memory") 1 1)
  (global (export "reads_at") i32 (i32.const 0))
  (global (export "writes_at") i32 (i32.const 4096))
  (global (export "emits_at") i32 (i32.const 8192))
  (func $init (export "init") (param $seed i64))
  (func $step (export "step") (param $k i64) (local $n i64)
    (i32.store (i32.const 8192) (i32.const 0))
    (if (i32.and (i64.eqz (i64.rem_u (local.get $k) (i64.const ${EVERY}))) (i64.gt_u (local.get $k) (i64.const 0)))
      (then
        (local.set $n (i64.sub (i64.div_u (local.get $k) (i64.const ${EVERY})) (i64.const 1)))
        (if (i64.lt_u (local.get $n) (i64.const ${COINS}))
          (then
            (i32.store (i32.const 8196) (i32.add (i32.wrap_i64 (local.get $n)) (i32.const 1)))
            (i32.store (i32.const 8200) (i32.const 0))
            (i32.store (i32.const 8204) (i32.add (i32.wrap_i64 (i64.rem_u (i64.div_u (local.get $n) (i64.const 3)) (i64.const 3))) (i32.const 1)))
            (i32.store (i32.const 8192) (i32.const 1))))))))`;

function coinDoc(program: string, src: JsonObject, more: JsonObject): JsonObject {
  return {
    seed: 1064,
    transport: { span: SPAN, sample_rate: RATE },
    ...more,
    items: { game: { kind: 'logic@1', params: { program, step_rate: 60, emits: { coin: { fields: { level: 'i32' } } } } } },
    spawns: {
      coins: {
        on: { list: 'game.occurrences', kinds: ['coin'] }, play: { src },
        pick: 'by_variant', variant: 'clamp(level, 1, 3)', round_robin: 'hash', cooldown: 0, max_voices: 64, seed: 1064,
      },
    },
  };
}

interface Setup { evidence: string; program: string; entry: Line; foleyDoc: JsonObject; foleyReply: Line }
let made: Promise<Setup> | undefined;
async function build(): Promise<Setup> {
  const w = await soundWorld([{ tool: TOOL, kind: 'sound', answers: { [PROMPT]: [soundResult({ prompt: PROMPT })] } }]);
  await mustInstall(w, FOLEY_PLUGIN);
  const ran = await job(w, soundArgs(TOOL, PROMPT));
  expect(done(ran), `deep_job runs sound on ${TOOL}, done: ${ran.text.slice(0, 1500)}`).toBe(true);
  const entry = JSON.parse(read(w, shaOf(ran, 'sound'), 'the sound output').toString('utf8')) as Line;
  const evidence = evidenceOf(w);
  const program = putEvidence(evidence, assemble('coins', COINS_WAT).bytes);
  const foleyDoc = coinDoc(program, generator(FOLEY_JOB, 'variant'), { packs: [PACK_REF] });
  const [, planned] = runShow(bin(), { evidence, calls: [installFoley(), foleyPlanCall(foleyDoc)] }, 'the same spawn on foley variants, planned');
  const plan = foleyPlanOf(planned, 'foley_plan of the same spawn on foley variants');
  const foley = await job(w, jobArgs(plan[FOLEY_JOB]!));
  expect(done(foley), `deep_job runs ${FOLEY_JOB}, done: ${foley.text.slice(0, 1500)}`).toBe(true);
  proof('ac1-setup.json', { sound: ran.value, entry, foley: foley.value });
  return { evidence, program, entry, foleyDoc, foleyReply: foley.value };
}
const setup = (): Promise<Setup> => (made ??= build());

function voiceFailures(m: Mix, foley: Mix): string[] {
  const failures: string[] = [];
  const foleyPick = new Map(foley.voices.map((v) => [v.occurrence, v.output]));
  const voices = [...m.voices].sort((a, b) => a.start - b.start || a.occurrence - b.occurrence);
  if (voices.length !== COINS) failures.push(`the spawn starts ${voices.length} voices on ${COINS} coin occurrences`);
  const last = new Map<number, { rr: number; occurrence: number }>();
  const takes: Record<number, number[]> = { 1: [], 2: [], 3: [] };
  for (const v of voices) {
    const n = v.occurrence;
    const name = `occurrence ${n} (coin ${n + 1} at ${sOf(coinT(n))}, level field ${levelOf(n)})`;
    if (v.start !== coinT(n)) failures.push(`${name}: its voice starts at ${sOf(v.start)}`);
    const parsed = /^l(\d+)r(\d+)$/.exec(v.output ?? '');
    if (v.job !== SOUND_ID || !parsed) { failures.push(`${name}: plays ${String(v.job)}'s ${String(v.output)}, not one of ${SOUND_ID}'s takes`); continue; }
    const level = Number(parsed[1]);
    const rr = Number(parsed[2]);
    if (level !== levelOf(n)) failures.push(`${name}: plays ${v.output}, level ${level}, not level ${levelOf(n)}`);
    const prev = last.get(level);
    if (prev && prev.rr === rr) failures.push(`${name}: repeats the take ${v.output} of the level's voice before it, occurrence ${prev.occurrence}`);
    last.set(level, { rr, occurrence: n });
    takes[level]?.push(rr);
    if (foleyPick.get(n) !== v.output) failures.push(`${name}: plays ${v.output}, and the same spawn on ${FOLEY_JOB}'s variants plays ${String(foleyPick.get(n))}`);
  }
  for (const level of [1, 2, 3]) {
    const t = takes[level]!;
    if (new Set(t).size !== 4) failures.push(`level ${level} sounds takes ${[...new Set(t)].sort().join(', ')}, not all four`);
    for (const p of [2, 3, 4]) if (t.length > p && t.every((r, i) => i < p || r === t[i - p])) failures.push(`level ${level}'s takes repeat one fixed cycle of ${p}, not a pick by hash`);
  }
  return failures;
}

async function playFailures(planted?: string): Promise<string[]> {
  const s = await setup();
  const what = `the coin's sound${planted ? ` (planted ${planted})` : ''}`;
  const soundDoc = coinDoc(s.program, generator(SOUND_ID, 'variant'), { sounds: { [SOUND_ID]: s.entry as JsonObject } });
  const straight: SegmentAsk[] = [{ from: 0, to: SPAN, write: true }, { from: MID, to: SPAN }];
  const cold: SegmentAsk[] = [{ from: MID, to: SPAN }];
  const head: SegmentAsk[] = [{ from: 0, to: STEP_60 }];
  const [, played, seeked, foleyPlayed] = runShow(bin(), {
    evidence: s.evidence, jobs: [s.foleyReply as JsonObject], ...(planted ? { planted } : {}),
    calls: [installFoley(), mixCall(soundDoc, straight), mixCall(soundDoc, cold), mixCall(s.foleyDoc, head)],
  }, what);
  const m = mixOf(played, straight, `${what}, played straight then seeked back`);
  const c = mixOf(seeked, cold, `${what}, seeked from nothing`);
  const f = mixOf(foleyPlayed, head, 'the same spawn on foley variants');
  const failures = voiceFailures(m, f);
  const pcm = pcmOf(s.evidence, m.segments[0]!, `${what}: the straight play`);
  let peak = 0;
  for (const ch of pcm.channels) for (const x of ch) peak = Math.max(peak, Math.abs(x));
  if (!(peak > 1e-4)) failures.push(`${what}: the straight play is silent (peak ${peak})`);
  const tail = sha256(interleaved(pcm.channels.map((ch) => ch.subarray(m.segments[1]!.first - pcm.first))));
  for (const [g, how] of [[m.segments[1]!, 'seeked back after the straight play'], [c.segments[0]!, 'seeked from nothing']] as const) {
    if (g.sha256 !== tail) failures.push(`${what}: ${how} to ${sOf(MID)}, the mix hashes to ${g.sha256}, not the straight play's ${tail} from sample ${g.first}`);
  }
  proof(`ac1-play${planted ? `-${planted}` : ''}.json`, { voices: m.voices.map((v) => v.raw), foley: f.voices.map((v) => v.raw), segments: [...m.segments, ...c.segments].map((g) => g.raw), failures });
  return failures;
}

describe(`${AC[1]} a sound result plays through Spawn from a logic occurrence exactly as a foley variant does`, () => {
  it(`${AC[1]} 72 coin occurrences from a logic item play the job's takes at the level their field names, the round robin a hash with no immediate repeat, as the same spawn plays foley variants, and a seek equals play by hash`, async () => {
    none(await playFailures(), 'the coin occurrences playing the sound result');
  }, 2 * TIMEOUT);

  it(`${AC[1]} the planted generated_takes_one_level plays every take as one of level 1 and fails, naming the occurrence`, async () => {
    failsNaming(await playFailures('generated_takes_one_level'), /^occurrence \d+ .*plays l1r\d+, level 1, not level [23]/, 'the planted generated_takes_one_level');
  }, 2 * TIMEOUT);
});
