import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { hubConfig } from '../src/hub-shared.js';

const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });
const configWith = (config: unknown): string => {
  const dir = mkdtempSync(join(tmpdir(), 'utility-config-'));
  dirs.push(dir);
  writeFileSync(join(dir, 'config.json'), JSON.stringify(config));
  return dir;
};

it("reads utility_model from config.json with max_tokens 512 and timeout_ms 10000 when they're left out", () => {
  const dir = configWith({ utility_model: { kind: 'http_messages', url: 'https://models.example.test/v1', model: 'small', secret_handle: 'UTILITY_KEY' } });
  expect(hubConfig(dir).utilityModel).toEqual({ kind: 'http_messages', url: 'https://models.example.test/v1', model: 'small', secret_handle: 'UTILITY_KEY', max_tokens: 512, timeout_ms: 10_000 });
});

it('leaves utility_model unset when config.json has none or names a kind it does not speak', () => {
  expect(hubConfig(configWith({})).utilityModel).toBeUndefined();
  expect(hubConfig(configWith({ utility_model: { kind: 'agent', url: 'https://models.example.test', model: 'small' } })).utilityModel).toBeUndefined();
});
