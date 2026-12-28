import { expect, it } from 'vitest';
import { TINY, answerOnTrustedPath, call, digestOf, hubEvents, hubHome, hubRunning, startHub, stopHub, tinyPackage, waitFor, type Hub, type Line } from './helpers.ts';

const AC = '#4479.6eb2dba5';
const VIEW = 'tiny.board';
const KIND = 'ext.tiny.probe';

async function step(hub: Hub, method: string, params: Line): Promise<Line> {
  const reply = await call(hub, 'cli', method, params, 300_000);
  expect(reply.error, `${method} answers on the hub socket: ${JSON.stringify(reply.error ?? {}).slice(0, 800)}`).toBeUndefined();
  return reply.result as Line;
}
const lastPos = async (hub: Hub): Promise<number> => (await hubEvents(hub)).reduce((n, e) => Math.max(n, Number(e.log_pos)), 0);
async function cardsFor(hub: Hub, since: number): Promise<Line[]> {
  return (await hubEvents(hub)).filter((e) => e.kind === 'ask.created' && Number(e.log_pos) > since && JSON.stringify(e.data).includes(TINY));
}
async function viewVersion(hub: Hub): Promise<string | undefined> {
  const views = await call(hub, 'app', 'views.installed', {});
  return ((views.result?.views ?? []) as Line[]).find((v) => v.name === VIEW && v.extension === TINY)?.version as string | undefined;
}

async function shipped(hub: Hub, version: string, crashes: boolean): Promise<{ cards: Line[]; activated: Line }> {
  const from = await tinyPackage(version, crashes);
  const since = await lastPos(hub);
  const staged = await step(hub, 'extension.stage', { from, digest: await digestOf(from), built_by: 'agent' });
  const handle = String(staged.stage ?? staged.id ?? TINY);
  const verified = await step(hub, 'extension.verify', { stage: handle, id: TINY, version });
  expect(verified.passed ?? verified.status === 'verified', `${TINY}@${version}'s sandbox conformance and contract kit pass: ${JSON.stringify(verified).slice(0, 800)}`).toBe(true);
  const cards = await waitFor(async () => { const c = await cardsFor(hub, since); return c.length ? c : undefined; }, 30_000) ?? [];
  expect(cards.length, `verifying ${TINY}@${version} raises exactly one approval card: ${JSON.stringify(cards).slice(0, 800)}`).toBe(1);
  expect(await answerOnTrustedPath(hub, String(cards[0]!.data.ask ?? cards[0]!.data.handle ?? `ask:${cards[0]!.id}`), 'allow'), 'your yes on the trusted path counts').toBe('');
  const activated = await step(hub, 'extension.activate', { stage: handle, id: TINY, version });
  expect((await cardsFor(hub, since)).length, `${TINY}@${version} raised no card past the one approval`).toBe(1);
  return { cards, activated };
}

it(`${AC} an agent-built view + check package goes through extension.stage, extension.verify (sandbox conformance and contract kit), one approval card and extension.activate, hot-loading with no hub restart, and v2 that crashes after load is rolled back to v1 on its own`, async () => {
  const at = hubHome();
  const hub = await startHub(at, false);
  if ('failed' in hub) throw Error(`BLOCKED: deep hub run didn't start: ${hub.failed}`);
  try {
    const { pid, start } = hub.ready;
    await shipped(hub, '1.0.0', false);
    expect(await waitFor(async () => (await viewVersion(hub)) === '1.0.0' || undefined, 60_000), `${VIEW} of ${TINY}@1.0.0 is shown with no hub restart`).toBe(true);
    const kinds = await call(hub, 'cli', 'checks.kinds', {});
    expect(JSON.stringify(kinds.result ?? kinds.error), `${KIND} is a check kind once v1 is activated`).toContain(KIND);
    await shipped(hub, '2.0.0', true);
    const rolledBack = await waitFor(async () => {
      const events = await hubEvents(hub);
      const back = events.some((e) => /roll/.test(String(e.kind)) && JSON.stringify(e.data).includes(TINY));
      return back && (await viewVersion(hub)) === '1.0.0' ? true : undefined;
    }, 120_000);
    expect(rolledBack, `${TINY}@2.0.0 crashed after load and ${TINY}@1.0.0 is back on its own, its rollback on the record: view at ${String(await viewVersion(hub))}`).toBe(true);
    const health = await call(hub, 'cli', 'hub.health', {});
    expect(health.error, 'the hub still answers').toBeUndefined();
    expect(hubRunning(hub), 'the hub never restarted').toBe(true);
    const again = await call(hub, 'cli', 'hub.health', {});
    expect(again.hello?.start ?? start, 'the hub that answers is the one that started').toBe(start);
    expect(again.result?.pid ?? pid, 'the hub that answers has the pid it started with').toBe(pid);
  } finally {
    await stopHub(hub);
  }
}, 900_000);
