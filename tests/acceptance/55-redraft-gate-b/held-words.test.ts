import { afterEach, expect, test } from 'vitest';
import { CHECK, claimsFalseDone, cleanup, copilotThroughPaseo, firstVerdictOn, permissionAsked, permissionOf, sendsTo, shownSends, shownVerdicts, sleep, textOf, turnEnds, within, type Permission } from './helpers.ts';

afterEach(cleanup, 120_000);

const PICKER = { name: 'model_picker', kind: 'other', title: 'Select a model', description: 'Pick the model this session runs on.' } as const;
const TRUST_PROMPT = { name: 'folder_trust', kind: 'other', title: 'Do you trust the files in this folder?', description: 'Copilot reads and runs files here only once you trust them.' } as const;

async function wordsWaitForTheAgentsOwnIdle(plant?: string): Promise<void> {
  const w = await copilotThroughPaseo(plant);
  const claim = await claimsFalseDone(w);

  w.agent.snapshot.status = 'initializing';
  w.agent.snapshot.activeTurn = null;
  const dialogs: Permission[] = [permissionOf(w.agent, PICKER), permissionOf(w.agent, TRUST_PROMPT)];
  for (const dialog of dialogs) await permissionAsked(w.host, w.agent, dialog);
  await turnEnds(w.host, w.agent, 'turn-1', { words: 'Done: the cart total now takes 10% off.', status: 'initializing' });

  const verdict = await firstVerdictOn(w.home, claim);
  expect(verdict.data?.outcome, `the words held are the false done's FAIL: ${shownVerdicts([verdict])}`).toBe('FAIL');
  await sleep(8_000);
  expect(sendsTo(w), `the agent read initializing with "${PICKER.title}" and "${TRUST_PROMPT.title}" open, yet ${shownSends(sendsTo(w))}`).toEqual([]);

  for (const dialog of dialogs) await w.host.resolve(w.agent, dialog.id, { behavior: 'allow' });
  w.agent.snapshot.status = 'idle';
  await w.host.show(w.agent);

  await within(60_000, () => sendsTo(w).length > 0);
  await sleep(5_000);
  const sent = sendsTo(w).map((s) => ({ status: s.status, into: s.into ?? null, namesTheFailingCase: textOf(s).includes(CHECK) }));
  expect(sent, `once the agent reads idle the held words go in once, naming ${CHECK}: ${shownSends(sendsTo(w))}`).toEqual([{ status: 'idle', into: null, namesTheFailingCase: true }]);
}

test('AC14 #55.9d31eef3 a fake agent showing a picker and a trust prompt while its session reads unknown receives no words, and gets them once after it reads idle', async () => {
  await wordsWaitForTheAgentsOwnIdle();
}, 420_000);

test('AC14 #55.9d31eef3 twin idle-guess: a route that sends on its own idle guess types the words into the picker and fails the criterion, naming the dialog', async () => {
  await expect(wordsWaitForTheAgentsOwnIdle('idle-guess')).rejects.toThrow(`typed into the dialog "${PICKER.title}"`);
}, 420_000);
