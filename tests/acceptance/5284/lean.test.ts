import { expect, it } from 'vitest';
import { AC } from './criteria.ts';
import { BUDGET, CANVAS, CORE, DRIVE, EVERY_TOOL, HOSTS, UNLISTED_CLIENT, fullList, getsLeanList, grownAfter, leanSession, rereadReadings, sortedNames, startTokens, type Obj, type Tool } from './helpers.ts';

const byName = (tools: readonly Tool[], name: string): Tool | undefined => tools.find((tool) => tool.name === name);

it(`${AC.lean} ${AC.plantedTools} a fresh session in a client that re-reads tools/list and doesn't load tools by search starts with the core tools alone, listChanged on, within ${BUDGET} tokens across tools/list and the core SKILL.md`, { timeout: 120_000 }, async () => {
  const { initialize, tools, client } = await leanSession();
  expect(((initialize.capabilities as Obj | undefined)?.tools as Obj | undefined)?.listChanged, `initialize's tools.listChanged as ${client.client} ${client.version}`).toBe(true);
  expect(sortedNames(tools)).toEqual([...CORE].sort());
  const counted = startTokens(tools);
  expect(counted.total, `tools/list ${counted.list} + SKILL.md ${counted.skill} tokens`).toBeLessThanOrEqual(BUDGET);
});

it(`${AC.lean} calling a canvas tool, or reading deep://guides/canvas, lists deep_show, deep_kinds, deep_query and deep_job in full through notifications/tools/list_changed`, { timeout: 180_000 }, async () => {
  const full = await fullList(UNLISTED_CLIENT);
  const paths = [
    { how: 'a call to deep_kinds', act: (lean: Awaited<ReturnType<typeof leanSession>>) => lean.session.request('tools/call', { name: 'deep_kinds', arguments: { op: 'gallery' } }) },
    { how: 'a read of deep://guides/canvas', act: (lean: Awaited<ReturnType<typeof leanSession>>) => lean.session.request('resources/read', { uri: 'deep://guides/canvas' }) },
  ];
  for (const { how, act } of paths) {
    const lean = await leanSession();
    const grown = await grownAfter(lean.session, () => act(lean));
    const names = sortedNames(grown);
    expect(names, `after ${how}`).toEqual([...CORE, ...CANVAS].sort());
    for (const name of CANVAS) expect(byName(grown, name), `${name} in full after ${how}`).toEqual(byName(full, name));
    expect(names.filter((name) => ([...DRIVE, ...HOSTS] as string[]).includes(name)), `after ${how}`).toEqual([]);
  }
});

it(`${AC.lean} a client that doesn't re-read tools/list, or that loads tools by search, gets every tool from the start`, { timeout: 180_000 }, async () => {
  const others = [UNLISTED_CLIENT, ...rereadReadings().filter((reading) => !getsLeanList(reading)).map((reading) => ({ name: reading.client, version: reading.version }))];
  const seen = new Set<string>();
  for (const client of others) {
    if (seen.has(client.name)) continue;
    seen.add(client.name);
    expect(sortedNames(await fullList(client)), `${client.name} ${client.version}`).toEqual([...EVERY_TOOL].sort());
  }
});
