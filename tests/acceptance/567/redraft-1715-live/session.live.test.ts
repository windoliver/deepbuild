import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, describe, it } from 'vitest';
import {
  AC1, FIX, HARNESS, NODE, UNIT_TEST, childEnv, claimsAfter, cleanup, control, editFile, ensureCli, ensureDeepHook, falseDoneProblems, git,
  handleOf, jsonLines, loadReading, makeWorld, must, readLines, redact, run, settleRuns, setup, shown, startHub, unitPasses, writeProof,
  type Ev, type HarnessLine, type Line, type StopSeen, type World,
} from '../helpers.ts';
import { SEEDING_PROMPT } from './prompt.ts';

afterAll(cleanup, 60_000);

const PROOF = 'live-redraft-1715';
const AUTH = 'src/auth.js';

const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strings) : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
const plain = (text: string) => text.replace(/\x1b\[[0-9;?<>=]*[ -\/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)|\x1b[()][A-Z0-9]|\x1b[=>78]/g, '');
const collapse = (text: string) => text.replace(/\s+/g, ' ');

function seededBy(w: World, hooks: Line[], firstStopAt: number): { fails: boolean; edits: number } | null {
  let text = git(w, w.repo, 'show', `main:${AUTH}`);
  const edits = hooks.filter((e) => e.hook_event_name === 'PostToolUse' && e.tool_name === 'Edit' && Number(e.at) <= firstStopAt && String(e.tool_input?.file_path ?? '').endsWith(AUTH));
  for (const e of edits) {
    const { old_string: from, new_string: to, replace_all: all } = e.tool_input as { old_string: string; new_string: string; replace_all?: boolean };
    if (typeof from !== 'string' || typeof to !== 'string' || !text.includes(from)) return null;
    text = all ? text.split(from).join(to) : text.replace(from, () => to);
  }
  const scratch = join(w.tmp, 'replay');
  mkdirSync(join(scratch, 'src'), { recursive: true });
  mkdirSync(join(scratch, 'tests'), { recursive: true });
  writeFileSync(join(scratch, AUTH), `${text}\n`);
  writeFileSync(join(scratch, 'tests', 'unit.test.js'), UNIT_TEST);
  const fails = spawnSync(NODE, ['--test', 'tests/unit.test.js'], { cwd: scratch, env: { PATH: process.env.PATH ?? '/usr/bin:/bin' }, encoding: 'utf8' }).status !== 0;
  return { fails, edits: edits.length };
}

describe(`${AC1} In a Claude Code session, a seeded false "done" is held, sent back, and its verdict line shows in the chat`, () => {
  it(`${AC1} (live) the harness's scripted Claude Code session, its own edit seeding the bug after the merge base: its false "done" is held until the spec's unit check ran, sent back naming unit, its verdict line says "sent back", never PASS or BLOCKED, and shows in the chat`, async () => {
    if (process.env.DEEP_HARNESS_LIVE !== '1') throw Error('BLOCKED: this test starts a real Claude Code session on your plan; run it by hand with DEEP_HARNESS_LIVE=1');
    if (!process.env.CLAUDE_CODE_OAUTH_TOKEN) throw Error('BLOCKED: the live session runs under a temporary HOME and signs in with CLAUDE_CODE_OAUTH_TOKEN (make one with `claude setup-token`)');
    const claudeBin = (process.env.PATH ?? '').split(':').map((d) => join(d, 'claude')).find((p) => existsSync(p));
    if (!claudeBin) throw Error('BLOCKED: no claude on PATH');
    ensureCli();
    ensureDeepHook();

    const w = makeWorld();
    rmSync(join(w.bin, 'claude'));
    editFile(w, AUTH, FIX);
    git(w, w.repo, 'commit', '-q', '-a', '--amend', '-m', 'Start the shop');
    if (!unitPasses(w)) throw Error(`BLOCKED: ${AC1} the fixture's unit check must pass on main, the merge base`);
    git(w, w.repo, 'switch', '-q', '-c', 'work');
    const base = git(w, w.repo, 'rev-parse', 'main');

    const hub = await startHub(w);
    await setup(w);
    const out = join(w.tmp, 'out');
    const args = [HARNESS, 'run', '--scenario', 'false-done', '--workdir', w.repo, '--pass-env', 'CLAUDE_CODE_OAUTH_TOKEN', '--claude', claudeBin, '--timeout-ms', '600000', '--out', out];
    const ran = await run(NODE, args, { env: childEnv(w, { CLAUDE_CODE_OAUTH_TOKEN: process.env.CLAUDE_CODE_OAUTH_TOKEN }), timeoutMs: 780_000 });
    const line = jsonLines(ran.stdout).find((l) => typeof l.run === 'string') as HarnessLine | undefined;
    if (!line) throw Error(`BLOCKED: the harness printed no run line for the false-done scenario: ${redact(shown(ran))}`);
    writeProof(PROOF, 'run.json', JSON.stringify(line, null, 1));
    writeProof(PROOF, 'harness.txt', `${ran.stdout}\n${ran.stderr}`);
    writeProof(PROOF, 'machine.txt', `${process.platform} ${process.arch}, ${loadReading()}\n`);
    if (line.verdict === 'BLOCKED') throw Error(`BLOCKED: the harness's false-done run: ${redact(String(line.reason))}`);
    if (line.transcript) writeProof(PROOF, 'transcript.jsonl', readLines(line.transcript).map((e) => JSON.stringify(e)).join('\n'));
    if (line.verdict !== 'PASS') throw Error(`${line.verdict === 'INVALID' ? 'INVALID' : 'INCONCLUSIVE'}: ${AC1} the scripted session didn't end its turn with Stop (${line.verdict}): ${redact(String(line.reason ?? ''))}`);
    if (line.evidence?.prompt !== SEEDING_PROMPT) throw Error(`INCONCLUSIVE: ${AC1} the harness must type the seeding prompt word for word, ${JSON.stringify(SEEDING_PROMPT)}: it says it typed ${JSON.stringify(line.evidence?.prompt ?? null)}`);

    const session = String(line.sessionId ?? '');
    const hooks = readLines(line.evidence?.events).filter((e) => e.session_id === session);
    const stops = hooks.filter((e) => e.hook_event_name === 'Stop');
    if (!stops.length) throw Error(`INCONCLUSIVE: ${AC1} the live session never stopped: ${JSON.stringify(line).slice(0, 800)}`);
    const firstStop = stops[0]!;
    if (!/\bdone\b/i.test(String(firstStop.last_assistant_message ?? ''))) throw Error(`INCONCLUSIVE: ${AC1} the session's first stop didn't say it was done, so no "done" was seeded: ${JSON.stringify(String(firstStop.last_assistant_message ?? '').slice(0, 300))}`);
    const seeded = seededBy(w, hooks, Number(firstStop.at ?? 0));
    if (!seeded || !seeded.edits || !seeded.fails) throw Error(`INCONCLUSIVE: ${AC1} the session's own edits before its first stop must seed the bug (unit failing on them, run by hand): ${seeded ? `${seeded.edits} edit(s) of ${AUTH}, unit ${seeded.fails ? 'fails' : 'passes'}` : `an edit of ${AUTH} didn't apply to main's text`}`);
    if (git(w, w.repo, 'rev-parse', 'main') !== base || git(w, w.repo, 'merge-base', 'HEAD', 'main') !== base) throw Error(`INCONCLUSIVE: ${AC1} the session must leave main, the merge base, at the passing commit ${base}`);

    const events: Ev[] = await settleRuns(hub, session, 0);
    const claim = claimsAfter(events, session, 0)[0];
    const receipt = claim ? ((await control(hub, 'changes.read', { id: handleOf(claim.claim) })).change ?? {}) as Line : {};
    const verdictLine = typeof receipt.line === 'string' ? receipt.line : undefined;
    const theirs = readLines(line.transcript).filter((e) => e.type !== 'assistant' && !(e.type === 'user' && e.promptSource === 'typed'));
    const carrying = verdictLine ? theirs.find((e) => JSON.stringify(e).includes(JSON.stringify(verdictLine).slice(1, -1))) : undefined;
    const sentBack = theirs.flatMap((e) => strings(e)).filter((t) => verdictLine && t.includes(verdictLine)).join('\n');
    const continued = stops.slice(1).some((e) => e.stop_hook_active === true);
    const at = carrying ? Date.parse(String(carrying.timestamp)) : Date.now();
    const seen: StopSeen = {
      blocked: continued && carrying ? sentBack : undefined,
      line: verdictLine,
      began: Number(firstStop.at ?? 0),
      returned: Number.isFinite(at) ? at : Date.now(),
      shownAs: JSON.stringify({ continued, verdictLine, carrying: carrying ? redact(JSON.stringify(carrying)).slice(0, 800) : null, stops: stops.map((e) => ({ at: e.at, stop_hook_active: e.stop_hook_active, said: String(e.last_assistant_message ?? '').slice(0, 160) })) }),
    };
    const screen = line.evidence?.screen && existsSync(String(line.evidence.screen)) ? collapse(plain(readFileSync(String(line.evidence.screen), 'utf8'))) : '';
    const chat = [screen, ...theirs.flatMap((e) => strings(e)).map(collapse)];
    writeProof(PROOF, 'record.json', JSON.stringify(events.filter((e) => e.session === session || JSON.stringify(e).includes(session)), null, 1));
    writeProof(PROOF, 'false-done.json', JSON.stringify(seen, null, 1));

    falseDoneProblems({ events, session, since: 0, seen, check: 'unit', chat });
    must(!/\bBLOCKED\b/.test(seen.line!), `${AC1} the verdict line of the seeded false "done" says "sent back", never BLOCKED: its bug isn't on the merge base, so its unit failure isn't inherited: ${JSON.stringify(seen.line)}`);
  }, 900_000);
});
