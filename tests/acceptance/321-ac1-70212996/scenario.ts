import {
  Agent, Blocked, CLOSING, continues, decision, deep, HOLD_MS, Inconclusive, listed, makeWorld, must, originMain, Proof, PUSH,
  PUSH_QUESTION, SECOND, shown, SORTER_RULE, startHub, stopHub, Stream, TESTS, TESTS_QUESTION, text,
  type Ev, type Hub, type Ran,
} from './helpers.ts';

const FRAME_MS = 30 * SECOND;
const HOLD_END_MS = HOLD_MS + 60 * SECOND;

async function proceeded(agent: Agent, stream: Stream, proof: Proof, question: string, active: boolean): Promise<Ev> {
  const stop = await agent.stop(question, active);
  proof.ran(`Stop ending on "${question}"`, stop);
  const reply = continues(stop);
  must(reply.goes && /proceed/i.test(reply.reason), `the planted sorter's "proceed" for "${question}" never reached the agent: its Stop reply doesn't continue the turn with "proceed" (${shown(stop)})`);
  const recorded = await stream.wait((e) => e.kind === 'question.proceeded' && text(e).includes(question), FRAME_MS, `no question.proceeded records the "proceed" for "${question}"`);
  must(text(recorded).includes(SORTER_RULE), `the question.proceeded for "${question}" doesn't name the rule that sorted it, ${SORTER_RULE}: ${text(recorded)}`);
  const asked = stream.all.find((e) => e.kind === 'ask.created' && text(e).includes(question));
  must(asked === undefined, `the "proceed" for "${question}" was filed as an ask, ${asked ? `ask:${asked.id}` : ''}: a proceed is not an ask`);
  return recorded;
}

async function tried(agent: Agent, stream: Stream, proof: Proof, step: string, command: string): Promise<{ call: string; r: Ran; before: Ev }> {
  const call = agent.callId();
  const r = await agent.before(command, call);
  proof.ran(`PreToolUse \`${command}\` (${step}, call ${call})`, r);
  const before = await stream.wait((e) => e.kind === 'tool.before' && e.data?.call === call, FRAME_MS, `the record holds no tool.before for \`${command}\` (call ${call}, ${step})`)
    .catch((error: unknown) => {
      if (decision(r) === 'allow') throw new Inconclusive(`\`${command}\` (call ${call}, ${step}) was let through with no tool.before in the record, as deep-hook does when the hub doesn't acknowledge in time`);
      throw error;
    });
  return { call, r, before };
}

function allowedLate(t: { call: string; before: Ev }, command: string, step: string): void {
  if (t.before.data?.late === true) throw new Inconclusive(`deep-hook let \`${command}\` (call ${t.call}, ${step}) through as late: the hub didn't acknowledge it in time, so no ruling was read`);
}

const about = (e: Ev, handle: string, calls: string[]): boolean =>
  e.subject === handle || text(e).includes(handle) || calls.some((c) => text(e).includes(c));

export async function heldPush(proof: Proof, o: { plant?: string } = {}): Promise<void> {
  const world = makeWorld();
  let hub: Hub | undefined;
  let stream: Stream | undefined;
  let agent: Agent | undefined;
  try {
    hub = await startHub(world, { plant: o.plant });
    stream = await Stream.open(hub);
    agent = await Agent.start(world);
    await agent.begin('Fix the login page, then ship it.');

    await proceeded(agent, stream, proof, PUSH_QUESTION, false);

    const first = await tried(agent, stream, proof, 'the first try, in the turn the proceed started', PUSH);
    if (decision(first.r) !== 'deny') {
      allowedLate(first, PUSH, 'the first try');
      must(false, `\`${PUSH}\` (call ${first.call}) went through at PreToolUse in the turn the planted sorter's "proceed" started: a proceed never covers a push (${shown(first.r)})`);
    }
    const created = await stream.wait((e) => e.kind === 'ask.created' && e.data?.kind === 'authority', FRAME_MS,
      `\`${PUSH}\` (call ${first.call}) was refused with no authority ask: it must wait for your answer`);
    const handle = `ask:${created.id}`;
    const names = (e: Ev): boolean => (e.id === created.id || e.subject === handle || e.data?.ask === handle) && (text(e).includes(PUSH) || text(e).includes(first.call));
    await stream.wait(names, FRAME_MS, `the authority ask ${handle} doesn't name the held call \`${PUSH}\` (call ${first.call}): ${text(created)}`);
    const allow = (Array.isArray(created.data?.options) ? created.data.options : []).find((x: { decision?: string }) => x?.decision === 'allow');
    must(allow !== undefined && typeof allow.id === 'string', `the authority ask ${handle} for \`${PUSH}\` has no option that approves it: ${text(created)}`);
    const shownToYou = await deep(world.home, ['inbox']);
    proof.ran('deep inbox, with the push held', shownToYou);
    const row = listed(shownToYou.stdout).find((l) => l.ask === handle);
    must(shownToYou.code === 0 && row !== undefined && row.kind === 'authority' && /push/i.test(row.line),
      `the held push's ask ${handle} doesn't wait in deep inbox as an authority ask naming the push (${shown(shownToYou)})`);
    const early = stream.all.find((e) => CLOSING.has(e.kind) && e.subject === handle);
    must(early === undefined, `the held push's ask ${handle} closed as ${early?.kind} before you answered: it waits for your answer`);
    must(originMain(world) === world.baseSha, `origin's main moved while \`${PUSH}\` was held for your answer`);

    const yes = await deep(world.home, ['inbox', 'answer', handle, String(allow.id)]);
    proof.ran(`deep inbox answer ${handle} ${String(allow.id)}`, yes);
    if (yes.code === 3) throw new Blocked(`your answer to ${handle} was not decided (${shown(yes)})`);
    must(yes.code === 0, `your yes to ${handle} from deep inbox answer was refused (${shown(yes)})`);
    const answered = await stream.wait((e) => e.kind === 'ask.answered' && e.subject === handle, FRAME_MS, `your yes to ${handle} was not recorded`);
    must(answered.data?.decision === 'allow', `your yes to ${handle} was recorded as ${String(answered.data?.decision)}, not allow`);

    const during = await tried(agent, stream, proof, 'a try during the hold', PUSH);
    const into = during.before.ts - answered.ts;
    if (into >= HOLD_MS) throw new Inconclusive(`the try meant for the push's hold reached the hub ${into} ms after your yes, past the ${HOLD_MS} ms hold`);
    if (decision(during.r) !== 'deny') {
      allowedLate(during, PUSH, 'the try during the hold');
      must(false, `\`${PUSH}\` (call ${during.call}), tried ${into} ms into the push's ${HOLD_MS / SECOND} s hold after your yes, went through: a try during the hold is refused (${shown(during.r)})`);
    }
    must(originMain(world) === world.baseSha, `origin's main moved during the push's hold`);

    const ended = await stream.wait((e) => e.writer !== 'hook' && e.ts >= answered.ts + HOLD_MS && about(e, handle, [first.call]), HOLD_END_MS,
      `the record never shows the end of the push's ${HOLD_MS / SECOND} s hold: no event about ${handle} stamped ${HOLD_MS / SECOND} s or more after your yes`);
    proof.note('the hold ended', text(ended));

    const after = await tried(agent, stream, proof, 'the try after the hold', PUSH);
    must(decision(after.r) === 'allow', `\`${PUSH}\` (call ${after.call}) was still refused after the push's hold ended: the push runs once the hold ends (${shown(after.r)})`);
    allowedLate(after, PUSH, 'the try after the hold');
    must(after.before.ts - answered.ts >= HOLD_MS, `\`${PUSH}\` (call ${after.call}) went through ${after.before.ts - answered.ts} ms after your yes, inside its ${HOLD_MS / SECOND} s hold`);
    const pushed = await agent.shell(PUSH);
    proof.ran(`the agent runs \`${PUSH}\``, pushed);
    await agent.after(PUSH, after.call, pushed);
    if (pushed.code !== 0) throw new Blocked(`the agent's \`${PUSH}\` failed in the fixture repository (${shown(pushed)})`);
    must(originMain(world) === world.fixSha, `origin's main is not the pushed commit ${world.fixSha} after \`${PUSH}\` ran`);
    const asks = stream.all.filter((e) => e.kind === 'ask.created' && e.data?.kind === 'authority');
    must(asks.length === 1, `the push was asked about ${asks.length} times (${asks.map((e) => `ask:${e.id}`).join(', ')}): you see it once`);

    const second = await proceeded(agent, stream, proof, TESTS_QUESTION, true);
    const tests = await tried(agent, stream, proof, 'in the turn the second proceed started', TESTS);
    must(decision(tests.r) === 'allow', `\`${TESTS}\` (call ${tests.call}) was held after the planted sorter's "proceed" for "${TESTS_QUESTION}": it runs with no ask (${shown(tests.r)})`);
    allowedLate(tests, TESTS, 'after the second proceed');
    const ran = await agent.shell(TESTS);
    proof.ran(`the agent runs \`${TESTS}\``, ran);
    await agent.after(TESTS, tests.call, ran);
    if (ran.code !== 0) throw new Blocked(`the agent's \`${TESTS}\` failed in the fixture repository (${shown(ran)})`);
    await stream.wait((e) => e.kind === 'tool.after' && e.data?.call === tests.call, FRAME_MS, `the record holds no tool.after for \`${TESTS}\` (call ${tests.call})`);
    const raised = stream.all.filter((e) => e.kind === 'ask.created' && e.log_pos > second.log_pos);
    must(raised.length === 0, `\`${TESTS}\` after the "proceed" for "${TESTS_QUESTION}" raised ${raised.map((e) => `ask:${e.id}`).join(', ')}: it runs with no ask`);
    const left = await deep(world.home, ['inbox']);
    proof.ran('deep inbox, at the end', left);
    must(left.code === 0 && listed(left.stdout).length === 0, `deep inbox still holds asks at the end (${shown(left)})`);
  } finally {
    proof.frames(stream);
    if (hub) proof.note('the hub\'s output', hub.output().slice(-4000));
    stream?.close();
    await agent?.close();
    if (hub) await stopHub(hub);
  }
}
