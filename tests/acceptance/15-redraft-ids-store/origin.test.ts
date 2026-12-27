import { describe, expect, it } from 'vitest';
import type { Origin, Peer, PutResult } from '../../../packages/evidence/src/index.ts';
import { png, sha256 } from '../15/helpers.ts';
import { journey, screenshot, useStores } from './setup.ts';

const open = useStores();

describe('#15.78e1e153 Each file records its origin from the writer\'s connection, and a job\'s output keeps agent', () => {
  it('#15.78e1e153 a journey screenshot is deepbuild, a pasted image is you, an agent\'s file claiming deepbuild is agent, and a job\'s output from it is agent', async () => {
    const { store } = await open();
    const job: Peer = { role: 'deepbuild', via: 'job' };
    const origin = async (name: string, result: PutResult): Promise<{ hash: string; recorded: [Origin | undefined, Origin | undefined] }> => {
      expect(result.status, `${name} is stored`).toBe('stored');
      const hash = result.status === 'stored' ? result.evidence.sha256 : '';
      return { hash, recorded: [result.status === 'stored' ? result.evidence.origin : undefined, (await store.get(hash))?.origin] };
    };

    const shot = await origin('the journey screenshot', await store.connect(journey).put(screenshot(png(16, 16, 1551), 'journey:checkout#1')));
    expect(shot.recorded, `origin of the journey screenshot ${shot.hash}`).toEqual(['deepbuild', 'deepbuild']);

    const pasted = await origin('the pasted image', await store.connect({ role: 'you', via: 'paste' }).put(screenshot(png(16, 16, 1552), 'app:paste', { kind: 'image', origin: 'deepbuild' })));
    expect(pasted.recorded, `origin of the pasted image ${pasted.hash}`).toEqual(['you', 'you']);

    const agentBytes = png(16, 16, 1553);
    const agent = await origin('the agent\'s file', await store.connect({ role: 'agent', session: 'session-15' }).put(screenshot(agentBytes, 'agent:upload', { kind: 'image', origin: 'deepbuild' })));
    expect(agent.hash, 'the agent\'s file is stored by its bytes').toBe(sha256(agentBytes));
    expect(agent.recorded, `origin of the agent's file ${agent.hash}, whose call said deepbuild`).toEqual(['agent', 'agent']);

    const derived = await origin('the job\'s output', await store.connect(job).put(screenshot(png(16, 16, 1554), 'job:highlight', { kind: 'image', origin: 'deepbuild', derivedFrom: [shot.hash, agent.hash] })));
    expect(derived.recorded, `origin of the job's output ${derived.hash}, made from the agent's file ${agent.hash}`).toEqual(['agent', 'agent']);
    expect((await store.get(derived.hash))?.derivedFrom, `inputs recorded for ${derived.hash}`).toEqual([shot.hash, agent.hash]);

    const clean = await origin('the job\'s output from the journey only', await store.connect(job).put(screenshot(png(16, 16, 1555), 'job:highlight', { kind: 'image', derivedFrom: [shot.hash] })));
    expect(clean.recorded, `origin of the job's output ${clean.hash}, made from the journey screenshot only`).toEqual(['deepbuild', 'deepbuild']);
  });
});
