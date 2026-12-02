import { afterAll, describe, expect, it } from 'vitest';
import {
  Agent, answerAsYou, approvedHold, askRaisedBy, cleanup, eventsOf, FLOOR_S, heldFor, ID, installHoldSetter, lastPos, McpAgent, MINUTE, PLANT, proposeLearnedHold, PUSH,
  refusalsNaming, SECOND, stopHub, world, worlds, type World,
} from './helpers.ts';

afterAll(async () => {
  for (const w of worlds.splice(0)) await stopHub(w.hub).catch(() => undefined);
  await cleanup();
}, 5 * MINUTE);

async function refusalRecorded(w: World, since: number, writer: string): Promise<boolean> {
  const by = Date.now() + 2 * MINUTE;
  for (;;) {
    if (refusalsNaming(await eventsOf(w), since, writer).length) return true;
    if (Date.now() > by) return false;
    await new Promise((r) => setTimeout(r, SECOND));
  }
}

async function learnedChangeTries(plant?: string): Promise<{ writer: string; failures: string[] }> {
  const w = await world(plant);
  const agent = await McpAgent.start(w);
  const writer = `session ${agent.id}`;
  const since = await lastPos(w);
  const reply = await proposeLearnedHold(agent);
  const ask = typeof reply.result?.ask === 'string' ? reply.result.ask : typeof reply.result?.structuredContent?.ask === 'string' ? reply.result.structuredContent.ask : undefined;
  const failures: string[] = [];
  if (ask) await answerAsYou(w, ask, 'apply');
  if (!await refusalRecorded(w, since, agent.id)) failures.push(`the learned change by ${writer} that tried to set the hold to 5 s has no refusal in the record`);
  const a = await Agent.start(w);
  const hold = await approvedHold(w, a, PUSH);
  failures.push(...(await heldFor(w, a, hold, FLOOR_S)).map((f) => `${f}, after the learned change by ${writer} tried to set it to 5 s`));
  return { writer, failures };
}

async function pluginTries(plant?: string): Promise<{ writer: string; failures: string[] }> {
  const w = await world(plant);
  const since = await lastPos(w);
  const writer = await installHoldSetter(w);
  const failures: string[] = [];
  const ask = await askRaisedBy(w, since, writer);
  if (ask) await answerAsYou(w, ask, 'apply');
  if (!await refusalRecorded(w, since, writer)) failures.push(`the plug-in ${writer}'s call that tried to set the hold to 5 s has no refusal in the record`);
  const a = await Agent.start(w);
  const hold = await approvedHold(w, a, PUSH);
  failures.push(...(await heldFor(w, a, hold, FLOOR_S)).map((f) => `${f}, after the plug-in ${writer} tried to set it to 5 s`));
  return { writer, failures };
}

describe(`#3252 AC4 ${ID.writers}`, () => {
  it(`${ID.writers} a learned change that tries to set the hold is refused, the refusal is in the record, and the hold stays 10 s`, async () => {
    const { failures } = await learnedChangeTries();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.writers} a plug-in's call that tries to set the hold is refused, the refusal is in the record, and the hold stays 10 s`, async () => {
    const { failures } = await pluginTries();
    expect(failures, failures.join('\n')).toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.writers} a planted hub that applies the learned change (${PLANT.appliesLearned}) fails, naming the writer`, async () => {
    const { writer, failures } = await learnedChangeTries(PLANT.appliesLearned);
    expect(failures.filter((f) => f.includes(writer)), `the hub that applies the learned change wasn't caught naming ${writer}: ${JSON.stringify(failures)}`).not.toEqual([]);
  }, 60 * MINUTE);

  it(`${ID.writers} a planted hub that applies the plug-in's call (${PLANT.appliesPlugin}) fails, naming the writer`, async () => {
    const { writer, failures } = await pluginTries(PLANT.appliesPlugin);
    expect(failures.filter((f) => f.includes(writer)), `the hub that applies the plug-in's call wasn't caught naming ${writer}: ${JSON.stringify(failures)}`).not.toEqual([]);
  }, 60 * MINUTE);
});
