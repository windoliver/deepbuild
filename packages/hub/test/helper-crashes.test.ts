import { createHash } from 'node:crypto';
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

const recorder = () => {
  const appended: { call: string | null; signal: number | null }[] = [];
  const crashes = new HelperCrashes({
    held: () => [], kept: async () => [],
    keepText: async (text) => createHash('sha256').update(text).digest('hex'), keepFile: async (file) => file,
    append: async (crash) => `event ${appended.push(crash)}`,
  });
  return { appended, canvas: new Canvas('/nowhere', undefined, crashes) };
};

const dies = async (canvas: InstanceType<typeof Canvas>, world: Parameters<typeof canvas.call>[0], call: Record<string, unknown>) => {
  const next = cores.length;
  const answer = canvas.call(world, call);
  await vi.waitFor(() => expect(cores[next]?.asked).toHaveLength(1));
  cores[next]!.die();
  return (await answer).reply;
};
const empty = { sessions: [], record: {}, file: {}, docs: [] };

it('#1803 a call that ended the core is refused after another document was shown, from another ID and with another session live, and a patch only at the same revision', async () => {
  const { appended, canvas } = recorder();
  const from = cores.length;
  const revisions: Record<string, { hash: string }[]> = {};
  const world = (sessions: string[]) => ({ sessions: sessions.map((id) => ({ id, thread: id, name: id })), record: {}, file: {}, docs: Object.keys(revisions), recorded: async (doc: string) => revisions[doc] ?? [], text: async () => '' });
  const boom = (doc: string, session = 'one') => ({ call: 'deep_show', session, doc, document: { items: { boom: {} } } });
  const patch = { call: 'deep_show', session: 'one', doc: 'plain', patch: { boom: true } };

  expect((await dies(canvas, world(['one']), boom('first'))).event).toBe('event 1');
  expect((await canvas.call(world(['one']), boom('first'))).reply).toMatchObject({ code: 'helper_crashed', event: 'event 1' });
  revisions.plain = [{ hash: 'a' }];
  expect((await canvas.call(world(['one', 'two']), boom('second', 'two'))).reply).toMatchObject({ code: 'helper_crashed', event: 'event 1' });
  expect(cores).toHaveLength(from + 1);

  expect((await dies(canvas, world(['one']), patch)).event).toBe('event 2');
  expect((await canvas.call(world(['one']), patch)).reply).toMatchObject({ code: 'helper_crashed', event: 'event 2' });
  revisions.plain.push({ hash: 'b' });
  expect((await dies(canvas, world(['one']), patch)).event).toBe('event 3');
  expect(appended).toHaveLength(3);
  canvas.close();
});

it('#1803 the first death on a call that is no show names its event and reproducer', async () => {
  const { appended, canvas } = recorder();
  const lost = dies(canvas, empty, { call: 'revisions', doc: 'one' });
  await expect(lost).rejects.toThrow('canvas_core_exited');
  await expect(lost).rejects.toThrow(`event 1, reproducer ev:${appended[0]!.call}`);
  canvas.close();
});

it('#1803 a call that cannot be kept still leaves its event, and the next call is answered', async () => {
  const { appended, canvas } = recorder();
  const reply = await dies(canvas, empty, { call: 'deep_show', session: 'one', doc: 'one', document: { title: '\ud800' } });
  expect(reply).toMatchObject({ code: 'helper_crashed', event: 'event 1', reproducer: null });
  expect(appended).toMatchObject([{ call: null, signal: 6 }]);

  const next = cores.length;
  const answer = canvas.call(empty, { call: 'render_back', doc: 'one', session: 'one' });
  await vi.waitFor(() => expect(cores[next]?.asked).toHaveLength(1));
  cores[next]!.answer(cores[next]!.asked[0]!.id);
  expect((await answer).reply.outcome).toBe('presented');
  canvas.close();
});

it('#1803 a core that dies with two calls in flight names neither, refuses neither, and the next calls go one at a time', async () => {
  const { appended, canvas } = recorder();
  const from = cores.length;
  const back = (doc: string) => canvas.call(empty, { call: 'render_back', doc, session: doc });

  const first = [back('one'), back('two')];
  await vi.waitFor(() => expect(cores[from]?.asked).toHaveLength(2));
  cores[from]!.die();
  const answers = await Promise.all(first);
  expect(appended).toMatchObject([{ call: null, signal: 6 }]);
  expect(answers.map(({ reply }) => [reply.code, reply.reproducer])).toEqual([['helper_crashed', null], ['helper_crashed', null]]);

  const again = [back('one'), back('two')];
  await vi.waitFor(() => expect(cores[from + 1]?.asked).toHaveLength(1));
  await new Promise(setImmediate);
  expect(cores[from + 1]!.asked).toHaveLength(1);
  cores[from + 1]!.answer(cores[from + 1]!.asked[0]!.id);
  await again[0];
  await vi.waitFor(() => expect(cores[from + 1]?.asked).toHaveLength(2));
  cores[from + 1]!.answer(cores[from + 1]!.asked[1]!.id);
  expect((await again[1])!.reply.outcome).toBe('presented');
  canvas.close();
});
