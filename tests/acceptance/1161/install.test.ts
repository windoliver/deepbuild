import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packageDigest, type ExtensionHost } from '../../../packages/extension-host/src/index.ts';
import { hubWorld, run, setConfirm } from './hub.ts';
import { clock, ID, installAndLoad, memoryStore, openHost, openWorld, pkg, routedClient, SET_ALERT, STOCKS, STOCKS_GRANT, t } from './helpers.ts';

const envelopeDigest = (dir: string): string => (JSON.parse(readFileSync(join(dir, 'deepbuild.json'), 'utf8')) as { digest: string }).digest;
async function bareHost(plant?: string): Promise<ExtensionHost> {
  const w = await openWorld(clock(t('10:00:00')));
  return openHost(w, { secrets: memoryStore(), http: routedClient({}).client, ...(plant ? { plant } : {}) });
}
function changedCopy(): string {
  const dir = pkg('stocks', { schedule: false });
  appendFileSync(join(dir, 'index.ts'), '\nexport const changedAfterItsBuild = true;\n');
  expect(packageDigest(dir), 'the copy no longer matches its envelope digest').not.toBe(envelopeDigest(dir));
  return dir;
}
async function refusedNamingStocks(h: ExtensionHost, dir: string): Promise<void> {
  const refused = await h.install({ from: dir, builtBy: null, grant: STOCKS_GRANT }).then(() => null, (e: unknown) => String((e as Error)?.message ?? e));
  expect(refused, `${STOCKS}, changed after its envelope digest, is refused at install`).not.toBeNull();
  expect(refused, `the refusal names ${STOCKS}`).toContain(STOCKS);
  expect((await h.installed()).map((p) => p.id), `${STOCKS} isn't installed`).not.toContain(STOCKS);
}
const holding = (rows: Awaited<ReturnType<ExtensionHost["tally"]>>): number => rows.filter((r) => r.package === STOCKS)
  .reduce((n, r) => n + r.handlers + r.schedules + r.leases + r.processes + Object.values(r.slots).reduce((a: number, b) => a + Number(b), 0) + Object.values(r.chords).reduce((a: number, b) => a + Number(b), 0), 0);
const stocksActions = async (h: ExtensionHost): Promise<string[]> => (await h.actions()).filter((a) => a.extension === STOCKS).map((a) => a.action);

describe(`AC1 ${ID.ac1} deep install shows stocks' source and permissions before anything loads; a changed copy is refused, naming it; a failed start exposes no action; 20 enables and disables leave no listener; an installer trusting the digest fails, naming the package`, () => {
  it('AC1 deep install prints stocks\' source and permissions before anything loads: with the OS confirmation cancelled nothing of stocks reaches deep-actions, and confirmed it installs', async () => {
    const w = await hubWorld([]);
    await w.agent.initialize('deep-actions');
    const dir = pkg('stocks', { schedule: false });
    setConfirm(w.hub, 'cancelled');
    const cancelled = await run(['install', dir], w.home);
    expect(cancelled.stdout, 'the source is shown').toContain(`Source: ${dir}`);
    expect(cancelled.stdout, 'the package and its digest are shown').toMatch(/test\/stocks@1\.0\.0, digest d1:[0-9a-f]{64}/);
    expect(cancelled.stdout, 'the permissions are shown').toContain('Permissions:');
    expect(cancelled.stdout, 'its access words are shown').toMatch(/access: .*hosts/);
    expect(cancelled.stdout, 'its actions are shown').toMatch(/actions: .*ext\.stocks\.set_alert.*ext\.stocks\.send_summary/);
    expect(cancelled.code, `nothing is installed while the OS confirmation is cancelled: ${cancelled.stdout}${cancelled.stderr}`).not.toBe(0);
    const before = await w.agent.callTool('deep-actions', 'find_actions', { query: 'alert' });
    expect(JSON.stringify(before.value), 'no action of stocks reaches deep-actions before the install is confirmed').not.toContain('ext.stocks.');

    setConfirm(w.hub, 'confirmed');
    const confirmed = await run(['install', dir], w.home);
    expect(confirmed.code, `${confirmed.stdout}${confirmed.stderr}`).toBe(0);
    const out = confirmed.stdout;
    expect(out.indexOf('Permissions:'), 'the permissions come before the install').toBeGreaterThan(out.indexOf(`Source: ${dir}`));
    expect(out.indexOf('Installed test/stocks@1.0.0'), 'stocks installs after its permissions are shown').toBeGreaterThan(out.indexOf('Permissions:'));
    const after = await w.agent.callTool('deep-actions', 'find_actions', { query: 'alert' });
    expect(JSON.stringify(after.value), 'set_alert reaches deep-actions once installed').toContain(SET_ALERT);
  }, 300_000);

  it('AC1 a copy of stocks changed after its envelope digest was written is refused at install, naming test/stocks', async () => {
    await refusedNamingStocks(await bareHost(), changedCopy());
  }, 120_000);

  it('AC1 (wrong program) an installer trusting the envelope digest installs the changed copy and fails, naming test/stocks', async () => {
    const h = await bareHost('trusts-envelope-digest');
    await expect(refusedNamingStocks(h, changedCopy())).rejects.toThrow(STOCKS);
  }, 120_000);

  it('AC1 a version of stocks whose start throws exposes no action and no schedule', async () => {
    const h = await bareHost();
    const p = await h.install({ from: pkg('stocks', { throwAtStart: true }), builtBy: null, grant: STOCKS_GRANT });
    const checked = await h.check(p).catch(() => ({ passed: false }));
    const load = checked.passed ? await h.load(p) : null;
    expect(load?.status ?? 'not loaded', 'the version whose start throws doesn\'t load').not.toBe('loaded');
    expect(await stocksActions(h), 'it exposes no action').toEqual([]);
    expect((await h.schedules()).filter((r) => r.extension === STOCKS).map((r) => r.name), 'it exposes no schedule').toEqual([]);
    const called = await h.callAction({ action: SET_ALERT, target: { handle: `ext:${STOCKS}`, version: '1.0.0' }, input: { symbol: 'NVDA', above: 200 }, caller: { writer: 'app', actor: 'you', scope: 'you' } });
    expect(called.status, `set_alert isn't callable: ${JSON.stringify(called)}`).not.toBe('done');
  }, 120_000);

  it('AC1 stocks enabled and disabled 20 times leaves no listener: after each disable nothing of it is held, and the last enable holds what the first did', async () => {
    const h = await bareHost();
    const p = await installAndLoad(h, pkg('stocks'), STOCKS_GRANT);
    const first = (await h.tally()).filter((r) => r.package === STOCKS).map(({ calls: _calls, ...held }) => held);
    expect(holding(await h.tally()), 'loaded, stocks holds its handlers, schedule and process').toBeGreaterThan(0);
    for (let i = 1; i <= 20; i++) {
      await h.disable(STOCKS);
      expect(holding(await h.tally()), `disable ${i}: nothing of stocks is held`).toBe(0);
      expect(await stocksActions(h), `disable ${i}: no action of stocks is offered`).toEqual([]);
      const load = await h.load(p);
      expect(load.status, `enable ${i}: ${JSON.stringify(load)}`).toBe('loaded');
    }
    const last = (await h.tally()).filter((r) => r.package === STOCKS).map(({ calls: _calls, ...held }) => held);
    expect(last, 'the 21st load holds what the first did, no more').toEqual(first);
  }, 300_000);
});
