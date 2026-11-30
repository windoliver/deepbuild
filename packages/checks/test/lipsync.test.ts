import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { kitProblems, runKit } from '@deepbuild/conformance';
import type { CheckResult } from '@deepbuild/conformance';
import register from '../lipsync/index.ts';
import { lipsync, type Input, type Reply } from '../lipsync/judge.ts';
import { lipsyncKit } from '../lipsync/kit.ts';

type Runner = (spec: Record<string, unknown>) => Promise<CheckResult>;
interface Clip { input: Input; reads: Record<string, unknown> }
const CLIPS = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'lipsync', 'fixtures', 'clips.json'), 'utf8')) as Record<string, Clip>;
const sha256 = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

function registered(read: (doc: string, query: { paths: string[] }) => Promise<Reply>): Map<string, Runner> {
  const checks = new Map<string, Runner>();
  register({ registerCheck: (type, runner) => void checks.set(type, runner as Runner), canvas: { read } });
  return checks;
}

const answered = (clip: Clip) => async (_doc: string, query: { paths: string[] }): Promise<Reply> => ({
  values: Object.fromEntries(query.paths.map((p) => [p, [clip.reads[p] ?? null]])),
  keys: Object.fromEntries(query.paths.map((p) => [p, [clip.reads[p] === undefined ? null : sha256(p)]])),
});

describe('the lipsync kit', () => {
  it('passes the clean clip, fails each twin with its code and catches each planted fill by its own rule', async () => {
    const kit = lipsyncKit();
    expect(kitProblems(kit), 'the kit as the preflight checks it').toEqual([]);
    const clean = await runKit(kit, kit.clean()[0]!, { parts: ['fixed'] });
    expect(clean.cases.filter((c) => c.outcome !== 'PASS'), 'the reference passes every case').toEqual([]);
    expect(kit.planted.map((p) => p.name)).toEqual(['judges_by_brightness', 'passes_open_mouth', 'skips_silences', 'passes_no_face', 'takes_listed_model', 'fails_carried_words']);
    for (const p of kit.planted) {
      const report = await runKit(kit, p.fill, { parts: ['fixed'] });
      expect(report.verdict, `${p.name} is caught`).toBe('FAIL');
      const first = report.cases.find((c) => c.outcome !== 'PASS')!;
      expect(first.message, `${p.name} is caught first by its own rule`).toContain(p.message);
      expect(first.codes).toEqual(p.codes);
    }
    const brightness = await runKit(kit, kit.planted[0]!.fill, { parts: ['fixed'] });
    expect(brightness.cases.find((c) => c.outcome === 'FAIL')!.message, 'the brightness fill\'s refusal names the kind').toContain('lipsync.video');
    const listed = await runKit(kit, kit.planted[4]!.fill, { parts: ['fixed'] });
    expect(listed.cases.find((c) => c.outcome === 'FAIL')!.message, 'the listed-model fill\'s refusal names the model it took').toContain('m@2.0.0');
  });
});

describe('lipsync.video as registered', () => {
  it('runs nothing on an input with no model or a threshold out of range, and is BLOCKED on a subject the document doesn\'t hold', async () => {
    const clip = CLIPS['clean']!;
    const checks = registered(answered(clip));
    const run = checks.get('lipsync.video')!;
    expect(await run({})).toMatchObject({ outcome: 'ran_nothing', testsRun: 0 });
    expect(await run({ lipsync: { ...clip.input, doc: 'film@1', track: { model: 'm@1.0.0' } } })).toMatchObject({ outcome: 'ran_nothing' });
    expect(await run({ lipsync: { ...clip.input, doc: 'film@1', found_at: 1.5 } })).toMatchObject({ outcome: 'ran_nothing' });
    const absent = await run({ lipsync: { ...clip.input, doc: 'film@1', subject: 'nobody' } });
    expect(absent).toMatchObject({ outcome: 'missing' });
    expect(absent.failures[0]!.message).toContain('strips/nobody/plays');
  });

  it('judges a word that starts in the clip\'s first frames from frame 0 on', () => {
    const clip = CLIPS['clean']!;
    const record = Object.entries(clip.reads).find(([p]) => p.startsWith('records/'))!;
    const early = { ...(record[1] as Record<string, unknown>), open: [0.6, 0.6, 0.02, 0.02], found: [true, true, true, true] };
    const reads: Record<string, unknown> = { ...clip.reads, [record[0]]: early, 'script/lines/l1/words': [{ word: 'l1.word:one#1', start: 0, end: 29_400_000 }] };
    const run = lipsync({ ...clip.input, doc: 'film@1' });
    let step = run.next();
    while (!step.done) step = run.next({ values: Object.fromEntries(step.value.map((p) => [p, [reads[p] ?? null]])) });
    expect(step.value).toMatchObject({ outcome: 'passed', testsRun: 1 });
  });
});
