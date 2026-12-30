import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { byId, Drive, drawnText, idsStarting, KIT_RECORD, openAsksOf, tempFolder, viewKit, VIEWS, writeTenAsks } from './helpers.mjs';

const ID = '#2027.816920b5';

async function installedInReplica(view) {
  const folder = tempFolder('install');
  const { file, asks } = writeTenAsks(folder);
  const drive = await Drive.start(folder);
  try {
    const launched = await drive.launch({ from: 'fixture', fixture: file, replaces: 'needs-you', panel: join(VIEWS, view) });
    await drive.waitMs(500);
    return { launched, snapshot: await drive.see(), asks };
  } finally {
    await drive.stop();
  }
}

function assertShippedNeedsYouInUse({ launched, snapshot, asks }, view) {
  assert.equal(launched.kit?.result, 'fail', `installing ${view} in the replica runs needs-you@1 and reports it failed: ${JSON.stringify(launched.kit ?? null)}`);
  assert.ok([asks[0].handle, openAsksOf(KIT_RECORD)[0].handle].includes(launched.kit?.names), `the install's needs-you@1 failure names the oldest open ask of the record it ran on, not ${launched.kit?.names}`);
  assert.ok(byId(snapshot, 'heading:needs-you'), 'the list still has the shipped Needs you heading');
  assert.deepEqual(idsStarting(snapshot, 'ask:').map((n) => n.id).filter((id) => /^ask:[0-9A-Z]{26}$/.test(id)), asks.map((a) => a.handle), 'the shipped Needs you draws every open ask\'s row, oldest first');
  assert.ok(!drawnText(snapshot).includes('Asks for you'), `${view} is not drawn in place of Needs you`);
}

test(`${ID} a replacement Needs you that leaves out the oldest open ask fails needs-you@1, naming that ask, and the shipped Needs you stays in use`, async () => {
  const oldest = openAsksOf(KIT_RECORD)[0];
  const kit = viewKit(join(VIEWS, 'hides-oldest'));
  assert.deepEqual([kit.status, kit.verdict?.result, kit.verdict?.names], [1, 'fail', oldest.handle], `deep-replica --view-kit needs-you@1 on hides-oldest: ${kit.said}`);
  assertShippedNeedsYouInUse(await installedInReplica('hides-oldest'), 'hides-oldest');
});

test(`${ID} a replacement Needs you that answers an ask from its own button instead of the question card fails needs-you@1, naming the ask, and the shipped Needs you stays in use`, async () => {
  const oldest = openAsksOf(KIT_RECORD)[0];
  const kit = viewKit(join(VIEWS, 'answers-from-own-button'));
  assert.deepEqual([kit.status, kit.verdict?.result, kit.verdict?.names], [1, 'fail', oldest.handle], `deep-replica --view-kit needs-you@1 on answers-from-own-button: ${kit.said}`);
  assertShippedNeedsYouInUse(await installedInReplica('answers-from-own-button'), 'answers-from-own-button');
});
