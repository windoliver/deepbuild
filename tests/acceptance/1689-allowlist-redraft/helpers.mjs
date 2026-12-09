import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const AC3 = '#1689.4556b56f';
export const CHECKOUT = fileURLToPath(new URL('../../../', import.meta.url));
const LINT = join(CHECKOUT, 'tests/agent-name-branches.test.mjs');
const ALLOWLIST = join(CHECKOUT, 'tests/agent-name-branches.json');
const ADAPTER_WORDS = {
  'claude-code': /claude/i,
  claude: /claude/i,
  codex: /codex/i,
  pi: /\bpi\b/i,
  paseo: /paseo/i,
  cursor: /cursor/i,
  opencode: /opencode/i,
  grok: /grok/i,
};

export const readAllowlist = () => JSON.parse(readFileSync(ALLOWLIST, 'utf8'));

export function hubBranches(t) {
  const out = mkdtempSync(join(tmpdir(), 'deep-1689-ac3-'));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const file = join(out, 'branches.json');
  const script = [
    `const { writeFileSync } = await import('node:fs');`,
    `const { branches } = await import(${JSON.stringify(pathToFileURL(LINT).href)});`,
    `const found = branches(${JSON.stringify(CHECKOUT)});`,
    `writeFileSync(${JSON.stringify(file)}, JSON.stringify(Object.fromEntries(Object.entries(found).map(([form, keys]) => [form, Object.fromEntries(keys)]))));`,
  ].join('\n');
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith('NODE_TEST')) delete env[key];
  spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: out, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return JSON.parse(readFileSync(file, 'utf8'));
}

export const branchList = (found) => Object.entries(found).flatMap(([form, keys]) => Object.keys(keys).map((key) => ({ form, key })));

export const reasonOf = (allowlist, form, key) => {
  const reason = allowlist.reasons?.[form]?.[key];
  return typeof reason === 'string' && reason.trim() !== '' ? reason : null;
};

export const namedAgents = (key) => [...key.matchAll(/'([a-z-]+)'/g)].map(([, name]) => name).filter((name) => name in ADAPTER_WORDS);

export const reasonNames = (reason, agent) => ADAPTER_WORDS[agent].test(reason);
