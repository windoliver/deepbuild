import { once } from 'node:events';
import { writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CheckSpec } from '../../../packages/conformance/src/index.ts';
import { SHELL, SHELL_OPENS, shellThatOpensATerminal, STAGE, STAGE_ENVIRONMENT, stageWhoseDownThrowsOnceTheFlagExists } from './packages.ts';
import { AC, clock, loadedIds, openHost, openWorld, releaseEntry, settled, setUp, stopRunAtCleanup, tempDir, timeOfDay, YOU } from './world.ts';

const SPEC: CheckSpec = { kind: 'probe', runner: 'report', inputs: [], depth: 'unit', oracle: 'code', contract: null };

async function freePort(): Promise<number> {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw Error('set-up: a free port');
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return address.port;
}
function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe(`${AC[6]} A package whose environment fails to stop is still unloaded, and close goes on to the rest`, () => {
  it(`${AC[6]} two loaded release packages, the first one's environment down throws: close() rejects, the second package is unloaded and the terminals closed`, async () => {
    const w = await openWorld(clock(timeOfDay('10:00:00')));
    const flag = join(tempDir('flag'), 'down-throws');
    const stage = stageWhoseDownThrowsOnceTheFlagExists(flag);
    const shell = shellThatOpensATerminal(tempDir('cwd'));
    const h = await openHost(w, { release: [releaseEntry(stage), releaseEntry(shell)] });
    await setUp(h, stage);
    await setUp(h, shell);
    const places = (await h.loaded()).map((p) => `${p.id} in the ${p.place}`);
    if (places.join(', ') !== `${STAGE} in the hub, ${SHELL} in the hub`) throw Error(`set-up: the two release packages load in the hub, the stage first: ${places.join(', ')}`);

    await h.approve(YOU, SHELL, 'run_as_you');
    const report = await h.runCheck(SHELL_OPENS, SPEC, { checkout: tempDir('checkout'), deadline: 30_000 });
    const opened = JSON.parse(report.failures[0]?.message ?? 'null') as { terminal: string; run: string; pid: number } | null;
    if (!opened || !alive(opened.pid)) throw Error(`set-up: the shell package's hosted terminal runs: ${JSON.stringify(report)}`);
    stopRunAtCleanup(w.sup, opened.run);

    const port = await freePort();
    const environment = await h.environment(STAGE_ENVIRONMENT);
    const running = await environment.up({ health: '/health', token: 'stage-runtime', warmup: 0 }, { port, token: `run-stage-${port}` }, tempDir('checkout'), 10_000);
    if (!alive(running.handle.pid)) throw Error('set-up: the stage\'s environment is up');
    writeFileSync(flag, '');

    const closed = await settled(h.close());
    expect(closed, 'close() rejects with the environment\'s failure').toMatch(/^rejected: /);
    expect(await loadedIds(h), 'the packages still loaded after close()').toEqual([]);
    expect(alive(opened.pid), 'the hosted terminal\'s process still runs after close()').toBe(false);
  }, 240_000);
});
