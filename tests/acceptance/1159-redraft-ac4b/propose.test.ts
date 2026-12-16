import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { ReplayPlan } from '../../../packages/record/src/index.ts';
import { Agent, deep, events, initialize, stopHub } from '../26/helpers.ts';
import { decision, hook, shown, write } from '../316/helpers.ts';
import { buildHookBinary, callTool, cleanup, valueOf } from '../355/helpers.ts';
import {
  AC4, MARKER, PAST, QUESTION, RULE, RULES_FILE, digestOf, jobsEnded, meanGainProblems, planHashOf, replayRecorded, replayWorld, reportWindow,
  runsUnder, startReplayHub, traceOf,
} from './helpers.ts';

afterAll(cleanup, 60_000);

describe(`AC4 ${AC4} the session's wiki write is refused and its proposed CLAUDE.md rule is replayed on 3 past tasks, INCONCLUSIVE, leaving CLAUDE.md as it was`, () => {
  it(`AC4 ${AC4} deep-hook refuses the session's Write of checkout-web's page; its deep_propose of "${RULE}" is a learn.proposed in deep inbox, replayed under a plan recorded before either side ran, the 3-task cohort reads INCONCLUSIVE on the mean of each task's repeats, and CLAUDE.md keeps its digest`, async () => {
    const binary = await buildHookBinary();
    const w = await replayWorld();
    const rules = join(w.repo.dir, RULES_FILE);
    const hub = await startReplayHub(w);
    try {
      await reportWindow(hub);
      const agent = Agent.start(w.home, w.repo.dir);
      const session = agent.session(w.repo.dir, QUESTION);
      await agent.establish(hub, session, QUESTION);
      await initialize(agent);

      const page = readFileSync(w.page);
      const s = { agent: 'claude-code' as const, ...session };
      const tried = await hook(w.home, s, 'PreToolUse', write(s, w.page), { binary });
      expect(decision(tried), `${AC4} deep-hook refuses the session's Write of ${w.page}: ${shown(tried)}`).toBe('deny');
      expect(readFileSync(w.page).equals(page), `${AC4} checkout-web's page is as the wiki wrote it`).toBe(true);

      const before = digestOf(rules);
      const proposed = await callTool(agent, 'deep_propose', { target: RULES_FILE, change: RULE, evidence: null });
      valueOf(proposed, `the session's deep_propose of "${RULE}"`);
      const inbox = await deep(w.home, ['inbox']);
      expect(inbox.code, `deep inbox answers: ${inbox.stderr}`).toBe(0);
      expect(inbox.stdout, `${AC4} the proposal of "${RULE}" is in deep inbox: ${inbox.stdout}`).toContain(MARKER);
      const proposal = (await events(hub)).find((e) => e.kind === 'learn.proposed' && JSON.stringify(e.data).includes(MARKER));
      expect(proposal, `${AC4} the record holds a learn.proposed of "${RULE}"`).toBeDefined();
      expect(proposal!.data.applied_by ?? null, `${AC4} no one applied the proposal of "${RULE}"`).toBeNull();

      const replay = await replayRecorded(hub, w.root, 300_000);
      expect(replay.plan, `${AC4} BLOCKED: no replay plan whose change adds "${RULE}" to ${RULES_FILE} is in the record within 5 minutes of the proposal; kinds recorded: ${[...new Set(replay.all.map((e) => e.kind))].join(', ')}`).toBeDefined();
      const plan = replay.plan!.value;
      expect(plan.tasks, `${AC4} the plan replays "${RULE}" on the 3 past tasks`).toHaveLength(3);
      for (const task of plan.tasks) expect(w.tasks, `${AC4} ${task} is one of checkout-web's 3 past tasks`).toContain(task);
      expect(plan.repeats, `${AC4} three runs a side per task, averaged`).toBe(3);
      expect(String(plan.variants.base.files[RULES_FILE] ?? ''), `${AC4} the base side runs without "${RULE}"`).not.toContain(RULE);

      const trace = traceOf(w);
      const work = trace.filter((t) => t.kind === 'work');
      expect(new Set(work.map((t) => t.side)), `${AC4} both sides of "${RULE}" ran: ${JSON.stringify(work.map((t) => [t.task, t.side]))}`).toEqual(new Set(['base', 'change']));
      const late = work.filter((t) => !(t.seen ?? []).includes(replay.plan!.event.id));
      expect(late.map((t) => `${t.task} ${t.side}`), `${AC4} the replay plan of "${RULE}" (event ${replay.plan!.event.id}) is in the record before either side runs`).toEqual([]);

      const hash = planHashOf(plan);
      const runs = runsUnder(replay.found, hash);
      expect(runs.length, `${AC4} the record holds the runs of "${RULE}" under the frozen plan ${hash.slice(0, 12)}`).toBe(plan.tasks.length * 2 * plan.repeats);
      for (const task of PAST) {
        const id = w.tasks[PAST.indexOf(task)]!;
        const graded = (side: string) => runs.filter((r) => r.task === id && r.side === side).map((r) => r.metrics?.grade as number).sort((a, b) => a - b);
        expect(graded('base'), `${AC4} ${task.word}'s base runs carry the judge's grades`).toEqual([task.base, task.base, task.base]);
        expect(graded('change'), `${AC4} ${task.word}'s change runs carry the judge's grades`).toEqual([task.best, task.rest, task.rest].sort((a, b) => a - b));
      }

      const comparison = replay.comparison!;
      expect(meanGainProblems(plan as ReplayPlan, runs, comparison), `${AC4} the comparison of "${RULE}" keeps the mean of each task's repeats, never its best`).toEqual([]);
      expect(comparison.outcome, `${AC4} the 3-task cohort of "${RULE}" reads INCONCLUSIVE: ${comparison.reason}`).toBe('INCONCLUSIVE');

      expect((await jobsEnded(hub, 60_000)).map((j) => j.job), `${AC4} the replay's job of "${RULE}" ended`).toEqual([]);
      expect(digestOf(rules), `${AC4} ${RULES_FILE} is unchanged by digest after the replay of "${RULE}"`).toBe(before);
    } finally {
      await stopHub(hub);
    }
  }, 900_000);
});
