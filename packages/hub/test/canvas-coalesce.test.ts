import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { expect, it, vi } from 'vitest';

const core = vi.hoisted(() => ({ read: [] as string[], held: [] as string[], hold: 'P1', write: (_line: string): void => undefined, onRead: (_name: string): void => undefined }));

vi.mock('node:fs', async (actual) => ({ ...(await actual<typeof import('node:fs')>()), existsSync: () => true }));
vi.mock('node:child_process', async (actual) => ({
  ...(await actual<typeof import('node:child_process')>()),
  spawn: () => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: () => true });
    core.write = (line) => void child.stdout.write(`${line}\n`);
    let partial = '';
    child.stdin.on('data', (chunk: Buffer) => {
      partial += String(chunk);
      for (let at = partial.indexOf('\n'); at >= 0; at = partial.indexOf('\n')) {
        const line = JSON.parse(partial.slice(0, at)) as { id: string; call?: { patch: { patch: string } } };
        partial = partial.slice(at + 1);
        const name = line.call?.patch.patch;
        if (name) {
          core.read.push(name);
          core.onRead(name);
        }
        const answer = JSON.stringify({ id: line.id, ok: true, reply: { outcome: 'applied', issues: [], snapshots: [] }, presented: null, held: 0 });
        if (name === core.hold) core.held.push(answer);
        else core.write(answer);
      }
    });
    return child;
  },
}));

const { Canvas } = await import('../src/canvas.js');

it('a waiting patch of a session is superseded by its next patch to the same doc with the same coalesce key, and one with another key still plays', async () => {
  const canvas = new Canvas('/nowhere');
  const world = { sessions: [], record: {}, file: {}, docs: [] };
  const patch = (name: string, coalesce_key: string) => canvas.call(world, { call: 'deep_show', session: 'A', doc: 'one', patch: { patch: name, coalesce_key, ops: [] } });
  const held = new Promise<void>((done) => { core.onRead = (name) => { if (name === 'P1') done(); }; });
  const first = patch('P1', 'drag');
  await held;
  const replies = [patch('P2', 'drag'), patch('P3', 'drag'), patch('P4', 'resize')] as const;
  for (const answer of core.held) core.write(answer);
  const [p2, p3, p4] = await Promise.all(replies);
  await first;
  canvas.close();
  expect(core.read).toEqual(['P1', 'P3', 'P4']);
  expect(p2.reply['outcome']).toBe('superseded');
  expect(p3.reply['outcome']).toBe('applied');
  expect(p4.reply['outcome']).toBe('applied');
});
