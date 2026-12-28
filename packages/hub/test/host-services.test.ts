import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { HostServices } from '../src/host-services.js';

let dir: string;
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function servicesOn(listening: { address: string; port: number }[], asked: string[]): HostServices {
  dir = mkdtempSync(join(tmpdir(), 'deep-host-services-'));
  return new HostServices({
    root: dir, now: Date.now, named: (host) => host, listening: async () => listening, gpus: async () => 2, ssh: () => [],
    raise: async (_source, ask) => { asked.push(String(ask.question)); return `ask:01K74FKZVK8Q2X5R7M3N9P4T6${asked.length}`; },
  });
}
const service = (endpoint: string, host: string | null, keyed = false) => ({ piece: 'acme/served', model: 'qwen', endpoint, host, keyed });
const refusal = (opened: { at: unknown } | { refused: string }): string => ('refused' in opened ? opened.refused : '');

it('reaches a model on this machine only at an http address on localhost', async () => {
  const services = servicesOn([], []);
  expect(await services.open(service('http://127.0.0.1:8000/v1', null))).toEqual({ at: { host: '127.0.0.1', port: 8000 } });
  for (const endpoint of ['http://10.0.0.5:8000/v1', 'http://models.example.com/v1', 'https://127.0.0.1:8000/v1']) {
    expect(refusal(await services.open(service(endpoint, null))), `${endpoint} is refused, naming it`).toContain(endpoint);
  }
});

it('asks once about a service that listens wider than localhost on a host, and never again after your no', async () => {
  const asked: string[] = [];
  const services = servicesOn([{ address: '0.0.0.0', port: 8000 }], asked);
  const first = refusal(await services.open(service('http://127.0.0.1:8000/v1', 'gpu-box', true)));
  expect(first).toContain('ask:01K74FKZVK8Q2X5R7M3N9P4T61');
  expect(services.answered('ask:01K74FKZVK8Q2X5R7M3N9P4T61', 'deny')).toBe(true);
  const after = refusal(await services.open(service('http://127.0.0.1:8000/v1', 'gpu-box', true)));
  expect(after).toContain('you said no to ask:01K74FKZVK8Q2X5R7M3N9P4T61');
  expect(asked.length).toBe(1);
});
