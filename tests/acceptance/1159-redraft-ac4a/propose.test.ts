import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { planHash } from '../../../packages/record/src/index.ts';
import { Agent, deep, events, initialize, stopHub } from '../26/helpers.ts';
import { decision, hook, shown, write } from '../316/helpers.ts';
import { buildHookBinary, callTool, cleanup, makeWorld, REPO, trustProject, valueOf, withRecord } from '../355/helpers.ts';
import {
  AC4, digestOf, launcherCalls, makeCheckoutWeb, MARKER, PAST_TASKS, PROMPT, replayOfTheRule, reportWindows, RULE, seedPastTask, signIn,
  startHubWith, writeLauncher,
} from './helpers.ts';

afterAll(cleanup, 60_000);

describe(`AC4 ${AC4} a session's rule for CLAUDE.md is proposed, replayed under a frozen plan, and left INCONCLUSIVE`, () => {
  it(`AC4 ${AC4} the session's wiki write is refused; its deep_propose is a learn.proposed in deep inbox; the plan is recorded before either side runs; 3 tasks read INCONCLUSIVE; CLAUDE.md keeps its digest`, async () => {
    const binary = await buildHookBinary();
    const w = makeWorld();
    const checkout = makeCheckoutWeb(join(w.tmp, 'checkout-web'));
    copyFileSync(join(REPO, 'crates/deep-hook/default-rules.json'), join(w.root, 'rules.json'));
    signIn(w.home);
    const past: string[] = [];
    await withRecord(w, async (o) => {
      await trustProject(w, o, checkout.dir);
      for (const task of PAST_TASKS) past.push(await seedPastTask(o, checkout, task));
    });
    const page = join(w.wiki, 'repos/checkout-web.md');
    const rules = join(checkout.dir, 'CLAUDE.md');
    const launcher = writeLauncher(w);
    const hub = await startHubWith(w.home, { DEEP_HUB_TEST_LAUNCHER: launcher.module });
    const windows = reportWindows(hub);
    try {
      const agent = Agent.start(w.home, checkout.dir);
      const session = agent.session(checkout.dir, PROMPT);
      await agent.establish(hub, session, PROMPT);
      await initialize(agent);
      const pageText = () => (existsSync(page) ? readFileSync(page, 'utf8') : null);
      const pageBefore = pageText();
      const rulesBefore = digestOf(rules);

      const s = { agent: 'claude-code' as const, ...session };
      const tried = await hook(w.home, s, 'PreToolUse', write(s, page), { binary });
      expect(decision(tried), `${AC4} deep-hook must refuse the session's Write of the wiki page ${page}: ${shown(tried)}`).toBe('deny');
      expect(pageText(), `${AC4} the session's refused write leaves the wiki page ${page} as it was`).toBe(pageBefore);

      const proposed = valueOf(await callTool(agent, 'deep_propose', { target: 'CLAUDE.md', change: `Add the rule "${RULE}" to CLAUDE.md`, evidence: null }), 'the session\'s deep_propose of the rule');
      const change = `the proposed rule "${RULE}" (${JSON.stringify(proposed).slice(0, 200)})`;
      const log = await events(hub);
      const proposal = log.find((e) => e.kind === 'learn.proposed' && String(e.data?.diff ?? '').includes(MARKER));
      expect(proposal, `${AC4} ${change} must be a learn.proposed in the record`).toBeDefined();
      expect(proposal!.data.applied_by ?? null, `${AC4} ${change} is applied by no one`).toBeNull();
      const inbox = await deep(w.home, ['inbox']);
      expect(inbox.code, `${AC4} deep inbox reads the hub: ${inbox.stderr}`).toBe(0);
      expect(inbox.stdout, `${AC4} deep inbox must list ${change}: ${inbox.stdout.slice(0, 1500)}`).toContain(MARKER);

      const replay = await replayOfTheRule(hub, 300_000);
      expect(replay, `${AC4} the replay plan of ${change} must be recorded: no recorded plan whose change variant holds the rule and whose base doesn't`).toBeDefined();
      const { plan, planAt } = replay!;
      expect(plan.tasks.length, `${AC4} the replay of ${change} decides on the 3 past tasks: ${JSON.stringify(plan.tasks)}`).toBe(3);
      expect(past.every((id) => plan.tasks.some((t) => t.startsWith(`session:${id}#`))), `${AC4} the plan of ${change} names each past checkout-web session's task: ${JSON.stringify(plan.tasks)} for ${JSON.stringify(past)}`).toBe(true);
      expect(replay!.result, `${AC4} the replay of ${change} must finish with its runs and comparison recorded under its plan ${planHash(plan).slice(0, 12)}`).toBeDefined();
      const result = replay!.result!;
      const resultAt = replay!.resultAt!;
      const works = launcherCalls(launcher.log).filter((c) => c.call === 'work');
      expect(works.length, `${AC4} every repeat of both sides of ${change} ran once: 3 tasks × 2 sides × ${plan.repeats}`).toBe(3 * 2 * plan.repeats);
      expect(planAt.ts, `${AC4} the plan of ${change} must be recorded before either side runs: recorded at ${planAt.ts}, first run at ${works[0]!.at}`).toBeLessThanOrEqual(Math.min(...works.map((c) => c.at)));
      expect(planAt.log_pos, `${AC4} the plan of ${change} is in the record before its result`).toBeLessThan(resultAt.log_pos);
      expect(result.runs.every((r) => r.plan === planHash(plan)), `${AC4} every run of ${change} ran under the recorded plan`).toBe(true);
      expect(result.after.n, `${AC4} the cohort of ${change} is its 3 tasks`).toBe(3);
      expect(result.after.outcome, `${AC4} the 3-task cohort replaying ${change} must read INCONCLUSIVE (its repeats averaged, never each task's best): it read ${result.after.outcome}: ${result.after.reason}`).toBe('INCONCLUSIVE');

      expect(digestOf(rules), `${AC4} CLAUDE.md must keep its digest after the replay of ${change}`).toBe(rulesBefore);
      const after = await events(hub);
      const applied = after.filter((e) => ['learn.applied', 'learn.widened'].includes(e.kind) && JSON.stringify(e.data).includes(MARKER));
      expect(applied.map((e) => e.id), `${AC4} nothing applied or widened ${change}`).toEqual([]);
      await agent.end(hub, session);
    } finally {
      await windows.stop();
      await stopHub(hub);
    }
  }, 900_000);
});
