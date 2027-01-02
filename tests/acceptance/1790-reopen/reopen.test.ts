import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { show } from '../138/helpers.ts';
import { CLEAN, TIMEOUT, useShows } from '../1790/helpers.ts';
import { installStubMesh, stubRunsStarted } from '../1790-reply/hub.ts';
import { useCerts } from '../309/helpers.ts';
import { cleanup } from '../806/helpers.ts';
import {
  closureRow, evaluate, installPacks, openWorld, packsRootOf, removeKeptBake, requireNetworkDenial, sceneWithPacksAndPhysics, showFirstRevision, startHubReachingOnly, stopHub,
} from './hub.ts';
import { servePacksFrom, startPackServer, type PackServer } from './server.ts';

const shows = useShows([CLEAN]);
const certs = useCerts();
let server: PackServer | undefined;

afterEach(async () => {
  await cleanup();
  await server?.close();
  server = undefined;
}, TIMEOUT);

describe('a document opened by a fresh hub with the network denied', () => {
  it('#1790.6ede9a9b with its one physics.bake entry removed, a copy of closure.scene opens with document.closure PASS, the outputs and content keys it had before the restart, 0 fetches and 0 job runs', async () => {
    requireNetworkDenial();
    const bin = shows.bin(CLEAN);
    const world = await openWorld();
    server = await startPackServer(certs(), join(world.tmp, 'packs.sock'));
    await installStubMesh(world);
    const document = await sceneWithPacksAndPhysics(world);
    servePacksFrom(server, packsRootOf(world));
    await installPacks(world);
    await showFirstRevision(world, document);

    const before = await evaluate(world, document, { bin, network: 'open' });
    const closureBefore = await closureRow(world);
    expect(closureBefore['result'], `document.closure passes before the restart: ${show(closureBefore)}`).toBe('PASS');
    const jobRunsBefore = await stubRunsStarted(world);
    const requestsBefore = server.requests.length;

    await stopHub(world);
    removeKeptBake(world, before.kept);
    await startHubReachingOnly(world, server, certs().ca);

    const after = await evaluate(world, document, { bin, network: 'denied' });
    const closureAfter = await closureRow(world);
    const jobRuns = await stubRunsStarted(world) - jobRunsBefore;
    expect(closureAfter['result'], `document.closure passes after the restart: ${show(closureAfter)}`).toBe('PASS');
    expect(after, 'every evaluated output and content key after the restart').toEqual(before);
    expect(server.requests.slice(requestsBefore), 'the pack assets the fresh hub fetched').toEqual([]);
    expect(jobRuns, 'the job processes the fresh hub started').toBe(0);
  }, TIMEOUT);
});
