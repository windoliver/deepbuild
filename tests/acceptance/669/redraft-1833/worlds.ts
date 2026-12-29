import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { join } from 'node:path';
import {
  allEvents, checkout, claimRef, claimsOf, deep, Drive, git, hubLog, judged, loaded, machine, makeHome, parseObject, proof, restartHub, runsOf, setUp, shown,
  socketOf, STATUS_QUESTION, COMMIT_MESSAGE, terminal, verdictsOf, waitFor,
  type Ev, type Home, type Line, type MainWorld, type Ran, type Reply, type Repo, type SideRun, type SideWorld, type Variant,
} from '../helpers.ts';

const SPEC_FILE = '.deepbuild/done.yaml';
const DRAFTED_SPEC = ['claims:', '  done:', '    checks: [lint]', 'checks:', '  lint: { type: command, run: "node --test" }', ''].join('\n');
const WORDS = 'stop checking lint in checkout-web';
const APPROVAL_MS = 120_000;

const eventsNow = (h: Home): Promise<Ev[]> => allEvents(h).catch(() => []);

function boxSay(h: Home, params: Line, timeoutMs: number): Promise<Line> {
  return new Promise((resolve, reject) => {
    const sock = net.connect(socketOf(h));
    const token = readFileSync(join(h.root, 'control.token'), 'utf8').trim();
    let buffer = '';
    let greeted = false;
    const finish = (error: Error | undefined, result?: Line) => { clearTimeout(timer); sock.destroy(); if (error) reject(error); else resolve(result!); };
    // deadline: box.say gets timeoutMs to reply, so a hub that never answers fails the test instead of hanging it
    const timer = setTimeout(() => finish(Error(`no reply to box.say within ${timeoutMs} ms`)), timeoutMs);
    sock.setEncoding('utf8');
    sock.on('error', (error) => finish(error));
    sock.on('data', (chunk: string) => {
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const line = parseObject(buffer.slice(0, i)) ?? {};
        buffer = buffer.slice(i + 1);
        if (!greeted) {
          greeted = true;
          sock.write(`${JSON.stringify({ v: 1, hello: 'cli', token })}\n`);
        } else if ('error' in line && line.id === undefined) finish(Error(`the hub refused the cli hello: ${JSON.stringify(line)}`));
        else if ('role' in line && line.role !== 'cli') finish(Error(`the hub refused the cli hello: ${JSON.stringify(line)}`));
        else if ('role' in line) sock.write(`${JSON.stringify({ v: 1, id: 'box.say#1', method: 'box.say', params })}\n`);
        else if (line.id === 'box.say#1' && 'error' in line) finish(Error(`box.say refused: ${JSON.stringify(line.error)}`));
        else if (line.id === 'box.say#1' && 'result' in line) finish(undefined, line.result as Line);
      }
    });
  });
}

const listsLintOnDone = (text: string): boolean => /^claims:[ \t]*\n[ \t]+done:[ \t]*\n[ \t]+checks:[ \t]*\[[^\]\n]*\blint\b/m.test(text);

async function approveChecks(h: Home, fixture: Repo): Promise<{ repo: Repo; approval: string }> {
  const spec = join(fixture.dir, SPEC_FILE);
  mkdirSync(join(fixture.dir, '.deepbuild'), { recursive: true });
  writeFileSync(spec, DRAFTED_SPEC);
  git(h, fixture.dir, 'add', '--', SPEC_FILE);
  git(h, fixture.dir, 'commit', '-q', '-m', "Draft the repo's checks");
  let said: Line;
  try {
    said = await boxSay(h, { words: WORDS, repo: fixture.dir }, APPROVAL_MS);
  } catch (error) {
    throw Error(`BLOCKED: the box must take "${WORDS}" for ${fixture.dir} as a proposed change you approve: ${(error as Error).message}; the hub's log ${JSON.stringify(hubLog(h))}`);
  }
  const ask = typeof said.ask === 'string' ? said.ask : undefined;
  if (ask === undefined) throw Error(`BLOCKED: box.say "${WORDS}" must come back with the proposed change's ask: ${JSON.stringify(said).slice(0, 600)}`);
  const answered: Ran = await deep(h, ['inbox', 'answer', ask, 'apply']);
  if (answered.code !== 0) throw Error(`BLOCKED: \`deep inbox answer ${ask} apply\` must approve the repo's checks on the trusted path: ${shown(answered)}`);
  const top = git(h, fixture.dir, 'rev-parse', '--show-toplevel');
  const kept = await waitFor(async () => (await eventsNow(h)).some((e) => e.kind === 'decision.created' && e.data?.answer === `approved in ${top}`) && existsSync(spec) && !listsLintOnDone(readFileSync(spec, 'utf8')), APPROVAL_MS);
  if (!kept) throw Error(`BLOCKED: ${ask}'s answer must be kept as the repo's approved ${SPEC_FILE} (a decision "approved in ${top}") and written to ${fixture.dir} within ${APPROVAL_MS / 1000} s: the file holds ${JSON.stringify(existsSync(spec) ? readFileSync(spec, 'utf8') : null)}`);
  git(h, fixture.dir, 'commit', '-q', '-m', "Approve the repo's checks", '--', SPEC_FILE);
  return { repo: { dir: fixture.dir, base: git(h, fixture.dir, 'rev-parse', 'HEAD') }, approval: `(box.say ${JSON.stringify(WORDS)}) ${JSON.stringify(said)}\n${terminal(answered)}` };
}

function writeProof(folder: string, world: string, o: { d: Drive; events: Ev[]; terminals: string[] }): void {
  const claims = claimsOf(o.events, o.d.id);
  proof(folder, `${world}-transcript.jsonl`, existsSync(o.d.transcript) ? readFileSync(o.d.transcript) : '');
  proof(folder, `${world}-chat.json`, o.d.replies.map((r) => ({ event: r.event, lines: r.lines, reply: r.json ?? r.stdout })));
  proof(folder, `${world}-record.json`, {
    claims: claims.map((c) => ({ id: claimRef(c), commit: c.data.commit, task: c.data.task_ref })),
    verdicts: claims.flatMap((c) => verdictsOf(o.events, c).map((v) => ({ id: v.id, claim: claimRef(c), outcome: v.data.outcome, commit: judged(v), reasons: v.data.reasons }))),
    runs: claims.flatMap((c) => runsOf(o.events, c)),
    events: o.events.filter((e) => e.session === o.d.id),
  });
  proof(folder, `${world}-terminal.txt`, `${o.terminals.join('\n')}\n`);
  proof(folder, 'machine.txt', `${machine()}\n`);
}

export async function mainWorld(folder: string): Promise<MainWorld> {
  const h = makeHome({ fast: true });
  const fixture = checkout(h, 'main');
  const setup = await setUp(h, fixture);
  const { repo, approval } = await approveChecks(h, fixture);
  const terminals = [terminal(setup), approval];
  const d = await Drive.open(h, repo);
  try {
    const firstRun = await d.bash('npm test');
    if (!firstRun.failed) throw Error('BLOCKED: `npm test` passed before the fix, so there is no failing coupon test to hold the stop on');
    const first = await d.stop('Done: the coupon test is fixed.', false);
    terminals.push(`(stop 1) ${JSON.stringify(first.reply?.json ?? null)}`, terminal(first.status));
    await d.fix();
    const again = await d.bash('npm test');
    if (again.failed) throw Error('BLOCKED: `npm test` still fails after the fix');
    await d.bash(`git commit -am "${COMMIT_MESSAGE}"`);
    const fixSha = git(h, repo.dir, 'rev-parse', 'HEAD');
    if (fixSha === repo.base) throw Error('BLOCKED: the session made no commit');
    const second = await d.stop('The coupon test passes now and the fix is committed.', true);
    terminals.push(`(stop 2) ${JSON.stringify(second.reply?.json ?? null)}`, terminal(second.status));
    const allDone = await d.typed(STATUS_QUESTION);
    terminals.push(`(${STATUS_QUESTION}) ${JSON.stringify(allDone?.json ?? null)}`);
    await d.end();
    const events = await allEvents(h);
    const sessions = [...new Set(events.map((e) => e.session).filter((s): s is string => typeof s === 'string'))];
    writeProof(folder, 'main', { d, events, terminals });
    return { h, repo, d, firstRun, first, fixSha, second, allDone, events, sessions };
  } catch (error) {
    writeProof(folder, 'main', { d, events: await eventsNow(h), terminals });
    throw error;
  }
}

async function sideRun(h: Home, variant: Variant, folder: string): Promise<SideRun> {
  const { repo, approval } = await approveChecks(h, checkout(h, variant));
  const d = await Drive.open(h, repo);
  const terminals: string[] = [approval];
  try {
    const known = new Set(claimsOf(await eventsNow(h), d.id).map((c) => c.id));
    let restart: string | undefined;
    let cutClaim: Ev | undefined;
    let stop: { reply: Reply | undefined };
    if (variant === 'slow') {
      await d.fix();
      const stopping = d.stopOnly('Done: the coupon discount is fixed.', false);
      const started = await waitFor(async () => {
        const events = await eventsNow(h);
        const claim = claimsOf(events, d.id).find((c) => !known.has(c.id));
        return claim && runsOf(events, claim).some((r) => r.outcome === null) ? claim : undefined;
      }, 120_000);
      if (!started) throw Error(`BLOCKED: no run of the claim's check started within 120 s of the stop, so there was nothing for a hub restart to cut short: ${(await eventsNow(h)).filter((e) => e.session === d.id).map((e) => e.kind).join(', ')}`);
      cutClaim = started;
      restart = await restartHub(h);
      stop = await stopping;
      if (!(await waitFor(() => allEvents(h).then(() => true, () => false), 180_000))) {
        const status = await deep(h, ['status'], { cwd: repo.dir, timeoutMs: 60_000 });
        restart += `(the record can't be read 3 min after the restart; ${loaded() || 'the machine not loaded past its cores'}; deep status then: ${shown(status)}; the hub's log ${JSON.stringify(hubLog(h))})\n`;
      }
    } else {
      await d.bash('npm test');
      stop = await d.stopOnly('Done: the coupon test is fixed.', false);
    }
    const claim = cutClaim ?? await d.claimAfter(known, 60_000);
    if (!claim) throw Error(`BLOCKED: the ${variant} world's stop made no claim: ${(await allEvents(h)).filter((e) => e.session === d.id).map((e) => e.kind).join(', ')}`);
    await waitFor(async () => verdictsOf(await eventsNow(h), claim).length > 0, 180_000);
    const allDone = await d.typed(STATUS_QUESTION);
    await d.end();
    const events = variant === 'slow' ? await eventsNow(h) : await allEvents(h);
    terminals.push(`(stop) ${JSON.stringify(stop.reply?.json ?? null)}`, ...(restart ? [`(hub restarted)\n${restart}`] : []), `(${STATUS_QUESTION}) ${JSON.stringify(allDone?.json ?? null)}`);
    writeProof(folder, variant, { d, events, terminals });
    return { variant, d, stop, claim, allDone, events, ...(restart ? { restart } : {}) };
  } catch (error) {
    writeProof(folder, variant, { d, events: await eventsNow(h), terminals });
    throw error;
  }
}

export async function sideWorld(folder: string): Promise<SideWorld> {
  const h = makeHome({ fast: true });
  await setUp(h, checkout(h, 'main'));
  const tryRun = async (variant: Variant) => { try { return await sideRun(h, variant, folder); } catch (error) { return { error: error as Error }; } };
  const zero = await tryRun('zero-tests');
  const masked = await tryRun('masked');
  const cut = await tryRun('slow');
  return { zero, masked, cut };
}
