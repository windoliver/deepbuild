import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { expect, it } from 'vitest';
import { shipped } from '../src/index.js';

const route = shipped().get('codex').routeAtStart!;
const quiet = fc.array(fc.constantFrom('model = "o3"', 'model_provider = "openai"', '[tui]', '[mcp_servers.docs]', 'command = "npx"', '[[skills]]'), { maxLength: 5 });
const quote = fc.constantFrom('', '"', "'");
const moving = fc.oneof(
  fc.tuple(fc.constantFrom('profile', 'openai_base_url', 'chatgpt_base_url', 'oss_provider'), quote).map(([key, q]) => `${q}${key}${q} = "x"`),
  fc.tuple(fc.constantFrom('profiles', 'model_providers'), quote).map(([key, q]) => `${q}${key}${q}.fast.model = "x"`),
  fc.tuple(fc.constantFrom('[', '[['), fc.constantFrom('profiles', 'model_providers'), quote, fc.constantFrom('', '.fast')).map(([open, key, q, rest]) => `${open}${q}${key}${q}${rest}${open === '[' ? ']' : ']]'}`),
);

function inHome<T>(write: (home: string) => void, read: (home: string) => T): T {
  const home = mkdtempSync(join(tmpdir(), 'codex-keys-'));
  try {
    write(home);
    return read(home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

it('reads a Codex route as moved when any one moving key or table stands anywhere among quiet lines', () => {
  fc.assert(fc.property(quiet, moving, fc.nat(), fc.constantFrom('', '  '), (lines, line, at, indent) => {
    const text = [...lines.slice(0, at % (lines.length + 1)), indent + line, ...lines.slice(at % (lines.length + 1))].join('\n');
    const read = inHome((home) => writeFileSync(join(home, 'config.toml'), `${text}\n`), (home) => route({ CODEX_HOME: home }));
    expect(read).toEqual({ OPENAI_BASE_URL: false, model_provider: true });
  }), { includeErrorInReport: true });
});

it('reads a Codex config that is missing as the default provider and one that cannot be read as moved', () => {
  expect(inHome(() => undefined, (home) => route({ CODEX_HOME: home }))).toEqual({ OPENAI_BASE_URL: false, model_provider: false });
  expect(inHome((home) => mkdirSync(join(home, 'config.toml')), (home) => route({ CODEX_HOME: home }))).toEqual({ OPENAI_BASE_URL: false, model_provider: true });
});
