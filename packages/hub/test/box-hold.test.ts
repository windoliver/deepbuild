import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it } from 'vitest';
import { Box } from '../src/box.ts';

const roots: string[] = [];
afterAll(() => { for (const r of roots) rmSync(r, { recursive: true, force: true }); });

function box(plant?: 'hold-takes-five'): { box: Box; root: string } {
  const root = mkdtempSync(join(tmpdir(), 'box-hold-'));
  roots.push(root);
  writeFileSync(join(root, 'config.json'), `${JSON.stringify({ asks: { fold: 5, hold: '10s' } })}\n`);
  let n = 0;
  const b = new Box({
    root, plant, now: () => Date.UTC(2026, 11, 2),
    raise: async () => `ask:${++n}`,
    folders: async () => [], lessons: async () => [], forget: async () => undefined, learn: async () => undefined, approved: async () => undefined, commands: async () => [], run: async () => undefined,
  });
  return { box: b, root };
}

const hold = (root: string): unknown => (JSON.parse(readFileSync(join(root, 'config.json'), 'utf8')) as { asks: Record<string, unknown> }).asks.hold;

it('approving "hold for 30 s" in the box sets the hold to 30 s, keeping your other ask settings', async () => {
  const { box: b, root } = box();
  const said = await b.say('hold for 30 s');
  expect(said.question).toMatch(/30 s/);
  expect(hold(root), 'nothing changes before you approve').toBe('10s');
  b.delivered(String(said.ask), 'apply');
  await b.say('learn again');
  expect(JSON.parse(readFileSync(join(root, 'config.json'), 'utf8'))).toEqual({ asks: { fold: 5, hold: '30s' } });
});

it('5 s is refused naming the 10 s floor and 121 s naming the 120 s ceiling, and the hold stays as it was', async () => {
  const { box: b, root } = box();
  const short = await b.say('hold for 5 s');
  expect(short.ask).toBeUndefined();
  expect(short.unread).toMatch(/shorter than 10 s/);
  const long = await b.say('set the hold to 121 seconds');
  expect(long.ask).toBeUndefined();
  expect(long.unread).toMatch(/longer than 120 s/);
  expect(hold(root)).toBe('10s');
});

it('a planted box that takes 5 s drafts it', async () => {
  const { box: b } = box('hold-takes-five');
  expect((await b.say('hold for 5 s')).question).toMatch(/5 s/);
});
