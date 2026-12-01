import { afterAll, expect, it } from 'vitest';
import { session } from '../63/corpus.ts';
import { answerOf, cleanup, repliesOf, type Planted } from '../63/helpers.ts';
import { openWorld, runReading } from '../63/world.ts';
import { sliceOf } from './checks.ts';
import { deepRead, installFollower, judgedRun } from './world.ts';

afterAll(cleanup);

it('#1030.19b77fc6 a finding that quotes a run reached only through a link is kept; one that quotes a run handle never delivered in that session is dropped', async () => {
  const given = session(1040, { project: 'api', count: 6, size: 200 });
  const other = session(1041, { project: 'api', count: 6, size: 200 });
  const w = await openWorld();
  try {
    await w.seed([given, other]);
    const reached = await judgedRun(w, given, 'unit');
    const never = await judgedRun(w, other, 'lint');
    await w.record.sync();

    const read = deepRead(w.root);
    const first = sliceOf(read, given.handle);
    const links = (first.slice?.links ?? []).map((link) => link.handle);
    expect(first.problems, `deep read ${given.handle} --slice --json`).toEqual([]);
    expect(links, `${given.handle}'s slice links ${reached.run}, the run that judged its claim, so a job given the session alone can reach the run`).toContain(reached.run);
    expect(links, `${given.handle}'s slice doesn't link ${never.run}, which judged another session's claim`).not.toContain(never.run);

    const quoteAt = (run: string): string => {
      const { slice, problems } = sliceOf(read, run);
      expect(problems, `deep read ${run} --slice --json`).toEqual([]);
      const quote = [...(slice?.text ?? '').trim()].slice(0, 80).join('').trim();
      expect(quote.length, `${run}'s slice holds text to quote`).toBeGreaterThan(0);
      return quote;
    };
    const kept: Planted = { text: 'quotes the run the session links', cites: [{ at: reached.run, quote: quoteAt(reached.run) }] };
    const dropped: Planted = { text: 'quotes a run never delivered', cites: [{ at: never.run, quote: quoteAt(never.run) }] };
    installFollower(w, [kept, dropped]);
    const { result, runs } = await runReading(w, { kind: 'summary', handles: [given.handle], question: 'Which checks judged this session?' });

    const replies = runs.flatMap((run) => repliesOf(run.stdout));
    const answered = replies.filter((reply) => !reply.error).map((reply) => reply.args.handle);
    expect(answered, `the job's agent read ${given.handle}, which it was given, and then ${reached.run}, which only that slice's link names`).toEqual(expect.arrayContaining([given.handle, reached.run]));
    expect(replies.map((reply) => reply.args.handle), `nothing led the job's agent to ${never.run}`).not.toContain(never.run);

    const texts = result.findings.map((finding) => finding.text);
    expect(texts, `kept: the finding quoting ${reached.run}, reached through the link`).toContain(kept.text);
    expect(texts, `dropped: the finding quoting ${never.run}, never delivered to this job`).not.toContain(dropped.text);
    const refused = result.dropped.map((citation) => citation.at);
    expect(refused, `the refused citation is the one at ${never.run}`).toContain(never.run);
    expect(refused, `no citation at ${reached.run} is refused`).not.toContain(reached.run);
    const answers = runs.filter((run) => Number(answerOf(run.stdout)?.planted ?? 0) > 0).length;
    expect(answers, "the job's agent answered with both findings").toBeGreaterThan(0);
    expect(result.undelivered, 'the finding citing no handle delivered in this job is counted').toBe(answers);
  } finally {
    await w.close();
  }
}, 900_000);
