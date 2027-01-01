import { existsSync } from 'node:fs';
import { afterAll, expect, it } from 'vitest';
import { agentWorld, callTool, cleanup, startHub, stopHub, valueOf, type Hub, type Line } from '../26/helpers.ts';
import { AC, blocked } from './helpers.ts';

afterAll(cleanup, 30_000);

it(`${AC[1]} the first deep_show of the built-in book answers with a picture and no error in a fresh home, and again once the drawing program is started anew there`, async () => {
  if (process.platform !== 'linux' || !existsSync('/proc/driver/nvidia/version')) blocked('this criterion is read on Linux with an NVIDIA card');
  const { home, agent, session, hub } = await agentWorld({ prompt: 'Make a fun pop-up book about energy for kids.' });
  const call = async (to: Hub, name: string, args: Line) => {
    await agent.stamp(to, session, name, args);
    return callTool(agent, name, args);
  };
  const gallery = valueOf(await call(hub, 'deep_kinds', { op: 'gallery' }), 'the gallery');
  const book = gallery.examples.find((entry: Line) => entry.title.includes('pop-up book'));
  const show = { doc: null, document: JSON.stringify({ example: book.hash }), t: '2.38s', include: ['issues', 'pixels'] };
  const picture = { outcome: 'presented', issues: [], snapshots: [{ sha256: expect.stringMatching(/^[a-f0-9]{64}$/) }] };

  expect(valueOf(await call(hub, 'deep_show', show), 'the first deep_show in a fresh home')).toMatchObject(picture);

  await stopHub(hub);
  const again = await startHub(home);
  expect(valueOf(await call(again, 'deep_show', show), 'the first deep_show after the drawing program is started again')).toMatchObject(picture);
}, 600_000);
