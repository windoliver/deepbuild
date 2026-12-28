import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import deepbuild from '../../../packages/paseo/index.server.ts';

type Handler = (input: unknown, context: unknown) => unknown;
const stops: (() => void)[] = [];
afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.unstubAllEnvs();
});

const freePort = (): Promise<number> => new Promise((done, failed) => {
  const probe = createServer().once('error', failed);
  probe.listen(0, '127.0.0.1', () => {
    const { port } = probe.address() as { port: number };
    probe.close(() => done(port));
  });
});

async function post(api: string, item: unknown): Promise<void> {
  const end = Date.now() + 15_000; // deadline: the provider's listener binds once, at once; a listener that never binds fails here instead of hanging
  for (;;) {
    try {
      const res = await fetch(`${api}/needs-you`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ item }) });
      if (res.status !== 200) throw Error(`POST /needs-you answered ${res.status}: ${await res.text()}`);
      return;
    } catch (e) {
      if (Date.now() > end) throw e;
      await new Promise<void>((done) => setImmediate(done));
    }
  }
}

it('#5445.1934b378 the provider still refuses an answer to revision 1 once revision 2 is shown on the same thread, and takes the answer to revision 2', async () => {
  const home = mkdtempSync(join(tmpdir(), 'deep5445-'));
  stops.push(() => rmSync(home, { recursive: true, force: true }));
  const api = `http://127.0.0.1:${await freePort()}`;
  mkdirSync(join(home, '.deepbuild'), { recursive: true });
  writeFileSync(join(home, '.deepbuild', 'channels.json'), JSON.stringify({ channels: { paseo: { api } } }));
  vi.stubEnv('HOME', home);
  vi.stubEnv('PASEO_SERVER_ID', 'server-5445');

  const handlers = new Map<string, Handler>();
  stops.unshift(deepbuild({ addHook: () => () => undefined, handle: (contract, handler) => { handlers.set(contract.name, handler as Handler); } }));
  const answer = (input: unknown): unknown => handlers.get('needs_you.answer')!(input, {});

  const item = { thread_key: 'ask:db', summary: 'Which database should the store use?', link: 'https://deepbuild.test/asks/db', answerable: 'answer', options: [{ id: 'pg', label: 'Postgres' }, { id: 'sqlite', label: 'SQLite' }], revision: 1, refused: null };
  await post(api, item);
  await post(api, { ...item, summary: 'Which database should the store use, now that it is multi-tenant?', revision: 2 });

  const stale = answer({ thread_key: 'ask:db', option: 'pg', revision: 1 }) as { taken: boolean; reason?: string };
  expect(stale.taken, `an answer to revision 1 is refused once revision 2 is shown: ${JSON.stringify(stale)}`).toBe(false);
  expect(stale.reason ?? '', 'the refusal names the revision now shown').toContain('revision 2');

  const current = answer({ thread_key: 'ask:db', option: 'sqlite', revision: 2 }) as { taken: boolean };
  expect(current, 'the answer to revision 2 is taken').toEqual({ taken: true });

  const res = await fetch(`${api}/needs-you/answers`);
  const body = (await res.json()) as { answers: { thread_key: string; answer: string }[] };
  expect(body.answers.map((a) => [a.thread_key, a.answer]), 'the hub reads only the answer to revision 2').toEqual([['ask:db', 'sqlite']]);
});
