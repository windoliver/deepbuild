import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Canvas } from '../../../packages/hub/src/canvas.ts';
import { mcp } from '../../../packages/hub/test/hub.ts';

type Obj = Record<string, any>;

const FAMILIES = ['figure2d', 'scene3d', 'physics', 'motion', 'play'];
const INIT = { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'acceptance-4411', version: '0' } };

let home = '';
let reader: ReturnType<typeof mcp>;
let canvas: Canvas;
let served = 0;

beforeAll(async () => {
  home = realpathSync(mkdtempSync('/tmp/examples-4411-'));
  reader = mcp(home, home, false);
  await reader.request('initialize', INIT);
  canvas = new Canvas('/nonexistent-evidence');
});

afterAll(() => {
  reader.close();
  canvas.close();
  rmSync(home, { recursive: true, force: true });
});

const nextDocId = (): string => `01JB4411${String(++served).padStart(18, '0')}`;

const kindsIn = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.flatMap(kindsIn);
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value as Obj).flatMap(([key, inner]) => (key === 'kind' && typeof inner === 'string' ? [inner] : []).concat(kindsIn(inner)));
};

const internalKinds = (document: unknown): string[] => kindsIn(document).filter((kind) => /^(test|fixture)\./.test(kind));

async function judge(document: Obj): Promise<{ outcome: unknown; issues: unknown[]; internal: string[] }> {
  const doc = nextDocId();
  const world = { sessions: [{ id: 'S', thread: 'S', name: 'Session S' }], record: {}, file: {}, docs: [doc] };
  const { reply } = await canvas.call(world, { call: 'deep_show', session: 'S', doc, document, include: ['issues'] });
  return { outcome: reply['outcome'], issues: (reply['issues'] ?? []) as unknown[], internal: internalKinds(document) };
}

const passes = (verdict: Awaited<ReturnType<typeof judge>>): boolean => verdict.outcome === 'presented' && verdict.issues.length === 0 && verdict.internal.length === 0;

const dot = (extra: Obj = {}, kind = 'circle@1'): Obj => ({
  format: 1,
  profile: 'figure',
  title: 'Dot',
  description: 'One accent dot.',
  size: [640, 360],
  requires: { modules: { marks2d: '^1' } },
  items: { dot: { id: 'dot', kind, name: 'Dot', order: 'a0', params: { center: [320, 180], r: 60, paint: { fill: { role: 'accent' } } }, ...extra } },
});

async function read(uri: string): Promise<Obj> {
  return reader.request('resources/read', { uri });
}

describe('deep://examples/<family> with the hub stopped', () => {
  it('resources/list names every example family alongside the deep://codes pages', async () => {
    const listed = ((await reader.request('resources/list', {})).result.resources as Obj[]).map((r) => r.uri as string);
    expect(listed).toEqual(expect.arrayContaining(FAMILIES.map((family) => `deep://examples/${family}`)));
    expect(listed.some((uri) => uri.startsWith('deep://codes/'))).toBe(true);
  });

  for (const family of FAMILIES) {
    it(`${family} reads as JSON that passes the live canvas check with no test or fixture kinds`, async () => {
      const reply = await read(`deep://examples/${family}`);
      expect(reply.error, JSON.stringify(reply.error)).toBeUndefined();
      const document = JSON.parse(reply.result.contents[0].text) as Obj;
      const verdict = await judge(document);
      expect(verdict).toEqual({ outcome: 'presented', issues: [], internal: [] });
    });
  }

  it('an unknown example is an MCP error naming every available example URI', async () => {
    const reply = await read('deep://examples/nonexistent');
    expect(reply.result).toBeUndefined();
    expect(typeof reply.error?.message).toBe('string');
    for (const family of FAMILIES) expect(reply.error.message).toContain(`deep://examples/${family}`);
  });
});

describe('the judge on planted documents', () => {
  it('passes a known-valid minimal figure', async () => {
    expect(passes(await judge(dot()))).toBe(true);
  });

  it('fails a document carrying an unknown field', async () => {
    expect(passes(await judge(dot({ unplanned_field: 1 })))).toBe(false);
  });

  it('fails a document using the test.slab@3 kind', async () => {
    expect(passes(await judge(dot({}, 'test.slab@3')))).toBe(false);
  });
});
