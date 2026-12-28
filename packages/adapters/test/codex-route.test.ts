import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { expect, it } from 'vitest';
import { shipped } from '../src/index.js';

const quiet = fc.constantFrom(
  'model = "o3"',
  'approval_policy = "on-request"',
  'matrix = [\n  ["a", "b"],\n  ["c"],\n]',
  'instructions = """\n[keep it short]\n"""',
  '[tui]',
  '[mcp_servers.docs]',
  'command = "npx"',
  '[[skills]]',
);
const key = fc.constantFrom('model_provider', '"model_provider"', "'model_provider'");
const name = fc.constantFrom('openai', 'ollama', 'azure', 'oss');
const provider = fc.tuple(key, name, fc.boolean(), fc.constantFrom('', '  ')).map(([k, n, literal, indent]) => ({
  text: `${indent}${k} = ${literal ? `'${n}'` : `"${n}"`}`,
  name: n,
}));
const config = fc.array(fc.oneof(quiet.map((text) => ({ text, name: undefined })), provider), { maxLength: 8 });

it('reads a Codex route as moved exactly when some provider line, under any key quoting and wherever it stands, names other than openai', () => {
  const route = shipped().get('codex').routeAtStart!;
  fc.assert(fc.property(config, (lines) => {
    const home = mkdtempSync(join(tmpdir(), 'codex-route-'));
    try {
      writeFileSync(join(home, 'config.toml'), `${lines.map((line) => line.text).join('\n')}\n`);
      const moved = lines.some((line) => line.name !== undefined && line.name !== 'openai');
      expect(route({ CODEX_HOME: home })).toEqual({ OPENAI_BASE_URL: false, model_provider: moved });
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  }), { includeErrorInReport: true });
});
