import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AC2, config, control, READER, rejected, SESSIONS, SILENT, startHub, until } from './helpers.mjs';

test(`${AC2} AC2: the wiki's build gives a fake adapter that declares Claude Code's sign-in, read-only job and process its own account and captures its rejections, as Claude Code's, and gives one declaring none of them no account and no captured rejection, as pi's`, async (t) => {
  const hub = await startHub(t);
  const building = control(hub, 'wiki.build').catch((error) => ({ error: error.message }));
  const drafted = await until(() => config(hub)?.reading?.agent !== undefined && config(hub), 300);
  t.diagnostic(`config.json: ${JSON.stringify(drafted ?? null).replaceAll(hub.home, '<home>')}`);
  assert.ok(drafted, `the wiki's build drafted no reading agent into config.json in 300 s: ${JSON.stringify(await Promise.race([building, Promise.resolve('still building')]))} ${hub.stderr().slice(-1500)}`);
  const accounts = drafted.accounts ?? {};
  const shown = JSON.stringify(accounts).replaceAll(hub.home, '<home>');
  assert.deepEqual(accounts['claude-code']?.repos, [hub.repos['claude-code']], `Claude Code's account holds repos other than the one its own session worked in: ${shown}`);
  assert.deepEqual(accounts[READER]?.repos, [hub.repos[READER]], `the fake adapter ${READER}, which declares Claude Code's signIn and launch.readOnlyJob, got no account of its own with the repo its session worked in: ${shown}`);
  assert.equal(Object.values(accounts).some((a) => (a?.repos ?? []).includes(hub.repos[SILENT])), false, `the repo of the fake adapter ${SILENT}, which declares no signIn, became an account's: ${shown}`);
  const heard = await until(async () => {
    const said = await rejected(hub);
    return said.includes(SESSIONS['claude-code'].direction) && said.includes(SESSIONS[READER].direction) && said;
  }, 300);
  t.diagnostic(`rejected: ${heard ?? await rejected(hub)}`);
  assert.ok(heard, `the wiki's build captured the rejections of Claude Code's session and of the fake adapter ${READER}'s, which declares Claude Code's process, not both, in 300 s: ${await rejected(hub)}`);
  assert.equal(heard.includes(SESSIONS[SILENT].direction), false, `the wiki's build captured the rejection in the session of the fake adapter ${SILENT}, which declares no process, as it never does pi's: ${heard}`);
});
