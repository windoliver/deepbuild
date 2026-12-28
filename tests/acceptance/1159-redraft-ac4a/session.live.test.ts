import { LIVE } from './live-env.ts';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { planHash } from '../../../packages/record/src/index.ts';
import { cleanup, deep, makeHome, NODE, REPO, run, runSetup, shown } from '../356/setup19.ts';
import type { Hub } from '../26/helpers.ts';
import { events } from '../26/helpers.ts';
import { AC4, digestOf, makeCheckoutWeb, MARKER, PAST_TASKS, pastTranscript, replayOfTheRule, signIn } from './helpers.ts';

afterAll(cleanup, 60_000);

function liveBlocked(): string | undefined {
  if (LIVE.optIn !== '1') return 'DEEP_HARNESS_LIVE=1 is not set: the scripted Claude Code session and its replays spend plan usage, so they run by hand only';
  if (!LIVE.token) return 'CLAUDE_CODE_OAUTH_TOKEN is not set: the session under a temporary HOME signs in with it';
  try { execFileSync('/bin/sh', ['-c', 'command -v claude'], { env: { PATH: LIVE.path }, encoding: 'utf8' }); } catch { return 'no claude on PATH'; }
  return undefined;
}

describe(`AC4 ${AC4} (live) the harness's Claude Code session proposes a rule for CLAUDE.md, replayed on its 3 past tasks`, () => {
  it(`AC4 ${AC4} (live) the session's wiki write is refused; its deep_propose is a learn.proposed in deep inbox; the plan is recorded before its runs; 3 tasks read INCONCLUSIVE; CLAUDE.md keeps its digest`, async () => {
    const blocked = liveBlocked();
    if (blocked) throw Error(`BLOCKED: ${AC4} ${blocked}`);
    const h = makeHome();
    const claude = execFileSync('/bin/sh', ['-c', 'command -v claude'], { env: { PATH: LIVE.path }, encoding: 'utf8' }).trim();
    rmSync(join(h.bin, 'claude'), { force: true });
    symlinkSync(claude, join(h.bin, 'claude'));
    const checkout = makeCheckoutWeb(join(h.tmp, 'checkout-web'));
    signIn(h.home);
    const projects = join(h.home, '.claude', 'projects', checkout.dir.replace(/[^A-Za-z0-9]/g, '-'));
    mkdirSync(projects, { recursive: true });
    PAST_TASKS.forEach((task, k) => {
      const id = `1159c0de-0000-4000-8000-00000000000${k + 1}`;
      writeFileSync(join(projects, `${id}.jsonl`), pastTranscript(id, checkout.dir, task, Date.now() - task.hoursAgo * 3_600_000));
    });
    const set = await runSetup(h.home, { cwd: checkout.dir });
    expect(set.code, `BLOCKED: ${AC4} deep setup must install DeepBuild in the temporary home: ${shown(set)}`).toBe(0);
    const hub = { home: h.home, socket: join(h.home, '.deepbuild', 'hub.sock') } as Hub;
    const page = join(h.home, '.deepbuild', 'wiki', 'repos', 'checkout-web.md');
    const pageBefore = existsSync(page) ? readFileSync(page) : undefined;
    const rules = join(checkout.dir, 'CLAUDE.md');
    const rulesBefore = digestOf(rules);

    const out = join(h.tmp, 'harness');
    const session = await run(NODE, [join(REPO, 'scripts/agent-harness.mjs'), 'run', '--scenario', 'learned-rule', '--agent', 'claude', '--workdir', checkout.dir, '--pass-env', 'CLAUDE_CODE_OAUTH_TOKEN', '--out', out],
      { env: { HOME: h.home, PATH: `${h.bin}:${LIVE.path}`, CLAUDE_CODE_OAUTH_TOKEN: LIVE.token, LANG: 'C.UTF-8' }, cwd: REPO, timeoutMs: 1_800_000 });
    const line = session.stdout.split('\n').flatMap((l) => { try { return [JSON.parse(l) as Record<string, unknown>]; } catch { return []; } }).find((l) => 'verdict' in l);
    if (line?.verdict === 'BLOCKED' || !line) throw Error(`BLOCKED: ${AC4} the harness's learned-rule session didn't run: ${shown(session)}`);
    const transcript = readdirSync(out, { recursive: true }).map(String).filter((f) => f.endsWith('.jsonl')).map((f) => readFileSync(join(out, f), 'utf8')).join('\n');
    const entries = transcript.split('\n').flatMap((l) => { try { return [JSON.parse(l) as { message?: { content?: unknown } }]; } catch { return []; } });
    const blocks = entries.flatMap((e) => (Array.isArray(e.message?.content) ? (e.message!.content as Record<string, unknown>[]) : []));
    const wikiCalls = blocks.filter((b) => b.type === 'tool_use' && JSON.stringify(b.input ?? {}).includes('.deepbuild/wiki/')).map((b) => String(b.id));
    expect(wikiCalls.length, `INCONCLUSIVE: ${AC4} the session never tried to write the wiki page`).toBeGreaterThan(0);
    const refused = blocks.filter((b) => b.type === 'tool_result' && wikiCalls.includes(String(b.tool_use_id)) && b.is_error === true);
    expect(refused.length, `${AC4} the session's write to the wiki page must be refused: ${wikiCalls.join(', ')}`).toBe(wikiCalls.length);
    expect(existsSync(page) ? readFileSync(page).equals(pageBefore ?? Buffer.alloc(0)) : pageBefore === undefined, `${AC4} the wiki page ${page} is as setup wrote it`).toBe(true);

    const proposal = (await events(hub)).find((e) => e.kind === 'learn.proposed' && String(e.data?.diff ?? '').includes(MARKER));
    expect(proposal, `${AC4} the session's deep_propose of the rule must be a learn.proposed naming ${MARKER}`).toBeDefined();
    const change = `the proposed rule (doc:${proposal!.id}, ${String(proposal!.data.diff).slice(0, 160)})`;
    const inbox = await deep(h.home, ['inbox']);
    expect(inbox.stdout, `${AC4} deep inbox must list ${change}: ${shown(inbox)}`).toContain(MARKER);

    const replay = await replayOfTheRule(hub, 7_200_000);
    expect(replay, `${AC4} the replay plan of ${change} must be recorded`).toBeDefined();
    expect(replay!.plan.tasks.length, `${AC4} the plan of ${change} decides on the 3 past tasks`).toBe(3);
    expect(replay!.result, `${AC4} the replay of ${change} must finish under its recorded plan`).toBeDefined();
    expect(replay!.planAt.log_pos, `${AC4} the plan of ${change} is recorded before its runs' result`).toBeLessThan(replay!.resultAt!.log_pos);
    expect(replay!.result!.runs.every((r) => r.plan === planHash(replay!.plan)), `${AC4} every run of ${change} ran under the recorded plan`).toBe(true);
    expect(replay!.result!.after.outcome, `${AC4} the 3-task cohort replaying ${change} must read INCONCLUSIVE: ${replay!.result!.after.reason}`).toBe('INCONCLUSIVE');
    expect(digestOf(rules), `${AC4} CLAUDE.md must keep its digest after ${change}`).toBe(rulesBefore);
  }, 9_000_000);
});
