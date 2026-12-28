import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { registry, type Schema } from '@deepbuild/contracts';
import { describe, expect, it } from 'vitest';
import { ID, REPO } from './helpers.ts';

const API = 'packages/contracts/extension-api.json';

interface Entry { method: string; params?: Schema }

const published = (): Entry[] => JSON.parse(readFileSync(join(REPO, API), 'utf8')) as Entry[];

function judged(method: string, params: unknown): string[] {
  const entry = published().find((e) => e.method === method);
  if (!entry?.params) return [`${API} lists no params for ${method}`];
  const held = registry([{ name: method, schema: entry.params }]).validate(method, params);
  return held.ok ? [] : held.issues.map((i) => `${method}: ${JSON.stringify(i)}`);
}

const ITEM: Schema = { type: 'object', properties: { price: { type: 'number' } }, required: ['price'], additionalProperties: false };

const accepted = [
  { method: 'deep.store', what: "a store's quota", params: { kind: 'ext.stocks.alert', declared: { generation: 1, schema: ITEM, quota: { bytes: 4096 } } } },
  { method: 'deep.registerIndex', what: "an index's fill", params: { name: 'mine', index: { slot: 'index@1', revision: 1 } } },
  { method: 'deep.registerCheck', what: "a check's readings", params: { type: 'ext.stocks.fresh', options: { readings: ['ext.stocks.prices'] } } },
] as const;

const controls = [
  { method: 'deep.store', params: { kind: 'ext.stocks.alert', declared: { generation: 1, schema: ITEM } } },
  { method: 'deep.registerCheck', params: { type: 'ext.stocks.fresh' } },
  { method: 'deep.registerChannel', params: { name: 'pager', channel: { slot: 'channel@1', revision: 1, kind: 'chat' } } },
] as const;

describe(`${ID.api} the published extension API takes the calls the host accepts`, () => {
  it(`${ID.api} a deep.store call with a quota, a deep.registerIndex call with its fill and a deep.registerCheck call with readings each validate against the method's params in ${API}`, () => {
    const control = controls.flatMap(({ method, params }) => judged(method, params));
    expect(control, `the calls the published API already describes validate, so the check reads params as the host's arguments`).toEqual([]);
    const refused = accepted.flatMap(({ method, what, params }) => judged(method, params).map((line) => `${what} (${JSON.stringify(params)}) fails the published shape: ${line}`));
    expect(refused, 'calls the host accepts that the published API refuses').toEqual([]);
  });
});
