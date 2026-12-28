import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { it } from 'vitest';
import { App, label, sleep, t26 } from '../../../tests/acceptance/1462/helpers.ts';

const HERE = fileURLToPath(new URL('./', import.meta.url));
const SIDE = process.env.SHOOT_AS ?? 'after';
const BIN = process.env.SHOOT_APP ?? join(t26.REPO, 'target', 'debug', 'deep-app');
const SERVERS = ['probe-one', 'probe-two', 'probe-three'];

const shows = async (app: App, name: string): Promise<boolean> =>
  (await app.nodes()).some((n) => [label(n), n.value, n.identifier].some((v) => v?.includes(name)));

it(`#5014 ${SIDE}: a server written into the agents' folder reaches the shown Agents page`, async () => {
  const out: string[] = [`#5014 ${SIDE} · app ${BIN}`];
  const { home } = t26.makeHome();
  const hub = await t26.startHub(home);
  const app = await App.launch(home, BIN);
  try {
    const opened = await t26.deep(home, ['open', 'page/agents']);
    out.push(`deep open page/agents exit ${opened.code}`);
    await sleep(3000);
    await app.capture(join(HERE, `${SIDE}-agents-empty.png`));
    const dir = join(t26.rootOf(home), 'agents');
    mkdirSync(dir, { recursive: true });
    const written: Record<string, unknown> = {};
    for (const name of SERVERS) {
      written[name] = { spec: { transport: 'stdio' } };
      const at = Date.now();
      writeFileSync(join(dir, 'servers.json'), JSON.stringify(written));
      let ms: number | undefined;
      while (Date.now() - at < 10_000) {
        if (await shows(app, name)) { ms = Date.now() - at; break; }
        await sleep(20);
      }
      out.push(`${name}: ${ms === undefined ? 'not shown in 10 s' : `shown ${ms} ms after the write`}`);
      await sleep(2500);
    }
    await app.capture(join(HERE, `${SIDE}-agents-servers.png`));
  } finally {
    await app.stop();
    await t26.stopHub(hub);
    await t26.cleanup();
    writeFileSync(join(HERE, `${SIDE}-drive.out`), `${out.join('\n')}\n`);
  }
});
