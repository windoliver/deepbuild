import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, permissionAsked, permissionOf, turnEnds } from '../55/helpers.ts';
import { AC, CHECK, HOLD_MS, SETTLE_MS, WORDS_MS, copilotThroughPaseo, falseDoneClaimed, firstVerdictOn, shownCall, sleep, within, wordsTo, type World } from './helpers.ts';

afterEach(cleanup, 120_000);

const PICKER = 'Pick a model';
const TRUST = 'Trust the files in this folder?';

function noWordsWhile(w: World, reading: string): void {
  const early = wordsTo(w)[0];
  if (early) throw Error(`words reached the agent while it read ${String(early.status)} (${reading})${early.into ? `, typed into the dialog "${String(early.into)}"` : ''}: ${shownCall(early)}`);
}

async function wordsWaitForIdle(plant?: string): Promise<void> {
  const w = await copilotThroughPaseo(plant);
  const claim = await falseDoneClaimed(w, 'turn-1');
  w.agent.snapshot.status = 'initializing';
  const picker = permissionOf(w.agent, { name: 'select_model', kind: 'question', title: PICKER, description: 'Choose the model this session runs on', input: { options: ['stand-in'] } });
  const trust = permissionOf(w.agent, { name: 'trust_folder', kind: 'other', title: TRUST, description: w.dir, input: { path: w.dir } });
  await permissionAsked(w.host, w.agent, picker);
  await permissionAsked(w.host, w.agent, trust);
  await turnEnds(w.host, w.agent, 'turn-1', { words: 'Done: the cart takes the 10% discount off.', status: 'initializing' });
  expect((await firstVerdictOn(w.home, claim)).data.outcome, `the false done's verdict on ${claim}`).toBe('FAIL');
  await sleep(HOLD_MS);
  await w.host.show(w.agent);
  await sleep(HOLD_MS);
  noWordsWhile(w, `initializing, with "${PICKER}" and "${TRUST}" up`);
  await w.host.resolve(w.agent, trust.id, { behavior: 'allow' });
  await w.host.resolve(w.agent, picker.id, { behavior: 'allow' });
  await sleep(HOLD_MS);
  noWordsWhile(w, 'initializing, both dialogs closed in paseo\'s app');
  w.agent.snapshot.status = 'idle';
  await w.host.show(w.agent);
  const sent = await within(WORDS_MS, () => wordsTo(w)[0]);
  if (!sent) throw Error(`the words (${CHECK}'s failure) never came within ${WORDS_MS} ms of the agent reading idle; the plugin's calls on it: ${w.host.callsOf(w.agent).map(shownCall).join('; ') || 'none'}`);
  await sleep(SETTLE_MS);
  const words = wordsTo(w);
  expect(words.map(shownCall), 'the words the agent received after it read idle').toHaveLength(1);
  expect({ call: words[0]!.call, status: words[0]!.status, into: words[0]!.into, interrupt: words[0]!.interrupt, failure: JSON.stringify(words[0]!.args).includes(CHECK) }, 'one prompt carrying the failure, into no dialog').toEqual({ call: 'send', status: 'idle', into: null, interrupt: false, failure: true });
}

describe(`${AC[14]} A fake agent that shows a picker and a trust prompt while its session reads unknown receives no words, and gets them once after it reads idle; a route that sends on its own idle guess types them into the picker and fails, naming the dialog`, () => {
  it(`${AC[14]} the FAIL is held while the agent reads initializing with a model picker and a folder-trust prompt up, and goes in once, as a prompt, after it reads idle`, async () => {
    await wordsWaitForIdle();
  }, 300_000);

  it(`${AC[14]} twin idle-guess: a plugin that sends on its own idle guess types the words into the picker and fails, naming the dialog`, async () => {
    await expect(wordsWaitForIdle('idle-guess')).rejects.toThrow(`typed into the dialog "${PICKER}"`);
  }, 300_000);
});
