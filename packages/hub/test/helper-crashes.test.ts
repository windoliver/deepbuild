import { EventEmitter } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough } from 'node:stream';
import { afterAll, expect, it, vi } from 'vitest';

interface Core { asked: { id: string; call?: { doc: string } }[]; answer(id: string): void; die(): void }
const cores = vi.hoisted(() => [] as Core[]);
const program = vi.hoisted(() => ({ path: '' }));

vi.mock('../src/canvas-binary.js', () => ({ shippedOrBuilt: () => program.path }));
vi.mock('node:child_process', async (actual) => ({
  ...(await actual<typeof import('node:child_process')>()),
  spawn: () => {
    const child = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill: () => true });
    const core: Core = {
      asked: [],
      answer: (id) => { child.stdout.write(`${JSON.stringify({ id, ok: true, reply: { outcome: 'presented' } })}\n`); },
      die: () => { child.stdout.end(); child.stderr.end(); child.emit('exit', null, 'SIGABRT'); child.emit('close', null, 'SIGABRT'); },
    };
    cores.push(core);
    child.stdin.on('data', (chunk: Buffer) => {
      for (const text of String(chunk).trim().split('\n')) {
        const line = JSON.parse(text) as Core['asked'][number] & { world?: unknown };
        if (line.world) core.answer(line.id);
        else core.asked.push(line);
      }
    });
    return child;
  },
}));

const { Canvas } = await import('../src/canvas.js');
const { HelperCrashes } = await import('../src/helper-crashes.js');

const folder = mkdtempSync(join(tmpdir(), 'helper-crashes-'));
program.path = join(folder, 'deep-show');
writeFileSync(program.path, 'a build');
afterAll(() => rmSync(folder, { recursive: true, force: true }));

it('#1803 a core that dies with two calls in flight names neither, refuses neither, and the next calls go one at a time', async () => {
  const appended: { call: string | null; signal: number | null }[] = [];
  const crashes = new HelperCrashes({
    held: () => [], kept: async () => [],
    keepText: async (text) => `kept ${text.length}`, keepFile: async (file) => file,
    append: async (crash) => `event ${appended.push(crash)}`,
  });
  const canvas = new Canvas('/nowhere', undefined, crashes);
  const world = { sessions: [], record: {}, file: {}, docs: [] };
  const back = (doc: string) => canvas.call(world, { call: 'render_back', doc, session: doc });

  const first = [back('one'), back('two')];
  await vi.waitFor(() => expect(cores[0]?.asked).toHaveLength(2));
  cores[0]!.die();
  const answers = await Promise.all(first);
  expect(appended).toMatchObject([{ call: null, signal: 6 }]);
  expect(answers.map(({ reply }) => [reply.code, reply.reproducer])).toEqual([['helper_crashed', null], ['helper_crashed', null]]);

  const again = [back('one'), back('two')];
  await vi.waitFor(() => expect(cores[1]?.asked).toHaveLength(1));
  cores[1]!.answer(cores[1]!.asked[0]!.id);
  await again[0];
  await vi.waitFor(() => expect(cores[1]?.asked).toHaveLength(2));
  cores[1]!.answer(cores[1]!.asked[1]!.id);
  expect((await again[1])!.reply.outcome).toBe('presented');
  canvas.close();
});
