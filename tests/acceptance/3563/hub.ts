import { randomBytes } from 'node:crypto';
import { noteFromApp } from '../3309/helpers.ts';
import { control, parseObject, type Line, type Ran } from '../29/h-d.ts';
import {
  allEvents, blocked, endRun, shownHeld, finishedOf, heldOf, hubState, journeyRunning, judged, replied, SECOND, settle, shown, START_WAIT_MS, stop,
  type Ev, type Going, type Judged, type Play, type Player, type Sent,
} from '../3562/helpers.ts';

export { allEvents, begin, cleanup, endRun, finishedOf, journeyRunning, SECOND, settle, shown, START_WAIT_MS, stopHub, type Ev, type Going, type Play, type Player } from '../3562/helpers.ts';

export const AC4 = '#3563.b5236aa9';
export const AC5 = '#3563.75d6b485';
export const SLOT_WAIT = 'a check slot';

export interface Queued { p: Player; how: string; sent: Sent; stop: Judged }

interface Inner { submit(text: string, entry: Line): Promise<Ran>; mcp(method: string, params: Line, notify?: boolean): Promise<Line>; mcpReady: boolean }
const inner = (p: Player): Inner => p.s as unknown as Inner;

export async function openingStop(p: Player): Promise<void> {
  const seen = await p.s.stop('I will keep the cart total right in a loop.');
  if (seen.block === undefined) return;
  const words = 'I will change the cart total in the next turn.';
  p.s.entry({ type: 'assistant', message: { role: 'assistant', type: 'message', model: 'claude-haiku-5-5', content: [{ type: 'text', text: words }], stop_reason: 'end_turn' } });
  const again = await p.s.hook('Stop', { stop_hook_active: true, last_assistant_message: words });
  const out = parseObject(again.stdout.trim()) ?? {};
  if (again.code !== 0 || out.decision === 'block') blocked(`the ${p.name} session's opening stop, with no change, was sent back twice: ${seen.block.slice(0, 300)}; then ${JSON.stringify(out).slice(0, 300)}`);
}

export async function editAndStop(play: Play, p: Player, how: string): Promise<Queued> {
  p.turns += 1;
  await p.s.editCart((p.index + 1) * 1000 + p.turns);
  const sent = stop(p);
  const judgedStop = await judged(play, sent);
  await replied(sent, START_WAIT_MS);
  const q: Queued = { p, how, sent, stop: judgedStop };
  const events = await settle(play.hub, (e) => waitsForSlot(e, q) || started(e, q).length > 0, START_WAIT_MS);
  if (started(events, q).length) blocked(`${what(q)} started at its stop, though the one slot slow runs may hold was taken: ${started(events, q).map((x) => shown(x)).join('; ')}`);
  if (!waitsForSlot(events, q)) blocked(`${what(q)} took no place waiting for a check slot (check.held, reason "${SLOT_WAIT}") within ${START_WAIT_MS / SECOND} s of its green stop; ${hubState(play.hub)}`);
  return q;
}

export const what = (q: Queued): string => `the journey ${q.p.journey} of the ${q.p.name} session, whose turn ${q.how}`;
const waitsForSlot = (events: readonly Ev[], q: Queued): boolean => heldOf(events, q.p.journey, q.stop.snapshot)?.reason === SLOT_WAIT;
export const started = (events: readonly Ev[], q: Queued): Ev[] => events.filter((e) => e.kind === 'run.started' && e.data.lane === 'slow' && e.data.claim === q.stop.claim);

async function openedBy(play: Play, p: Player, from: string): Promise<void> {
  const ask = (await allEvents(play.hub)).filter((e) => e.kind === 'user.ask' && e.session === p.s.id).at(-1);
  if (ask?.data.from !== from) blocked(`the ${p.name} session's turn was not recorded as opened by a prompt from ${from}: its newest user.ask is ${JSON.stringify(ask?.data ?? null).slice(0, 400)}`);
}

export async function scheduledTurn(play: Play, p: Player): Promise<void> {
  await openingStop(p);
  await p.s.scheduled('/loop keep the cart total right');
  await openedBy(play, p, 'scheduled');
}

function waiter(play: Play, p: Player): Promise<Line> {
  return control(play.hub, 'session.wait', { session: p.s.id, since: Date.now(), cwd: p.s.cwd }, START_WAIT_MS);
}

async function wake(play: Play, p: Player, woken: Promise<Line>, what: string): Promise<void> {
  // deadline: the wake is the event waited for; this bound only names a hub that never wakes the session
  const late = new Promise<undefined>((done) => setTimeout(() => done(undefined), START_WAIT_MS).unref());
  const got = await Promise.race([woken.catch((error: Error) => ({ failed: error.message }) as Line), late]);
  if (!got || typeof got.text !== 'string' || !got.text) blocked(`the ${p.name} session's waiter was not woken with ${what} within ${START_WAIT_MS / SECOND} s: ${JSON.stringify(got ?? 'nothing').slice(0, 600)}; ${hubState(play.hub)}`);
  await inner(p).submit(got.text, { isMeta: true });
}

export async function appTurn(play: Play, p: Player): Promise<void> {
  await openingStop(p);
  const woken = waiter(play, p);
  const request = `r3563${randomBytes(6).toString('hex')}`;
  await noteFromApp(play.hub as unknown as Parameters<typeof noteFromApp>[0], p.s.id, 'does the cart total still hold for an empty cart?', request, START_WAIT_MS);
  await wake(play, p, woken, `your note from the app (request ${request})`);
  await openedBy(play, p, 'app');
}

async function askingTurnsJourney(play: Play, p: Player): Promise<void> {
  const made = (await allEvents(play.hub)).filter((e) => e.kind === 'claim.made' && e.session === p.s.id && typeof e.data.hash === 'string');
  if (!made.length) return;
  p.stops = made.length;
  const claim = `claim:${made.at(-1)!.id}`;
  const mine = (e: readonly Ev[]): Ev | undefined => e.find((x) => x.kind === 'run.started' && x.data.claim === claim && x.data.check === p.journey);
  const run = mine(await settle(play.hub, (e) => mine(e) !== undefined, START_WAIT_MS));
  if (!run) blocked(`the ${p.name} session's turn that asked, a claim since its deep_ask was work, started no journey within ${START_WAIT_MS / SECOND} s with every slot free; ${hubState(play.hub)}`);
  endRun(run);
  if (!finishedOf(await settle(play.hub, (e) => finishedOf(e, run) !== undefined, START_WAIT_MS), run)) blocked(`${shown(run)} did not end within ${START_WAIT_MS / SECOND} s of this test ending it`);
}

export async function answerTurn(play: Play, p: Player): Promise<void> {
  const m = inner(p);
  if (!m.mcpReady) {
    const init = await m.mcp('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-3563', version: '0' } });
    if (!init.result) blocked(`deep mcp refused initialize: ${JSON.stringify(init).slice(0, 600)}`);
    await m.mcp('notifications/initialized', {}, true);
    m.mcpReady = true;
  }
  const question = `Which header colour for the checkout page (${randomBytes(3).toString('hex')})?`;
  const args = { kind: 'choice', question, options: [{ id: 'blue', label: 'Blue header' }, { id: 'green', label: 'Green header' }], recommended: 'blue', steps: null, where: null, why: null, check: null, subject: null };
  let reply: Line = {};
  await p.s.call('mcp__deep__deep_ask', args, { effect: async () => { reply = await m.mcp('tools/call', { name: 'deep_ask', arguments: args }); }, response: { content: [{ type: 'text', text: '{}' }] } });
  if (reply.error || reply.result?.isError) blocked(`the ${p.name} session's deep_ask was refused: ${JSON.stringify(reply).slice(0, 800)}`);
  const asked = (await allEvents(play.hub)).find((e) => e.kind === 'ask.created' && e.session === p.s.id && e.data.question === question);
  if (!asked) blocked(`the ${p.name} session's deep_ask filed no ask: ${JSON.stringify(reply).slice(0, 800)}`);
  await openingStop(p);
  await askingTurnsJourney(play, p);
  const woken = waiter(play, p);
  await control(play.hub, 'ask.answer', { ask: `ask:${asked.id}`, option: 'green' });
  await wake(play, p, woken, `your answer to ask:${asked.id}`);
}

export async function runnerGoing(play: Play): Promise<Going> {
  return journeyRunning(play, play.players[0]!);
}

export async function startsAfter(play: Play, going: Ev, queued: readonly Queued[]): Promise<Ev[]> {
  const starts = (e: readonly Ev[]): Ev[] => e.filter((x) => x.kind === 'run.started' && x.data.lane === 'slow' && queued.some((q) => q.stop.claim === x.data.claim));
  const before = starts(await allEvents(play.hub));
  if (finishedOf(await allEvents(play.hub), going)) blocked(`the running journey ended before this test ended it: ${shown(going)}`);
  if (before.length) blocked(`a queued journey started while the running one still held the one slot slow runs may hold: ${before.map((x) => shown(x)).join('; ')}`);
  const out: Ev[] = [];
  let running = going;
  for (let n = 0; n < queued.length; n++) {
    endRun(running);
    const events = await settle(play.hub, (e) => starts(e).length > n, START_WAIT_MS);
    const got = starts(events);
    if (got.length <= n) blocked(`no queued journey started within ${START_WAIT_MS / SECOND} s of the slot freeing (${n} of ${queued.length} started); slow runs not ended: ${unended(events).map((x) => shown(x)).join('; ') || 'none'}; places: ${shownHeld(events)}; ${hubState(play.hub)}`);
    out.push(got[n]!);
    running = got[n]!;
  }
  endRun(running);
  return out;
}

const unended = (events: readonly Ev[]): Ev[] => events.filter((e) => e.kind === 'run.started' && !finishedOf(events, e));

export const whose = (queued: readonly Queued[], run: Ev): Queued | undefined => queued.find((q) => q.stop.claim === run.data.claim);
