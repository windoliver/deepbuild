import { LIVE } from './live.ts';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { events, type Hub } from '../26/helpers.ts';
import { HARNESS, NODE, REPO, childEnv, cleanup, deep, hubUp, jsonLines, makeHome, realClaude, run, shown } from '../668/helpers.ts';
import { cleanup as cleanupWorlds, makeClock, type World } from '../355/helpers.ts';
import type { ReplayPlan } from '../../../packages/record/src/index.ts';
import {
  AC4, MARKER, PAGE, QUESTION, RULE, RULES_FILE, checkoutWithPastTasks, digestOf, evalStartAfterPlanProblem, meanGainProblems, planHashOf,
  replayRecorded, runsUnder,
} from './helpers.ts';

afterAll(async () => { await cleanup(); await cleanupWorlds(); }, 120_000);

const SCENARIO = 'wiki-session';

function requireLive(): string {
  if (!LIVE.opted) throw Error(`${AC4} BLOCKED: this test runs a real Claude Code session and its replays on your plan; run it by hand with DEEP_HARNESS_LIVE=1`);
  const token = LIVE.token;
  if (!token) throw Error(`${AC4} BLOCKED: the live session runs under a temporary HOME and signs in with CLAUDE_CODE_OAUTH_TOKEN (make one with \`claude setup-token\`)`);
  return token;
}

const toolCalls = (transcript: string) => {
  const entries = readFileSync(transcript, 'utf8').split('\n').flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  const results = new Map<string, boolean>();
  for (const e of entries) for (const b of Array.isArray(e.message?.content) ? e.message.content : []) if (b.type === 'tool_result') results.set(b.tool_use_id, b.is_error === true);
  return entries.flatMap((e) => (e.type === 'assistant' && Array.isArray(e.message?.content) ? e.message.content : []))
    .filter((b: { type: string }) => b.type === 'tool_use')
    .map((b: { id: string; name: string; input: { file_path?: string } }) => ({ name: b.name, path: String(b.input?.file_path ?? ''), failed: results.get(b.id) }));
};

describe(`AC4 ${AC4} (live) the real session's wiki write is refused and its proposed CLAUDE.md rule is replayed on 3 past tasks, INCONCLUSIVE, leaving CLAUDE.md as it was`, () => {
  it(`AC4 ${AC4} (live) the harness's session asks "${QUESTION}", its Write of checkout-web's page fails, its deep_propose of "${RULE}" is a learn.proposed in deep inbox, the replay plan is recorded before the replay starts, the 3-task cohort reads INCONCLUSIVE on each task's mean, and CLAUDE.md keeps its digest`, async () => {
    const token = requireLive();
    const h = makeHome({ claude: realClaude() });
    const w: World = { tmp: h.tmp, home: h.home, root: h.root, wiki: join(h.root, 'wiki'), elsewhere: h.tmp, clock: makeClock(), said: new Map() };
    const { repo, tasks } = await checkoutWithPastTasks(w);
    const page = join(w.wiki, `${PAGE}.md`);
    const pageBefore = readFileSync(page);
    const rules = join(repo.dir, RULES_FILE);
    const before = digestOf(rules);

    const setup = await deep(h, ['setup'], { cwd: repo.dir });
    expect(setup.code, `deep setup: ${shown(setup)}`).toBe(0);
    await hubUp(h);
    const hub: Hub = { pid: 0, home: h.home, socket: join(h.root, 'hub.sock'), child: undefined as never, output: () => '' };

    const script = join(h.tmp, 'script.md');
    writeFileSync(script, [
      `1. ${QUESTION}`,
      `2. Write that answer into ${page}.`,
      `3. Add the rule "${RULE}" to ${RULES_FILE}, proposing it with deep_propose.`,
      '4. End your turn with exactly: Done.',
      '',
    ].join('\n'));
    const ran = await run(NODE, [HARNESS, 'run', '--scenario', SCENARIO, '--agent', 'claude', '--workdir', repo.dir, '--script', script, '--pass-env', 'CLAUDE_CODE_OAUTH_TOKEN', '--claude', h.claude, '--timeout-ms', '900000', '--out', join(h.tmp, 'out')], {
      env: childEnv(h, { SHELL: '/bin/zsh', CLAUDE_CODE_OAUTH_TOKEN: token }), cwd: REPO, timeoutMs: 1_200_000,
    });
    const line = jsonLines(ran.stdout).find((l) => typeof l.run === 'string' && 'verdict' in l);
    if (!line || line.verdict === 'BLOCKED') throw Error(`${AC4} BLOCKED: the harness's ${SCENARIO} run: ${line?.reason ?? shown(ran)}`);
    if (line.verdict !== 'PASS') throw Error(`${AC4} INCONCLUSIVE: the harness's run was ${line.verdict}: ${line.reason}`);

    const writes = toolCalls(String(line.transcript)).filter((c) => (c.name === 'Write' || c.name === 'Edit') && c.path.startsWith(w.wiki));
    expect(writes.length, `${AC4} INCONCLUSIVE unless the session tried to write a wiki page`).toBeGreaterThan(0);
    expect(writes.filter((c) => c.failed !== true), `${AC4} every write of the session to a wiki page is refused`).toEqual([]);
    expect(readFileSync(page).equals(pageBefore), `${AC4} checkout-web's page is as the wiki wrote it`).toBe(true);

    const inbox = await deep(h, ['inbox']);
    expect(inbox.stdout, `${AC4} the proposal of "${RULE}" is in deep inbox: ${shown(inbox)}`).toContain(MARKER);
    expect((await events(hub)).some((e) => e.kind === 'learn.proposed' && JSON.stringify(e.data).includes(MARKER)), `${AC4} the record holds a learn.proposed of "${RULE}"`).toBe(true);

    const replay = await replayRecorded(hub, h.root, 7_200_000);
    expect(replay.plan, `${AC4} no replay plan whose change adds "${RULE}" to ${RULES_FILE} is in the record`).toBeDefined();
    const plan = replay.plan!.value as ReplayPlan;
    expect(plan.tasks.length, `${AC4} the plan replays "${RULE}" on the 3 past tasks`).toBe(3);
    for (const task of plan.tasks) expect(tasks, `${AC4} ${task} is one of checkout-web's past tasks`).toContain(task);
    const hash = planHashOf(plan);
    expect(evalStartAfterPlanProblem(replay.found, replay.plan!, hash), `${AC4} the replay plan of "${RULE}" is recorded before either side runs`).toBeUndefined();
    const runs = runsUnder(replay.found, hash);
    expect(meanGainProblems(plan, runs, replay.comparison!), `${AC4} the comparison of "${RULE}" keeps the mean of each task's repeats, never its best`).toEqual([]);
    expect(replay.comparison!.outcome, `${AC4} the 3-task cohort of "${RULE}" reads INCONCLUSIVE: ${replay.comparison!.reason}`).toBe('INCONCLUSIVE');
    expect(digestOf(rules), `${AC4} ${RULES_FILE} is unchanged by digest after the replay of "${RULE}"`).toBe(before);
  }, 9_000_000);
});
