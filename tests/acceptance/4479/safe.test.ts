import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { answerOnTrustedPath, call, hubHome, hubRunning, startHub, stopHub, waitFor, type Hub, type Line } from './helpers.ts';

const AC_SAFE = '#4479.1c09098d';
const AC_PLANTED = '#4479.c0c5255a';

function corruptDisk(root: string): void {
  mkdirSync(join(root, 'extensions', 'acme', 'broken', '1.0.0-x'), { recursive: true });
  writeFileSync(join(root, 'extensions', 'installed.json'), '{"acme/broken": {"id": "acme/broken", "version": "1.0.0", "folder": ');
  writeFileSync(join(root, 'extensions', 'acme', 'broken', '1.0.0-x', 'deepbuild.json'), '{ "id": "acme/broken", "version": ');
  writeFileSync(join(root, 'extensions', 'acme', 'broken', '1.0.0-x', 'index.js'), 'throw Error("never runs");\n');
  mkdirSync(join(root, 'packs', 'refused'), { recursive: true });
  writeFileSync(join(root, 'packs', 'acme-broken.json'), '{"ref": "acme/broken@1", "digest": ');
}

async function safeHubOverCorruptDisk(): Promise<Hub> {
  const at = hubHome();
  corruptDisk(at.root);
  const hub = await startHub(at, true);
  if ('failed' in hub) throw Error(`deep hub run --safe over a corrupted installed.json, packs/ and extension folder didn't start: ${hub.failed}`);
  return hub;
}

async function anAskAnswered(hub: Hub): Promise<{ raised: Line; card: Line; answered: string; row: Line | undefined }> {
  const raised = await call(hub, 'app', 'agents.propose', { via: 'app', server: { name: 'dh4479-probe', transport: 'stdio', command: process.execPath, args: ['-e', '0'] }, agents: ['claude-code'] });
  if (raised.error) return { raised, card: {}, answered: `agents.propose was refused: ${JSON.stringify(raised.error)}`, row: undefined };
  const ask = String(raised.result.ask);
  const card = await call(hub, 'app', 'ask.card', { ask });
  const answered = await answerOnTrustedPath(hub, ask, 'deny');
  const row = await waitFor(async () => {
    const inbox = await call(hub, 'app', 'inbox.read', {});
    const found = ((inbox.result?.asks ?? []) as Line[]).find((r) => r.ask === ask);
    return found && found.status === 'closed' ? found : undefined;
  }, 30_000);
  return { raised, card, answered, row };
}

it(`${AC_SAFE} deep hub run --safe over a corrupted installed.json, packs/ entry and extension manifest prints its ready line, answers hub.health and inbox.read, and an ask raised on it is shown and answered on the trusted path`, async () => {
  const hub = await safeHubOverCorruptDisk();
  try {
    expect(hub.ready.safe, `the ready line says safe mode: ${JSON.stringify(hub.ready)}`).toBe(true);
    const health = await call(hub, 'app', 'hub.health', {});
    expect(health.error, `hub.health answers: ${JSON.stringify(health)}`).toBeUndefined();
    const inbox = await call(hub, 'app', 'inbox.read', {});
    expect(inbox.error, `inbox.read answers: ${JSON.stringify(inbox)}`).toBeUndefined();
    const { raised, card, answered, row } = await anAskAnswered(hub);
    expect(raised.error, `an ask is raised on the safe hub: ${JSON.stringify(raised)}`).toBeUndefined();
    expect(card.error, `its card is shown: ${JSON.stringify(card)}`).toBeUndefined();
    expect(answered, 'its answer on the trusted path counts').toBe('');
    expect(row?.status, `the inbox reads it closed by your answer: ${JSON.stringify(row)}`).toBe('closed');
    expect(hubRunning(hub), `the safe hub still runs: ${hub.stderr().slice(-1500)}`).toBe(true);
  } finally {
    await stopHub(hub);
  }
}, 600_000);

it(`${AC_PLANTED} the safe-mode test fails when the --safe hub doesn't boot over the corrupted installed.json, packs/ and extension folder`, async () => {
  const at = hubHome();
  corruptDisk(at.root);
  const hub = await startHub(at, true);
  try {
    expect('failed' in hub ? hub.failed : '', 'deep hub run --safe over the corrupted disk boots').toBe('');
  } finally {
    if (!('failed' in hub)) await stopHub(hub);
  }
}, 300_000);
