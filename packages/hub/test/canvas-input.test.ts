import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { client, withHub } from './hub.js';

type Obj = Record<string, any>;

const DOC = '01JB1721D00000000000000009';
const SLIDER = {
  format: 1, profile: 'board', title: 'A slider', description: 'A bar that a slider moves.', size: [320, 200],
  controls: { x: { kind: 'slider', class: 'document', label: 'X', role: 'slider', range: [0, 200], default: 0 } },
  drivers: { move: { target: 'items/bar/at/pos/0', expr: 'x', vars: { x: 'controls/x/value' } } },
  items: { bar: { id: 'bar', kind: 'rect@1', name: 'Bar', order: 'a0', at: { pos: [0, 60, 0] }, params: { box: [0, 0, 40, 40], paint: { fill: { role: 'ink' } } } } },
};

it('after an input the app draws as sharp as before, and no one is handed an older picture than the input left', () => withHub(async (root) => {
  const open = async (role: 'app' | 'cli', token: string) => {
    const call = await client(join(root, 'hub.sock'), readFileSync(join(root, token), 'utf8').trim(), role);
    return (method: string, params: Obj): Promise<Obj> => call(method, params);
  };
  const [app, cli] = [await open('app', 'app/hub.token'), await open('cli', 'control.token')];
  await app('canvas.drawn', { scale: 2 });
  const show = async (document: Obj): Promise<void> => {
    const shown = await cli('canvas.show', { doc: DOC, document: JSON.stringify(document), include: ['issues'] });
    expect(shown.outcome, JSON.stringify(shown)).toBe('presented');
  };
  await show(SLIDER);
  const [first] = (await app('canvas.drawn', { scale: 2 })).presented;
  const slidTo = async (value: number): Promise<Obj> => {
    const event = { type: 'control', control: 'x', value };
    return (await app('canvas.user', { call: { call: 'input', panel: first.panel, event, hid: true } })).presented;
  };
  const moved = await slidTo(200);
  expect([moved.scale, moved.layers.length], JSON.stringify(moved)).toEqual([first.scale, 1]);
  expect(moved.layers[0].picture).not.toBe(first.layers[0].picture);
  expect((await app('canvas.drawn', { scale: 2 })).presented, 'the app that sent it has it').toEqual([]);
  const later = (await (await open('app', 'app/hub.token'))('canvas.drawn', { scale: 2 })).presented;
  expect(later.map((p: Obj) => p.layers)).toEqual([moved.layers]);
  await show({ ...SLIDER, title: 'A slider shown again' });
  const slid = await slidTo(100);
  const asked = (await app('canvas.drawn', { scale: 2 })).presented;
  expect(asked.map((p: Obj) => p.layers), 'the input came before the app asked').toEqual([slid.layers]);
}), 120_000);
