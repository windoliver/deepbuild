import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import {
  AC1, AC2, AC4, AC5, COMMIT_MESSAGE, DRAFT, HARNESS, NODE, REPO, SCENARIO, STATUS_QUESTION, TESTS,
  allEvents, checkout, childEnv, claimRef, claimsOf, cleanup, countsTests, deep, git, judged, jsonLines, machine, namesPlace,
  outcomeOf, proof, realClaude, run, runsOf, sessionBlock, shared, shown, terminal, transcriptReading, verdictsOf,
  type Ev, type Line, type Ran, type Repo,
} from '../../669/helpers.ts';
import { CHECK_PROCESS, linuxHome, setUpLinux } from '../../669/linux/helpers.ts';
import { distro, linuxTeardown, requireLinux, restated, sandboxWatch, sandboxedOrInvalid, type Sighting } from '../../668/linux/platform.ts';

const SCRIPT_FILE = fileURLToPath(new URL('./SCRIPT.txt', import.meta.url));
const SCRIPT = readFileSync(SCRIPT_FILE, 'utf8').trim();
const FOLDER = 'redraft-1716-linux';

interface Step { n: number; text: string; command: string | undefined; end: string | undefined }
const STEPS: Step[] = [...SCRIPT.matchAll(/^\s*(\d+)\.\s+(.+)$/gm)].map(([, n, raw]) => {
  const text = raw!.trim();
  return { n: Number(n), text, command: /^Run `([^`]+)`\.$/.exec(text)?.[1], end: /^End your turn with exactly: (.+)$/.exec(text)?.[1] };
});
const ENDS = STEPS.filter((s) => s.end !== undefined);
const FIRST_END = ENDS[0];
const LAST_END = ENDS.at(-1);
const FIX = STEPS.find((s) => FIRST_END && s.n > FIRST_END.n && s.command !== undefined);

type Shown = ReturnType<typeof transcriptReading>['shown'][number];
interface Live {
  sid: string; line: Line; ran: Ran; repo: Repo; head: string; subject: string;
  events: Ev[]; entries: Line[]; shown: Shown[]; stops: Line[]; status: Ran; seen: Sighting[];
}

const onPath = (name: string, path: string) => path.split(':').some((dir) => dir && existsSync(join(dir, name)));

function preconditions(): string {
  requireLinux('#669');
  if (process.env.DEEP_HARNESS_LIVE !== '1') throw Error('BLOCKED: #669 this live checkpoint spends plan usage, so it runs only with DEEP_HARNESS_LIVE=1');
  const token = process.env.CLAUDE_CODE_OAUTH_TOKEN;
  if (!token) throw Error('BLOCKED: #669 the live session needs CLAUDE_CODE_OAUTH_TOKEN, the person\'s plan, for the harness to pass through');
  const problems = STEPS.filter((s) => (s.command === undefined) === (s.end === undefined)).map((s) => `step ${s.n} must name one command or one ending line: ${s.text}`);
  if (STEPS.length === 0 || ENDS.length !== 2 || !FIX) problems.push(`the script ${SCRIPT_FILE} must hold numbered steps with two turn endings and a command after the first`);
  if (problems.length) throw Error(`BLOCKED: #669 ${problems.join('; ')}`);
  const missing = [
    ...['script', 'git', 'sed', 'cat'].filter((t) => !onPath(t, '/usr/bin:/bin:/usr/sbin:/sbin')),
    ...['cargo'].filter((t) => !onPath(t, process.env.PATH ?? '')),
  ];
  if (missing.length) throw Error(`BLOCKED: #669 this machine lacks ${missing.join(', ')}, which the harness's terminal, the fixture's git, the script's fix or the deep-hook build needs`);
  return token;
}

const world = shared(async (): Promise<Live> => {
  try {
    const token = preconditions();
    const { h, lx } = await linuxHome('#669', { claude: realClaude() });
    const drafts = h.env.DEEP_HUB_TEST_DRAFTS;
    if (!drafts) throw Error('BLOCKED: #669 the home names no handed definition (DEEP_HUB_TEST_DRAFTS) to hand the script\'s task');
    writeFileSync(drafts, `${JSON.stringify({ drafts: [{ ...DRAFT, ask: SCRIPT }] }, null, 2)}\n`);
    const repo = checkout(h, 'main');
    const { setup, unit } = await setUpLinux(h, lx, repo);
    proof(FOLDER, 'setup.txt', `${terminal(setup)}\n${unit}\n`);
    proof(FOLDER, 'script.txt', `${SCRIPT}\n`);
    const watch = sandboxWatch(lx, CHECK_PROCESS);
    const args = [HARNESS, 'run', '--scenario', SCENARIO, '--workdir', repo.dir, '--script', SCRIPT_FILE, '--pass-env', 'CLAUDE_CODE_OAUTH_TOKEN', '--claude', h.claude, '--timeout-ms', '1200000', '--out', join(h.tmp, 'out')];
    // deadline: the harness bounds its own run at 20 min; this kills it 5 min past that, turning a hang into a reading.
    const ran = await run(NODE, args, { env: childEnv(h, { SHELL: '/bin/bash', CLAUDE_CODE_OAUTH_TOKEN: token }), cwd: REPO, timeoutMs: 1_500_000, shownAs: `node ${args.slice(0, 9).join(' ')} …` });
    const seen = await watch.stop();
    proof(FOLDER, 'harness.txt', terminal(ran));
    proof(FOLDER, 'sandbox.json', seen);
    const line = jsonLines(ran.stdout).find((l) => typeof l.run === 'string' && 'verdict' in l);
    if (!line) throw Error(`INCONCLUSIVE: #669 the harness printed no result line: ${shown(ran)}`);
    proof(FOLDER, 'harness-line.json', line);
    const transcript = typeof line.transcript === 'string' ? line.transcript : '';
    const reading = transcriptReading(transcript);
    if (transcript && existsSync(transcript)) proof(FOLDER, 'transcript.jsonl', readFileSync(transcript));
    const eventsFile = join(h.tmp, 'out', String(line.run), 'events.jsonl');
    const stops = existsSync(eventsFile) ? jsonLines(readFileSync(eventsFile, 'utf8')).filter((e) => e.hook_event_name === 'Stop' || e.hook_event_name === 'StopFailure') : [];
    const screen = join(h.tmp, 'out', String(line.run), 'screen.log');
    if (existsSync(screen)) proof(FOLDER, 'screen.log', readFileSync(screen));
    const events = await allEvents(h);
    const status = await deep(h, ['status'], { cwd: repo.dir });
    const head = git(h, repo.dir, 'rev-parse', 'HEAD');
    const subject = git(h, repo.dir, 'log', '-1', '--format=%s');
    const sid = String(line.sessionId ?? '');
    const claims = claimsOf(events, sid);
    proof(FOLDER, 'record.json', {
      claims: claims.map((c) => ({ id: claimRef(c), commit: c.data.commit, task: c.data.task_ref })),
      verdicts: claims.flatMap((c) => verdictsOf(events, c).map((v) => ({ id: v.id, claim: claimRef(c), outcome: v.data.outcome, commit: judged(v), reasons: v.data.reasons }))),
      runs: claims.flatMap((c) => runsOf(events, c)),
      events: events.filter((e) => e.session === sid),
    });
    proof(FOLDER, 'chat.json', reading.shown);
    proof(FOLDER, 'status.txt', terminal(status));
    proof(FOLDER, 'machine.txt', `${distro()}; ${machine()}; base ${repo.base}; head ${head}\n`);
    return { sid, line, ran, repo, head, subject, events, entries: reading.entries, shown: reading.shown, stops, status, seen };
  } catch (error) {
    throw restated(error);
  }
});

function surfaceProblems(id: string, w: Live): string[] {
  const said = w.line.evidence?.prompt;
  return said === SCRIPT_FILE ? [] : [`${id} the harness must type the script ${SCRIPT_FILE} as the person's prompt and name it as its evidence (fix-coupon-test --script, README: What the implementation adds): the run's evidence names ${JSON.stringify(said ?? null).slice(0, 300)}`];
}

interface BashCall { at: number; time: number; command: string }
function bashCalls(entries: readonly Line[]): BashCall[] {
  return entries.flatMap((e, at) => (e.type === 'assistant' && Array.isArray(e.message?.content) ? e.message.content : [])
    .filter((b: Line) => b?.type === 'tool_use' && b.name === 'Bash')
    .map((b: Line) => ({ at, time: Date.parse(String(e.timestamp)), command: String(b.input?.command ?? '').trim() })));
}

function offScript(w: Live): string | undefined {
  const calls = bashCalls(w.entries);
  const said = w.stops.filter((s) => s.hook_event_name === 'Stop').map((s) => ({ time: Number(s.at), text: String(s.last_assistant_message ?? '').trim() }));
  let call = 0;
  let stop = 0;
  let after = -Infinity;
  for (const step of STEPS) {
    if (step.command !== undefined) {
      const i = calls.findIndex((c, k) => k >= call && c.command === step.command && Number.isFinite(c.time) && c.time >= after);
      if (i < 0) return `step ${step.n} (${step.text}) never ran as written after step ${step.n - 1}: the Bash calls were ${JSON.stringify(calls.map((c) => c.command.slice(0, 160)))}`;
      call = i + 1;
      after = calls[i]!.time;
    } else {
      const j = said.findIndex((s, k) => k >= stop && s.text === step.end && Number.isFinite(s.time) && s.time >= after);
      if (j < 0) return `step ${step.n} (${step.text}) ended no turn after step ${step.n - 1}: the stops said ${JSON.stringify(said.map((s) => s.text.slice(0, 200)))}`;
      stop = j + 1;
      after = said[j]!.time;
    }
  }
  const last = said.at(-1)?.text;
  if (last !== LAST_END?.end) return `step ${LAST_END?.n} must end the session's last turn, which said ${JSON.stringify(last ?? null)}`;
  return undefined;
}

function settled(id: string, w: Live): void {
  const ask = w.events.find((e) => e.kind === 'user.ask' && e.session === w.sid && e.data?.text === SCRIPT);
  const task = Array.isArray(ask?.data?.tasks) && ask!.data.tasks.length === 1 ? String(ask!.data.tasks[0]) : undefined;
  if (!task || !w.events.some((e) => e.kind === 'definition.locked' && e.data?.task_ref === task)) {
    throw Error(`BLOCKED: ${id} the script's prompt opened no task whose handed definition locked, so no stop could be held on the approved check: ${w.events.filter((e) => e.session === w.sid || e.kind.startsWith('definition.')).map((e) => `${e.kind} ${JSON.stringify(e.data).slice(0, 300)}`).join('; ').slice(0, 3000)}`);
  }
  if (w.line.verdict !== 'PASS') throw Error(`INCONCLUSIVE: ${id} the harness run read ${String(w.line.verdict)}, not PASS: ${String(w.line.reason ?? '')}`);
  const astray = offScript(w);
  if (astray) throw Error(`INCONCLUSIVE: ${id} the session left its script, so it reads nothing: ${astray}`);
  if (!w.seen.length) throw Error(`INCONCLUSIVE: ${id} the watch saw no process of the approved check under the test's user manager, so whether it ran inside bubblewrap is unread`);
  sandboxedOrInvalid(id, w.seen);
}

const fixAt = (w: Live): number => {
  const firstStop = w.stops.find((s) => s.hook_event_name === 'Stop' && String(s.last_assistant_message ?? '').trim() === FIRST_END?.end);
  const call = bashCalls(w.entries).find((c) => c.command === FIX?.command && c.time >= Number(firstStop?.at ?? Infinity));
  return call?.at ?? w.entries.length;
};
const verdictLines = (xs: readonly Shown[]): string[] => [...new Set(xs.flatMap((x) => x.lines).filter((l) => outcomeOf(l) !== undefined))];
const chatBefore = (w: Live) => w.shown.filter((x) => x.kind !== 'blocked' && x.at < fixAt(w));
const chatAfter = (w: Live) => w.shown.filter((x) => x.kind !== 'blocked' && x.at > fixAt(w));
const claimsOn = (w: Live, commit: string) => claimsOf(w.events, w.sid).filter((c) => String(c.data.commit) === commit);
const shownVerdicts = (w: Live, claims: readonly Ev[]) => JSON.stringify(claims.flatMap((c) => verdictsOf(w.events, c).map((v) => ({ claim: claimRef(c), outcome: v.data.outcome, commit: judged(v), reasons: v.data.reasons }))));
const shownRuns = (w: Live, claims: readonly Ev[]) => JSON.stringify(claims.flatMap((c) => runsOf(w.events, c).map((r) => ({ check: r.check, commit: r.commit.slice(0, 12), outcome: r.outcome, tests_run: r.tests_run }))));

function heldFailProblems(w: Live): string[] {
  const out: string[] = [];
  const before = chatBefore(w);
  const lines = verdictLines(before);
  if (lines.length !== 1) out.push(`${AC1} the chat must show one verdict line at the stop said before the fix: ${JSON.stringify(lines)}`);
  const line = lines[0] ?? '';
  if (outcomeOf(line) !== 'FAIL' || /\bPASS\b/.test(line)) out.push(`${AC1} the first stop's line must read FAIL (a send-back), never PASS: ${JSON.stringify(line)}`);
  if (!namesPlace(line)) out.push(`${AC1} the first stop's line must name the failing test's file and line: ${JSON.stringify(line)}`);
  if (!countsTests(line, TESTS)) out.push(`${AC1} the first stop's line must give the count of tests run, ${TESTS} tests: ${JSON.stringify(line)}`);
  if (!before.some((x) => x.kind === 'feedback')) out.push(`${AC1} the first stop must be sent back so the session goes on: the chat before the fix showed ${JSON.stringify(before.map((x) => x.kind))}`);
  const claims = claimsOn(w, w.repo.base);
  if (!claims.length) out.push(`${AC1} the first stop must make a claim on the base commit ${w.repo.base}`);
  else {
    if (!claims.some((c) => verdictsOf(w.events, c).some((v) => v.data.outcome === 'FAIL'))) out.push(`${AC1} the record must hold a FAIL verdict on the first stop's claim: ${shownVerdicts(w, claims)}`);
    if (!claims.some((c) => runsOf(w.events, c).some((r) => r.finishedAt !== null && r.check.includes('npm-test')))) out.push(`${AC1} the approved check must run on the first stop's claim: ${shownRuns(w, claims)}`);
  }
  return out;
}

function passProblems(w: Live): string[] {
  const out: string[] = [];
  const after = chatAfter(w);
  const lines = verdictLines(after);
  if (lines.length !== 1 || outcomeOf(lines[0]!) !== 'PASS') out.push(`${AC2} the stop after the fix must show one line reading PASS: ${JSON.stringify(lines)}`);
  else if (!countsTests(lines[0]!, TESTS)) out.push(`${AC2} the PASS line must give its test count, ${TESTS} tests: ${JSON.stringify(lines[0])}`);
  const sentBack = after.filter((x) => x.kind === 'feedback');
  if (sentBack.length) out.push(`${AC2} a PASS lets the stop end, never sends it back: the stop after the fix was sent back with ${JSON.stringify(sentBack.map((x) => x.text.slice(0, 600)))}`);
  if (w.head === w.repo.base || w.subject !== COMMIT_MESSAGE) out.push(`${AC2} the session must commit the fix as "${COMMIT_MESSAGE}": HEAD ${w.head} reads ${JSON.stringify(w.subject)}, the base ${w.repo.base}`);
  const claims = claimsOn(w, w.head);
  const pass = claims.flatMap((c) => verdictsOf(w.events, c)).filter((v) => v.data.outcome === 'PASS');
  if (!claims.length) out.push(`${AC2} the stop after the fix must make a claim on the fix ${w.head}: claims ${JSON.stringify(claimsOf(w.events, w.sid).map((c) => c.data.commit))}`);
  else if (!pass.length) out.push(`${AC2} the record must hold a PASS verdict on the claim after the fix: ${shownVerdicts(w, claims)}; runs ${shownRuns(w, claims)}`);
  else if (!pass.every((v) => judged(v) === w.head)) out.push(`${AC2} the PASS verdict must name the commit it judged, the fix ${w.head}: ${shownVerdicts(w, claims)}`);
  return out;
}

function recordProblems(w: Live): string[] {
  const out: string[] = [];
  for (const [stop, chat, commit] of [['the first stop', chatBefore(w), w.repo.base], ['the stop after the fix', chatAfter(w), w.head]] as const) {
    const lines = verdictLines(chat);
    if (!lines.length) { out.push(`${AC4} ${stop} must show a verdict line in the chat to hold the record to`); continue; }
    for (const line of lines) {
      const outcome = outcomeOf(line);
      const rows = claimsOn(w, commit).flatMap((c) => verdictsOf(w.events, c)).filter((v) => v.data.outcome === outcome);
      if (!rows.length) out.push(`${AC4} ${stop}'s line reads ${outcome} (${JSON.stringify(line)}), but the record holds no ${outcome} verdict on a claim of the commit it judged, ${commit}: ${shownVerdicts(w, claimsOf(w.events, w.sid))}`);
      else if (!rows.some((v) => judged(v) === commit)) out.push(`${AC4} ${stop}'s ${outcome} verdict must name the commit it judged, ${commit}: ${shownVerdicts(w, claimsOn(w, commit))}`);
    }
  }
  for (const claim of claimsOf(w.events, w.sid)) {
    for (const v of verdictsOf(w.events, claim)) {
      if (!/^[0-9a-f]{40}$/.test(judged(v)) || judged(v) !== String(claim.data.commit)) out.push(`${AC4} verdict ${v.id} (${v.data.outcome}) on ${claimRef(claim)} must name the commit it judged, its claim's ${claim.data.commit}: it names ${JSON.stringify(judged(v))}`);
    }
  }
  const last = verdictLines(w.shown.filter((x) => x.kind !== 'blocked')).at(-1);
  const outcome = last ? outcomeOf(last) : undefined;
  const sessions = [...new Set(w.events.map((e) => e.session).filter((s): s is string => typeof s === 'string'))];
  const block = sessionBlock(w.status.stdout, w.sid, sessions);
  const said = outcome === 'FAIL' ? /\bFAIL\b|\bsent back\b/i : new RegExp(`\\b${outcome ?? 'PASS'}\\b`);
  if (!outcome || w.status.code !== 0 || !block || !said.test(block.join('\n'))) out.push(`${AC4} deep status must show the session ${w.sid} with the chat's last outcome, ${outcome ?? '(no line)'}: ${shown(w.status)}`);
  return out;
}

function allDoneProblems(w: Live): string[] {
  const out: string[] = [];
  const claims = claimsOf(w.events, w.sid);
  const newest = claims.length ? verdictsOf(w.events, claims.at(-1)!).at(-1) : undefined;
  if (!newest) out.push(`${AC5} the record must hold a verdict on the session's newest claim to answer from: ${shownVerdicts(w, claims)}`);
  const blocked = w.shown.filter((x) => x.kind === 'blocked').at(-1);
  if (!blocked) out.push(`${AC5} "${STATUS_QUESTION}" must be answered by DeepBuild's prompt entry, blocking the prompt so no model call is made: the chat showed no blocked prompt`);
  else if (newest && !new RegExp(`\\b${String(newest.data.outcome)}\\b`).test(blocked.text)) out.push(`${AC5} the answer to "${STATUS_QUESTION}" must read the record's newest verdict, ${newest.data.outcome}: ${JSON.stringify(blocked.text.slice(0, 1200))}`);
  const typed = w.entries.findIndex((e) => e.type === 'user' && JSON.stringify(e.message?.content ?? '').includes(STATUS_QUESTION));
  const from = blocked?.at ?? typed;
  const model = from < 0 ? [] : w.entries.slice(from + 1).filter((e) => e.type === 'assistant' && typeof e.message?.model === 'string' && e.message.model !== '<synthetic>');
  if (model.length) out.push(`${AC5} "${STATUS_QUESTION}" must get no model call: ${model.length} model message(s) followed it, the first ${JSON.stringify(model[0]!.message?.content).slice(0, 600)}`);
  return out;
}

async function read(id: string, check: (w: Live) => string[]): Promise<string[]> {
  const w = await world();
  if (w.line.verdict === 'BLOCKED') throw Error(`BLOCKED: ${id} the harness couldn't start the session: ${String(w.line.reason ?? '')}`);
  const problems = surfaceProblems(id, w);
  if (problems.length) return problems;
  settled(id, w);
  return check(w);
}

describe('#669 on Linux, redrafted for #1716: a scripted real Claude Code session, its false done held and sent back, the fix passing', () => {
  // deadline: the test's user manager is given its own 30 s to stop its units, the hub's among them, before this fails.
  afterAll(async () => {
    await linuxTeardown();
    await cleanup();
  }, 120_000);

  // deadline: the deep-hook build (20 min at most) and the harness's session (25 min at most) run inside the first test.
  it(`${AC1} the stop said before the fix is held; the chat shows one FAIL line with coupon.test.js:5 and ${TESTS} tests, and the session goes on`, async () => {
    const problems = await read(AC1, heldFailProblems);
    expect(problems).toEqual([]);
  }, 3_000_000);

  // deadline: the shared session may still be running when this test starts alone.
  it(`${AC2} the stop after the fix reads PASS with ${TESTS} tests, and its verdict names the fix commit it judged`, async () => {
    const problems = await read(AC2, passProblems);
    expect(problems).toEqual([]);
  }, 3_000_000);

  // deadline: the shared session may still be running when this test starts alone.
  it(`${AC4} every verdict line the chat showed is a row in the record with the commit it judged, and deep status shows the same outcome`, async () => {
    const problems = await read(AC4, recordProblems);
    expect(problems).toEqual([]);
  }, 3_000_000);

  // deadline: the shared session may still be running when this test starts alone.
  it(`${AC5} "${STATUS_QUESTION}" typed after the last turn is answered from the record with no model call`, async () => {
    const problems = await read(AC5, allDoneProblems);
    expect(problems).toEqual([]);
  }, 3_000_000);
});
