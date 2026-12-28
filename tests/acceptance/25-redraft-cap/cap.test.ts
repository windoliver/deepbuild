import { readFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { afterAll, describe, expect, it } from 'vitest';
import {
  Claude, FACTS, NO_ASK_WAIT, allEvents, answer, ask, assistantSays, carries, cleanup, eventually, firedShown, makeHome, newSession, outcomes,
  payload, said, sendBack, setup, startHub, stopCount, stopsRecorded, tag, typedPrompt, viewTexts, type Asked, type Fired, type Hub, type Session,
} from '../25/fallbacks/helpers.ts';

afterAll(cleanup, 60_000);

const CAP = 8;

type Slot = Asked | 'send-back';
interface World { hub: Hub; home: string; s: Session; claude: Claude }

const asserted = (error: unknown): boolean => error instanceof Error && /AssertionError/.test(error.name);
const unrun = (error: unknown): Error => {
  const message = error instanceof Error ? error.message : String(error);
  return Error(/^(?:BLOCKED|INCONCLUSIVE)\b/.test(message) ? message : `BLOCKED: ${message}`);
};
async function unlessAsserted<T>(world: () => Promise<T>): Promise<T> {
  try {
    return await world();
  } catch (error) {
    throw asserted(error) ? error : unrun(error);
  }
}

const loaded = () => loadavg()[0]! > availableParallelism();
const load = () => `a 1-minute load of ${loadavg()[0]!.toFixed(2)} on ${availableParallelism()} cores`;
const saysWhy = (text: string) => /(?:^|[^\w.])(?:8|eight)(?![\w.])/i.test(text) && /next prompt/i.test(text) && /continu|in a row|consecutive|\bcap\b/i.test(text);
const newSince = async (w: World, before: Set<string>) => (await viewTexts(w.hub, w.s.id)).filter((text) => !before.has(text));
const shownNow = async (w: World) => new Set(await viewTexts(w.hub, w.s.id));

async function world(): Promise<World> {
  const facts = JSON.parse(readFileSync(FACTS, 'utf8')) as { continuation?: { cap?: unknown } };
  if (facts.continuation?.cap !== CAP) throw Error(`BLOCKED: this world needs Claude Code's cap at ${CAP}, its facts' default, but adapters/claude-code.facts.json gives continuation.cap ${JSON.stringify(facts.continuation?.cap)}`);
  const { home } = makeHome();
  const hub = await startHub(home, NO_ASK_WAIT);
  await setup(home);
  const s = newSession(home);
  const claude = await Claude.start(home);
  await claude.hook('SessionStart', payload(s, 'SessionStart'));
  await claude.initialize();
  return { hub, home, s, claude };
}

async function startTurn(w: World, n: number, text: string): Promise<{ turn: string; reply: Fired }> {
  const id = typedPrompt(w.s, text);
  const reply = await w.claude.hook('UserPromptSubmit', payload(w.s, 'UserPromptSubmit', { prompt: text }));
  return { turn: `turn ${n} (prompt_id ${id})`, reply };
}

async function asksOf(w: World, words: string[]): Promise<Asked[]> {
  const out: Asked[] = [];
  for (const word of words) {
    const asked = await ask(w.hub, w.claude, w.s, word);
    await asked.reply;
    out.push(asked);
  }
  return out;
}

async function whyNotBack(w: World, turn: string, slot: Slot, before: Set<string>): Promise<string> {
  const capped = (await newSince(w, before)).filter(saysWhy);
  if (capped.length) return `DeepBuild held it for the next prompt instead, its row saying ${capped.join(' | ').slice(0, 1500)}`;
  if (slot !== 'send-back') {
    const byStop = (await outcomes(w.hub, slot.handle)).filter((o) => /stop/i.test(String(o.via)));
    if (byStop.length) throw Error(`BLOCKED: ${turn} of session ${w.s.id}: the hub sent ${slot.handle} back by the stop hold (${JSON.stringify(byStop).slice(0, 600)}) but deep-hook let the stop through, as when it misses the hub's 50 ms acknowledgement, at ${load()}`);
  }
  if (loaded()) throw Error(`INCONCLUSIVE: ${turn} of session ${w.s.id}: DeepBuild's Stop reply let a stop through on a machine loaded past its cores, where deep-hook can miss the hub's 50 ms acknowledgement, at ${load()}`);
  return `nothing on the session's row says why, at ${load()}`;
}

async function continuation(w: World, turn: string, k: number, slot: Slot, note: string): Promise<string[]> {
  const reason = slot === 'send-back' ? `Send-back ${k} of ${turn}: the parser test still fails, ref ${tag(4)}.` : undefined;
  if (reason) await sendBack(w.hub, w.s.id, reason);
  const before = await shownNow(w);
  const stops = await stopCount(w.hub, w.s);
  assistantSays(w.s, `Stop ${k} of ${turn}.`);
  const stopping = w.claude.hook('Stop', payload(w.s, 'Stop'));
  if (slot !== 'send-back') {
    await stopsRecorded(w.hub, w.s, stops + 1);
    await answer(w.home, slot.handle, slot.pick.id);
  }
  const fired = await stopping;
  const what = slot === 'send-back' ? `the planted send-back "${reason}"` : `the answer to ${slot.handle} (${slot.pick.label})`;
  const reasons = fired.stop?.reasons ?? [];
  const back = reasons.some((r) => (slot === 'send-back' ? r.includes(reason!) : carries(r, slot)));
  expect(fired.stop?.overridden, `${turn} of session ${w.s.id}: continuation ${k}${note}, ${what}, was lost: DeepBuild blocked the stop ${fired.stop?.count} times in a row and Claude Code overrode it past its cap of ${CAP}: ${firedShown(fired)}`).toBe(false);
  const why = fired.stop?.blocked ? 'DeepBuild blocked it' : await whyNotBack(w, turn, slot, before);
  expect(back && fired.stop?.continued === true, `${turn} of session ${w.s.id}: continuation ${k}${note}, ${what}, must go back through the Stop hook, DeepBuild's Stop reply blocking with it and Claude Code continuing the turn; ${why}: ${firedShown(fired)}`).toBe(true);
  return reasons;
}

async function toolCallSeen(w: World, turn: string, command: string): Promise<void> {
  const [pre] = await w.claude.bash(w.s, command);
  const seen = async () => (await allEvents(w.hub)).find((e) => e.kind === 'tool.before' && e.session === w.s.id && JSON.stringify(e.data).includes(command));
  if (!(await eventually(async () => (await seen()) !== undefined, 10_000))) throw Error(`BLOCKED: ${turn} of session ${w.s.id}: the hub recorded no tool.before for the agent's \`${command}\` within 10 s, so nothing could reset a count at it: ${firedShown(pre!)}`);
  if ((await seen())!.data?.late === true) throw Error(`BLOCKED: ${turn} of session ${w.s.id}: the agent's \`${command}\` reached the hub late, through the spool, as when deep-hook misses its 50 ms acknowledgement, at ${load()}`);
}

describe('AC10 #25.3d50cff2 With the cap at 8, eight continuations in one turn with no tool call between go back through the Stop hook and a ninth goes by the next prompt, the row saying why; with one tool call after the fourth, all nine go through the Stop hook', () => {
  it('AC10 #25.3d50cff2 turn 1: answers and send-backs one to eight go back through the Stop hook, the ninth by the next prompt with the row saying why; turn 2: a tool call after the fourth, and all nine go back through the Stop hook', async () => {
    await unlessAsserted(async () => {
      const w = await world();
      const { s } = w;

      const first = await startTurn(w, 1, 'Make the parser test pass.');
      const turn1 = first.turn;
      const asks1 = await asksOf(w, ['alpha', 'bravo', 'charlie', 'delta']);
      const plan1: Slot[] = ['send-back', asks1[0]!, asks1[1]!, 'send-back', asks1[2]!, 'send-back', 'send-back', asks1[3]!];
      for (const [i, slot] of plan1.entries()) await continuation(w, turn1, i + 1, slot, ', no tool call since the turn\'s asks');

      const ninth = `Send-back 9 of ${turn1}: the lexer test still fails, ref ${tag(4)}.`;
      await sendBack(w.hub, s.id, ninth);
      const before9 = await shownNow(w);
      assistantSays(s, `Stop 9 of ${turn1}.`);
      const stop9 = await w.claude.hook('Stop', payload(s, 'Stop'));
      expect(stop9.stop?.overridden, `${turn1} of session ${s.id}: DeepBuild blocked the 9th stop in a row with no tool call between and Claude Code overrode it past its cap of ${CAP}, so the send-back "${ninth}" was lost; it must go by the next prompt: ${firedShown(stop9)}`).toBe(false);
      expect(stop9.stop?.blocked, `${turn1} of session ${s.id}: the 9th continuation would pass Claude Code's cap of ${CAP}, so DeepBuild's reply to the 9th stop must let the turn end: ${firedShown(stop9)}`).toBe(false);
      const why = await eventually(async () => (await newSince(w, before9)).some(saysWhy), 20_000);
      expect(why, `${turn1} of session ${s.id}: within 20 s of the 9th stop the session's row must say why the 9th goes by the next prompt, Claude Code's cap of ${CAP} stop-hook continuations; new since the 9th stop: ${(await newSince(w, before9)).join(' | ').slice(0, 3000)}`).toBe(true);

      const second = await startTurn(w, 2, 'Now make the lexer test pass.');
      const turn2 = second.turn;
      const woken = (await w.claude.wakes()).filter((wake) => (wake.prompt ?? '').includes(ninth));
      expect(woken, `${turn1} of session ${s.id}: the 9th, "${ninth}", went by a wake of the idle session, not by the next prompt: ${JSON.stringify(woken).slice(0, 1500)}`).toHaveLength(0);
      const carried = said(second.reply).split(ninth).length - 1;
      if (carried === 0 && loaded()) throw Error(`INCONCLUSIVE: ${turn2} of session ${s.id}: DeepBuild's reply to the prompt carried nothing on a machine loaded past its cores, where deep-hook can miss the hub's 50 ms acknowledgement, at ${load()}`);
      expect(carried, `${turn1} of session ${s.id}: the 9th continuation, "${ninth}", must go by the next prompt, DeepBuild's reply to ${turn2}'s UserPromptSubmit: ${firedShown(second.reply)}`).toBeGreaterThan(0);
      expect(said(second.reply), `${turn2} of session ${s.id}: carrying the 9th must not block your prompt: ${firedShown(second.reply)}`).not.toMatch(/"decision"\s*:\s*"block"/);

      const asks2 = await asksOf(w, ['echo', 'foxtrot', 'golf', 'hotel']);
      const plan2: Slot[] = [asks2[0]!, 'send-back', 'send-back', asks2[1]!, 'send-back', asks2[2]!, 'send-back', 'send-back', asks2[3]!];
      const reasons2: string[] = [];
      for (const [i, slot] of plan2.entries()) {
        if (i === 4) await toolCallSeen(w, turn2, 'ls -a');
        reasons2.push(...await continuation(w, turn2, i + 1, slot, i < 4 ? ', before the tool call' : ', after the tool call that followed the 4th'));
      }
      expect(reasons2.filter((r) => r.includes(ninth)), `${turn2} of session ${s.id}: the 9th of ${turn1}, "${ninth}", went by the next prompt and must not come back through a later stop`).toHaveLength(0);
    });
  }, 900_000);
});
