import { describe, expect, it } from 'vitest';
import {
  ANSWER_PUSH_BY_SESSION, ASKS, ID, MIN, actingWorkflows, openingWorkflows, preferenceNames, useCleanup, walk, walkAll,
} from './helpers.ts';

useCleanup();

describe(`AC4 ${ID.chrome} Every top-level user workflow completes in <= 2 interactions using strictly {View, Select, Answer, Type} with zero tab/dock concepts exposed`, () => {
  it('AC4 opening each ask, a session and each project from the list, and every page the View menu lists from the menu and from ⌘K, reaches its address in one View or Select and writes nothing', async () => {
    const { list, problems } = await openingWorkflows();
    expect([...problems, ...await walkAll(list)]).toEqual([]);
  }, 60 * MIN);

  it('AC4 answering the opening ask, answering the push, writing to a session\'s agent, running a plug-in command and changing each ⌘, preference each complete in two interactions or fewer', async () => {
    expect(await walkAll(actingWorkflows(await preferenceNames()))).toEqual([]);
  }, 60 * MIN);

  it('AC4 wrong program: a route of three interactions (answering the push by way of its session\'s row) fails, naming its count', async () => {
    expect((await walk(ANSWER_PUSH_BY_SESSION)).join('\n'), 'the three-step route is counted').toMatch(/takes 3 interactions \(View, View, Answer\), more than 2/);
  }, 30 * MIN);

  it('AC4 wrong program: a list that drops every press (DEEP_HUB_PLANT=list-drops-presses) fails, naming the ask it never opened', async () => {
    const asks = (await openingWorkflows()).list.filter((w) => w.route[0]!.kind === 'row' && w.name.startsWith('open the ask'));
    const failures = (await walkAll(asks, { build: 'env-plants', hubPlant: 'list-drops-presses' })).join('\n');
    expect(failures, 'the planted list never opens the push').toContain(`"open the ask "${ASKS.push.question}"": it ends on`);
  }, 30 * MIN);

  it('AC4 wrong program: a ⌘K that runs the plug-in command on Return (plant-commandk-runs-command) fails, naming the write Select made', async () => {
    const command = actingWorkflows([]).filter((w) => w.board);
    expect((await walkAll(command, { build: 'plant-commandk-runs-command' })).join('\n'), 'the planted ⌘K runs the command on Select').toMatch(/⌘K, "Refresh board", Return \(Select\) sent the hub \[\["command\.run"/);
  }, 30 * MIN);
});
