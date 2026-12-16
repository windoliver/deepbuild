import { describe, expect, it } from 'vitest';
import { useShow } from '../155/helpers.ts';
import { gens, mediaDoc, type Entry } from '../935/helpers.ts';
import { RATE, pcmBytes } from '../935/fixtures/synth.ts';
import { JOB, TRACKER, mustBlockForPcm, mustRecord, openWorld as beatsWorld, withBakes } from '../1819/helpers.ts';
import {
  AC, BAR, BPM, LOOP_PROMPT, TIMEOUT, beds, done, job, musicArgs, musicResult, proof, read, reasonOf, sha256, shaOf, show, soundWorld, type Line, type World,
} from './helpers.ts';

const bin = useShow();
const MUSIC = 'stub-music@1.0.0';
const LONG = 'stub-long@1.0.0';
const LEVELS = ['low', 'high'] as const;

let made: Promise<World> | undefined;
const world = (): Promise<World> => (made ??= soundWorld([
  { tool: MUSIC, kind: 'music', answers: { [LOOP_PROMPT]: [musicResult(16)] } },
  { tool: LONG, kind: 'music', answers: { [LOOP_PROMPT]: [musicResult(17)] } },
]));

describe(`${AC[4]} a music job with intensity [low, high] gives two beds on one bar grid`, () => {
  it(`${AC[4]} intensity [low, high] gives two beds whose loop regions start and end on the same bar lines, each passing audio.gen`, async () => {
    const w = await world();
    const r = await job(w, musicArgs(MUSIC));
    expect(done(r), `deep_job runs music with intensity [low, high] on ${MUSIC}, done: ${r.text.slice(0, 1500)}`).toBe(true);
    const music = JSON.parse(read(w, shaOf(r, 'music'), 'the music output').toString('utf8')) as Record<string, Line>;
    proof('ac4-music.json', { reply: r.value, music });
    expect(Object.keys(music).sort(), `the music output holds one entry per intensity level: ${show(music)}`).toEqual(['high', 'low']);
    const frames: Record<string, number> = {};
    for (const level of LEVELS) {
      const e = music[level]!;
      const bed = read(w, shaOf(r, `bed.${level}`), `bed.${level}`);
      frames[level] = (bed.length - 44) / 4;
      expect(e['asset'], `${level}'s entry names its own bed, bed.${level}, by hash`).toBe(shaOf(r, `bed.${level}`));
      expect([e['kind'], e['tempo'], e['meter'], e['bus']], `${level}'s entry is a music entry at the job's tempo and meter on the music bus`).toEqual(['music', BPM, '4/4', 'music']);
      const { start, end } = e['loop'] as { start: number; end: number };
      expect([start % BAR, end % BAR], `${level}'s loop region [${start}, ${end}) starts and ends on bar lines (${BAR} samples a bar at ${BPM} BPM in 4/4)`).toEqual([0, 0]);
      expect(end - start >= BAR && end <= frames[level]!, `${level}'s loop region spans at least one bar and lies in its bed of ${frames[level]} samples`).toBe(true);
    }
    expect(music['high']!['loop'], 'the high bed\'s loop region starts and ends on the low bed\'s bar lines').toEqual(music['low']!['loop']);
    expect(frames['high'], 'the two beds have the same length').toBe(frames['low']);

    const samples = beds(16);
    const files = { low: read(w, shaOf(r, 'bed.low'), 'bed.low'), high: read(w, shaOf(r, 'bed.high'), 'bed.high') };
    const b = await beatsWorld([files.low, files.high]);
    const deepShow = bin();
    const pcm = { low: pcmBytes(samples.low), high: pcmBytes(samples.high) };
    for (const level of LEVELS) mustBlockForPcm(deepShow, b, { asset: sha256(files[level]), kind: 'beats', analyzer: TRACKER }, pcm[level], `the ${level} bed, with no record`);
    await withBakes(b);
    const beats: Record<string, string> = {};
    for (const level of LEVELS) beats[level] = (await mustRecord(b, JOB.beats, TRACKER, [{ name: 'pcm', sha256: sha256(pcm[level]) }], RATE)).record;
    const doc = mediaDoc(Object.fromEntries(LEVELS.map((level) => [level, { ...music[level], beats: beats[level] } as unknown as Entry])));
    const g = gens(deepShow, b.evidence, doc, [...LEVELS], 'the job\'s two beds with their beats records');
    proof('ac4-gen.json', { beats, low: g['low']!.raw, high: g['high']!.raw });
    for (const level of LEVELS) expect([g[level]!.state, g[level]!.issues.map((i) => i.raw)], `the ${level} bed passes audio.gen: ${show(g[level]!.raw, 1500)}`).toEqual(['PASS', []]);
  }, 2 * TIMEOUT);

  it(`${AC[4]} a planted result whose high bed is one bar longer fails music.grid, naming the level high`, async () => {
    const w = await world();
    const r = await job(w, musicArgs(LONG));
    proof('ac4-long.json', r.value);
    expect([r.value.status, r.value.check, r.value.outcome], `the result whose high bed is one bar longer is refused by music.grid: ${r.text.slice(0, 1500)}`).toEqual(['failed', 'music.grid', 'failed']);
    expect(reasonOf(r.value), 'the refusal names the level high').toMatch(/\bhigh\b/);
  }, TIMEOUT);
});
