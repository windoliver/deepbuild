import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, it } from 'vitest';
import { App, label, sleep, t26, type AxNode } from '../../../tests/acceptance/1462/helpers.ts';
import {
  childEnv, cleanup, CLI, makeHome, NODE, rootOf, script, standInHub, type Hello, type Home, type StandInHub,
} from '../../../tests/acceptance/41/app/helpers.ts';

const HERE = fileURLToPath(new URL('./', import.meta.url));
const SIDE = process.env.SHOOT_AS ?? 'after';
const BIN = process.env.SHOOT_APP ?? join(t26.REPO, 'target', 'debug', 'deep-app');
const NEEDS = JSON.parse(execFileSync(BIN, ['--hub-needs'], { encoding: 'utf8' }).trim().split('\n').at(-1)!) as { contract: string; features: string[] };
const out: string[] = [`#5446 ${SIDE} · app ${BIN} · contract ${NEEDS.contract}`];

afterAll(async () => {
  await cleanup();
  await t26.cleanup();
  writeFileSync(join(HERE, `${SIDE}-drive.out`), `${out.join('\n')}\n`);
}, 60_000);

const env = (h: Home): Record<string, string> =>
  Object.fromEntries(Object.entries(childEnv(h)).filter((e): e is [string, string] => typeof e[1] === 'string'));

function setUp(h: Home): Home {
  const version = (JSON.parse(readFileSync(join(t26.REPO, 'packages/cli/package.json'), 'utf8')) as { version: string }).version;
  execFileSync('mkdir', ['-p', join(rootOf(h.home), 'app')]);
  writeFileSync(join(rootOf(h.home), 'setup-finished.json'), JSON.stringify({ version }));
  writeFileSync(join(rootOf(h.home), 'app', 'hub.token'), 'hub-token-5446\n', { mode: 0o600 });
  script(join(h.bin, 'deep'), [
    '#!/bin/sh',
    `printf 'deep %s\\n' "$*" >> '${h.bin}/calls.log'`,
    'if [ "$1" = setup ]; then echo "DeepBuild is set up: this app\'s version is current."; exit 0; fi',
    `exec '${NODE}' '${CLI}' "$@"`,
    '',
  ].join('\n'));
  return h;
}

const calls = (h: Home): string[] => {
  const file = join(h.bin, 'calls.log');
  return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean) : [];
};

const notice = (nodes: AxNode[]): AxNode[] => nodes.filter((n) => n.identifier?.startsWith('hub-down') || n.identifier === 'hub-older');
const said = (nodes: AxNode[]): string[] =>
  nodes.filter((n) => n.identifier?.startsWith('hub-') || n.role === 'AXButton').map((n) => `${n.role} ${n.identifier ?? '-'} "${label(n) ?? n.value ?? ''}"`);

async function until(app: App, judge: (nodes: AxNode[]) => boolean, ms = 30_000): Promise<boolean> {
  const by = Date.now() + ms;
  while (Date.now() < by) {
    if (judge(await app.nodes())) return true;
    await sleep(400);
  }
  return false;
}

async function shot(name: string, app: App): Promise<void> {
  await sleep(2500);
  await app.capture(join(HERE, `${SIDE}-${name}.png`));
  out.push(`## ${name}`, ...said(await app.nodes()).map((l) => `  ${l}`));
}

async function launched(h: Home): Promise<App> {
  return App.launch(h.home, BIN, env(h));
}

it(`#5446 ${SIDE}: old hub, its primary action, and reconnecting to a matching hub`, async () => {
  const h = setUp(makeHome());
  const sock = join(rootOf(h.home), 'hub.sock');
  let hub: StandInHub = await standInHub(sock, { features: [] });
  const app = await launched(h);
  try {
    out.push(`older notice drawn: ${await until(app, (n) => notice(n).some((x) => x.identifier === 'hub-down-fix' || x.identifier === 'hub-down-update'))}`);
    await shot('older-hub', app);
    const order = (await app.nodes()).filter((n) => n.identifier === 'hub-down-update' || n.identifier === 'hub-down-fix').map((n) => n.identifier!);
    out.push(`notice controls in order: ${JSON.stringify(order)}`);
    for (const id of order) {
      const before = calls(h).length;
      const pressed = await app.pressId(id);
      await sleep(4000);
      out.push(`pressed ${id}: ${JSON.stringify(pressed)}; it ran ${JSON.stringify(calls(h).slice(before))}`);
      out.push(...notice(await app.nodes()).map((n) => `  ${n.identifier} "${label(n) ?? n.value ?? ''}"`));
      await shot(`older-hub-after-${id}`, app);
      if (calls(h).slice(before).some((c) => c.startsWith('dead-launcher'))) {
        await hub.close();
        const matching: Hello = { contract: NEEDS.contract, features: NEEDS.features };
        hub = await standInHub(sock, matching);
        out.push(`the restart's launcher ran: the old hub is replaced by one that speaks contract ${NEEDS.contract} and lists every method the app needs`);
        out.push(`notice cleared: ${await until(app, (n) => notice(n).length === 0, 60_000)}`);
        await shot('older-hub-reconnected', app);
      }
    }
  } finally {
    await app.stop();
    await hub.close();
  }
});

it(`#5446 ${SIDE}: old app`, async () => {
  const h = setUp(makeHome());
  const major = Number(NEEDS.contract.split('.')[0]) + 1;
  const hub = await standInHub(join(rootOf(h.home), 'hub.sock'), { contract: `${major}.0`, features: NEEDS.features });
  const app = await launched(h);
  try {
    out.push(`older-app screen drawn: ${await until(app, (n) => n.some((x) => x.identifier === 'hub-older' || /older than the hub/.test(label(x) ?? x.value ?? '')))}`);
    await shot('older-app', app);
  } finally {
    await app.stop();
    await hub.close();
  }
});

it(`#5446 ${SIDE}: stopped compatible service`, async () => {
  const h = setUp(makeHome());
  const app = await launched(h);
  try {
    out.push(`hub-down notice drawn: ${await until(app, (n) => n.some((x) => x.identifier === 'hub-down-fix'))}`);
    await shot('stopped-service', app);
    const before = calls(h).length;
    out.push(`pressed hub-down-fix: ${JSON.stringify(await app.pressId('hub-down-fix'))}`);
    await sleep(12_000);
    out.push(`it ran ${JSON.stringify(calls(h).slice(before))}`);
  } finally {
    await app.stop();
  }
});

it(`#5446 ${SIDE}: fresh home before Set up`, async () => {
  const h = makeHome();
  const app = await launched(h);
  try {
    out.push(`Set up shown: ${await until(app, (n) => n.some((x) => x.role === 'AXButton' && label(x) === 'Set up'))}`);
    await shot('fresh-home', app);
  } finally {
    await app.stop();
  }
});
