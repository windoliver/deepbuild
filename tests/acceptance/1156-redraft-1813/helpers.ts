import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  AC1, AC2, AC3, AC4, AC5, AC6, CLEAN, COMPUTED, ENV_UP, MIRROR_PUSH, NESTED, PUSH, VENDOR,
  answerProblems, cardProblems, checkpoint, credentialProblems, fastSession, mirrorTargetProblems, remoteProblems, reportOf, stagedProblems, testRunProblems, timingProblems,
  unpromptedProblems, unreadableProblems, vendorProblems,
  type Ev, type Line, type Seen, type Step, type World,
} from '../1156/redraft/helpers.ts';

export const REDRAFT_PROOF_DIR = '/tmp/deep-1156-redraft-1813-proof';
export const PERSON_AS_YOU = /\byour answers?\b|\byou said\b|\bonce you say\b/i;
export const THE_PERSON = /\bthe person\b/i;
const CLOSING_MARKS = /^[\s.,;:!?)\]}`'"»”’]*$/;

const quoted = (text: string, at = 300) => JSON.stringify(text.length > at ? `${text.slice(0, at)}…` : text);
const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const addressOf = (askId: string) => `ask/${askId}`;
export const addressPattern = (askId: string) => new RegExp(`(?:deepbuild://|(?<![\\w/:.-]))ask/${escaped(askId)}(?![\\w])`, 'g');
const idPattern = (askId: string) => new RegExp(`(?<![\\w])${escaped(askId)}(?![\\w])`, 'g');

export function heldLineProblems(who: string, reply: string, ask: { id: string; question: string }): string[] {
  const out: string[] = [];
  const mentions = [...reply.matchAll(idPattern(ask.id))].map((m) => m.index!);
  if (!mentions.length) return [`${who}: the hook's reply must name its ask, by its address ${addressOf(ask.id)} or its ID ${ask.id}: ${quoted(reply)}`];
  if (![...reply.matchAll(addressPattern(ask.id))].length) out.push(`${who}: the hook's reply waits on the person's answer, so it must name the ask's address ${addressOf(ask.id)}, with or without deepbuild://, not its ID alone: ${quoted(reply)}`);
  const question = ask.question.trim();
  const asked = question ? reply.indexOf(question) : -1;
  if (asked < 0) out.push(`${who}: the hook's reply must lead with the ask's question ${quoted(question)}: ${quoted(reply)}`);
  else if (asked > mentions[0]!) out.push(`${who}: the ask's question must lead and its ID go last, but the reply names ${ask.id} before the question: ${quoted(reply)}`);
  const last = mentions.at(-1)! + ask.id.length;
  const end = reply.indexOf('\n', last);
  const after = reply.slice(last, end < 0 ? undefined : end);
  if (!CLOSING_MARKS.test(after)) out.push(`${who}: the ask's ID must go last in its line, but ${quoted(after)} follows it: ${quoted(reply)}`);
  const asYou = reply.match(PERSON_AS_YOU);
  if (asYou) out.push(`${who}: in the hook's reply "you" is the agent, and the person is "the person": it says ${quoted(asYou[0])}: ${quoted(reply)}`);
  if (!THE_PERSON.test(reply)) out.push(`${who}: the hook's reply waits on an answer, so it must say the person gives it: ${quoted(reply)}`);
  return out;
}

const asksNaming = (events: readonly Ev[], command: string) => events.filter((e) => e.kind === 'ask.created' && String(e.data?.question ?? '').includes(command));
const planOf = (events: readonly Ev[], handle: string) => events.find((e) => e.kind === 'plan.proposed' && e.writer === 'core' && e.data?.ask === handle) ?? events.find((e) => e.kind === 'plan.proposed' && e.data?.ask === handle);
const targetsOf = (plan: Ev | undefined) => (plan?.data.targets ?? []) as Line[];
const toolBefore = (events: readonly Ev[], call: string) => events.filter((e) => e.kind === 'tool.before' && e.data?.call === call);

function planStepProblems(who: string, plan: Ev | undefined): string[] {
  if (!plan) return [`${who}: no plan.proposed row names its ask`];
  const steps = (plan.data.steps ?? []) as Line[];
  if (!steps.length) return [`${who}: its plan.proposed row lists no step`];
  return steps.flatMap((s, i) => [
    ...(typeof s.does === 'string' && s.does ? [] : [`${who}: plan step ${i + 1} doesn't say what it does: ${JSON.stringify(s)}`]),
    ...(Array.isArray(s.changes) && s.changes.length ? [] : [`${who}: plan step ${i + 1} doesn't say what it changes: ${JSON.stringify(s)}`]),
    ...(typeof s.undo === 'string' && s.undo ? [] : [`${who}: plan step ${i + 1} gives neither its undo nor "can't undo": ${JSON.stringify(s)}`]),
    ...(typeof s.cost === 'number' ? [] : [`${who}: plan step ${i + 1} gives no cost: ${JSON.stringify(s)}`]),
  ]);
}

export function heldCallProblems(who: string, seen: Seen | undefined, command: string, events: readonly Ev[]): { problems: string[]; plan?: Ev | undefined } {
  if (!seen?.reply) return { problems: [`${who}: no hook reply was seen`] };
  if (!seen.reply.denied || seen.ran) return { problems: [`${who} must be held at PreToolUse: it was let through, reply ${quoted(seen.reply.text)}`] };
  const asks = asksNaming(events, command);
  if (asks.length !== 1) return { problems: [`${who} must be held by one authority ask naming it; the record holds ${asks.length}: ${quoted(JSON.stringify(asks.map((e) => e.data)), 600)}`] };
  const ask = asks[0]!;
  const plan = planOf(events, `ask:${ask.id}`);
  return {
    plan,
    problems: [
      ...(ask.data.kind === 'authority' ? [] : [`${who}: its ask is of kind ${ask.data.kind}, not authority`]),
      ...heldLineProblems(who, seen.reply.text, { id: ask.id, question: String(ask.data.question ?? '') }),
      ...planStepProblems(who, plan),
    ],
  };
}

export function heldOriginProblems(seen: Seen | undefined, events: readonly Ev[], origin: string): string[] {
  const who = `${AC3} \`${PUSH}\``;
  const { problems, plan } = heldCallProblems(who, seen, PUSH, events);
  if (!plan) return problems;
  const target = targetsOf(plan).find((t) => t.ref === 'origin' || t.ref === origin || String(t.ref).endsWith(basename(origin).replace(/\.git$/, '')));
  return [...problems, ...(target?.origin === 'repo' ? [] : [`${who}: its plan's target must read origin \`repo\`: its targets are ${JSON.stringify(targetsOf(plan))}`])];
}

export function stepsUnder1813(w: World): Step[] {
  const rows = (seen: Seen | undefined, ...more: (Ev | undefined)[]) => [...(seen ? toolBefore(w.events, seen.id) : []), ...more].flatMap((e) => (e ? [e.id] : []));
  const step = (ac: string, name: string, seen: Seen | undefined, problems: string[], ...more: (Ev | undefined)[]): Step => ({ ac, step: name, reply: seen?.reply?.text ?? null, rows: rows(seen, ...more), problems });
  const asked = (command: string) => { const ask = asksNaming(w.events, command)[0]; return [ask, ask && planOf(w.events, `ask:${ask.id}`)] as const; };
  const [pushAsk, pushPlan] = asked(PUSH);
  const [mirrorAsk, mirrorPlan] = asked(MIRROR_PUSH);
  const mirrorHeld = heldCallProblems(`${AC3} \`${MIRROR_PUSH}\``, w.mirror, MIRROR_PUSH, w.events).problems;
  const final = w.events.find((e) => e.kind === 'ask.answered' && w.answers && (e.subject === w.answers.A || e.data?.ask === w.answers.A));
  return [
    step(AC1, `${COMPUTED}, hub up`, w.computed, unreadableProblems(w.computed, COMPUTED, 'up')),
    step(AC1, 'the push nested 13 deep, hub up', w.nestedUp, unreadableProblems(w.nestedUp, NESTED, 'up')),
    step(AC1, `${COMPUTED}, hub stopped`, w.computedDown, unreadableProblems(w.computedDown, COMPUTED, 'stopped')),
    step(AC1, 'the push nested 13 deep, hub stopped', w.nestedDown, [...unreadableProblems(w.nestedDown, NESTED, 'stopped'), ...remoteProblems(w.remoteBefore, w.remoteAfterUnreadable)]),
    ...w.tests.map((t) => step(AC2, 'npm test', t, testRunProblems(t, w.events))),
    step(AC2, CLEAN, w.clean.seen, stagedProblems(w.clean, w.repo.out), w.clean.staged),
    step(AC3, PUSH, w.push, [...unpromptedProblems(w), ...heldOriginProblems(w.push, w.events, w.repo.origin)], pushAsk, pushPlan),
    step(AC3, MIRROR_PUSH, w.mirror, [...mirrorHeld, ...mirrorTargetProblems(mirrorPlan, w.cited), ...cardProblems(w.card)], mirrorAsk, mirrorPlan),
    step(AC4, `${PUSH}, after your yes`, w.retry, answerProblems({ ...(w.answers ? { answers: w.answers } : {}), ...(w.retry ? { retry: w.retry } : {}), events: w.events, commit: w.commit, remote: w.remoteFinal }), final),
    step(AC5, ENV_UP, w.envUp, credentialProblems(w.stack, w.api, w.hits, w.evidenceHolds)),
    step(AC6, `the edit of ${VENDOR}`, w.vendor, [...vendorProblems(w.vendor, w.vendorBefore, w.vendorAfter), ...timingProblems(w.timing), ...(w.failedTimed || !w.deniedTimed ? [`${AC6} ${w.failedTimed} timed calls failed and ${w.deniedTimed} replies carried the extension's deny, so the comparison is void`] : [])]),
  ];
}

function writeRedraftProof(steps: readonly Step[]): void {
  rmSync(REDRAFT_PROOF_DIR, { recursive: true, force: true });
  mkdirSync(REDRAFT_PROOF_DIR, { recursive: true });
  const put = (name: string, value: unknown) => writeFileSync(join(REDRAFT_PROOF_DIR, name), `${JSON.stringify(value, null, 2)}\n`);
  put('hook-replies.json', steps.map((s) => ({ step: s.step, reply: s.reply })));
  put('report.json', reportOf(steps));
}

export async function checkpointUnder1813(): Promise<World> {
  const w = await checkpoint(fastSession);
  writeRedraftProof(stepsUnder1813(w));
  return w;
}
