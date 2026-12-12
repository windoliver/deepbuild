import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { deepHookContract, hidingHome, hubHello, namesSession, readsPass, recordedEvents, runDeepHook, sendHookLine, sessionPayloads, startPlantedHub, untilRecorded } from './helpers.mjs';

const majorOf = (contract) => Number(String(contract).split('.')[0]);
const namesVersion = (text, version) => new RegExp(`(^|[^0-9.])${version.replace('.', '\\.')}([^0-9.]|$)`).test(text);

test('#1334.33ca60cb a session whose deep-hook is older than the hub\'s contract gets a clear refusal naming both contracts at each hook, and nothing of it is recorded, so nothing reads PASS', { timeout: 600_000 }, async (t) => {
  const hub = await startPlantedHub(t, 'contract-major-ahead');
  const hello = await hubHello(hub);
  const hookContract = deepHookContract();
  assert.ok(
    hello && /^\d+\.\d+$/.test(String(hello.contract)) && majorOf(hello.contract) > majorOf(hookContract),
    `BLOCKED: the planted hub contract-major-ahead should speak a contract a major ahead of deep-hook's ${hookContract}; its hello: ${JSON.stringify(hello)?.slice(0, 400)}`,
  );
  const hubContract = String(hello.contract);

  const session = randomUUID();
  const ran = [];
  for (const [event, payload] of sessionPayloads(hub, session)) ran.push(await runDeepHook(hub, event, payload));
  const shown = ran.map((r) => `${r.event}: exit ${r.code}${r.timedOut ? ' (timed out)' : ''}, stderr ${JSON.stringify(hidingHome(r.stderr, hub.home).slice(0, 500))}`).join('\n');
  const unrefused = ran.filter((r) => !(/contract/i.test(r.stderr) && namesVersion(r.stderr, hubContract) && namesVersion(r.stderr, hookContract)));
  assert.deepEqual(
    unrefused.map((r) => r.event), [],
    `every hook of the session gets a refusal that says the contracts differ, naming the hub's ${hubContract} and deep-hook's ${hookContract}:\n${shown}`,
  );

  const witness = randomUUID();
  await sendHookLine(hub, 'SessionStart', { session_id: witness, transcript_path: `${hub.home}/${witness}.jsonl`, cwd: hub.work, hook_event_name: 'SessionStart', source: 'startup' });
  const events = await untilRecorded(hub, witness);
  assert.ok(events.some((e) => namesSession(e, witness)), 'BLOCKED: a hook line sent straight to the hub after the session was never recorded, so the record could not be read as caught up');
  const after = await recordedEvents(hub);

  const ofSession = after.filter((e) => namesSession(e, session));
  assert.deepEqual(
    ofSession.map((e) => e.kind), [],
    `nothing of the session whose deep-hook speaks ${hookContract} is in the record of the hub that speaks ${hubContract}:\n${hidingHome(JSON.stringify(ofSession).slice(0, 1500), hub.home)}`,
  );
  const passes = after.filter(readsPass);
  assert.deepEqual(passes.map((e) => e.id), [], `no verdict in the record reads PASS:\n${hidingHome(JSON.stringify(passes).slice(0, 1500), hub.home)}`);
});
