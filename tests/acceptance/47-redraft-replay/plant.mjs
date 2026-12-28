import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
export const CORPUS = join(ROOT, 'adapters', 'corpus');
export const FACTS = join(ROOT, 'adapters');
export const AGENTS = ['claude-code', 'codex'];
export const NEW = { 'claude-code': '2.1.999', codex: '0.999.0' };

const made = [];
export const scratch = (name) => {
  const dir = mkdtempSync(join(tmpdir(), `deep-47-${name}-`));
  made.push(dir);
  return dir;
};
export const cleanup = () => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
};

export const facts = (agent) => JSON.parse(readFileSync(join(FACTS, `${agent}.facts.json`), 'utf8'));

export function corpus(...args) {
  const out = spawnSync(process.execPath, ['scripts/corpus.mjs', ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 29, timeout: 10 * 60_000 }); // deadline: one replay or check of the whole corpus, held to 2 minutes by #47; turns a hang into a failure
  const text = out.stdout ?? '';
  const json = text.split('\n').flatMap((line) => {
    try {
      const value = JSON.parse(line);
      return value && typeof value === 'object' ? [value] : [];
    } catch {
      return [];
    }
  });
  return {
    status: out.status,
    error: out.error,
    text,
    stderr: out.stderr ?? '',
    json,
    fails: text.split('\n').filter((line) => line.startsWith('FAIL corpus:')),
    summary: json.filter((line) => line.type === 'summary').at(-1),
    payload: (ref) => json.find((line) => line.type === 'payload' && line.case === ref),
    payloads: (prefix) => json.filter((line) => line.type === 'payload' && line.session?.startsWith(prefix)),
    session: (ref) => json.find((line) => line.type === 'session' && line.session === ref),
    sessions: (prefix) => json.filter((line) => line.type === 'session' && line.session?.startsWith(prefix)),
  };
}

export const readCases = (dir) => readFileSync(join(dir, 'events.jsonl'), 'utf8').split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));

export function writeSession(root, agent, version, name, cases, transcriptFrom) {
  const dir = join(root, agent, version, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'events.jsonl'), `${cases.map((one) => JSON.stringify(one)).join('\n')}\n`);
  writeFileSync(join(dir, 'session.json'), `${JSON.stringify({ schema: 'corpus.session@1', agent, version, surface: 'terminal', recorded: '2026-12-27', scenario: name }, null, 2)}\n`);
  const transcript = join(transcriptFrom, 'transcript.jsonl');
  writeFileSync(join(dir, 'transcript.jsonl'), existsSync(transcript) ? readFileSync(transcript, 'utf8') : '');
  return `${agent}/${version}/${name}`;
}

export function widen(value, from, to) {
  if (Array.isArray(value)) {
    const items = value.map((item) => widen(item, from, to));
    return items.includes(from) && !items.includes(to) ? [...items, to] : items;
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [key, inner] of Object.entries(value)) {
      out[key] = widen(inner, from, to);
      if (key === from) out[to] = widen(structuredClone(inner), from, to);
    }
    return out;
  }
  return value;
}

export function widenedFacts() {
  const dir = scratch('facts');
  for (const name of readdirSync(FACTS).filter((file) => file.endsWith('.facts.json'))) cpSync(join(FACTS, name), join(dir, name));
  for (const agent of AGENTS) {
    const file = facts(agent);
    writeFileSync(join(dir, `${agent}.facts.json`), `${JSON.stringify(widen(file, file.versions.at(-1), NEW[agent]), null, 2)}\n`);
  }
  return dir;
}

export function copiedCorpus(name, withNew) {
  const dir = scratch(name);
  cpSync(CORPUS, dir, { recursive: true });
  if (withNew) {
    for (const agent of AGENTS) {
      const from = facts(agent).versions.at(-1);
      const target = join(dir, agent, NEW[agent]);
      cpSync(join(dir, agent, from), target, { recursive: true });
      for (const session of readdirSync(target, { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
        const meta = join(target, session.name, 'session.json');
        if (existsSync(meta)) writeFileSync(meta, `${JSON.stringify({ ...JSON.parse(readFileSync(meta, 'utf8')), version: NEW[agent] }, null, 2)}\n`);
      }
    }
  }
  return dir;
}
