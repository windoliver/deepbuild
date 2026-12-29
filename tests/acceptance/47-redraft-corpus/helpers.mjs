import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const CORPUS = join(ROOT, 'adapters', 'corpus');
export const FACTS = join(ROOT, 'adapters');

const dirs = (path) => (existsSync(path) ? readdirSync(path, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort() : []);
const jsonLines = (path) => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter((text) => text.trim()).flatMap((text) => { try { return [JSON.parse(text)]; } catch { return []; } }) : []);

export function readCases(path) {
  return readFileSync(path, 'utf8').split('\n').map((text, index) => ({ text, line: index + 1 })).filter(({ text }) => text.trim()).map(({ text, line }) => ({ record: JSON.parse(text), line }));
}

export function sessions(corpus = CORPUS) {
  const out = [];
  for (const agent of dirs(corpus)) {
    for (const version of dirs(join(corpus, agent))) {
      for (const name of dirs(join(corpus, agent, version))) {
        const dir = join(corpus, agent, version, name);
        out.push({
          agent, version, name, dir, ref: `${agent}/${version}/${name}`,
          meta: JSON.parse(readFileSync(join(dir, 'session.json'), 'utf8')),
          cases: existsSync(join(dir, 'events.jsonl')) ? readCases(join(dir, 'events.jsonl')) : [],
          transcript: jsonLines(join(dir, 'transcript.jsonl')),
        });
      }
    }
  }
  return out;
}

export function tagged(tag, agent) {
  return sessions().filter((session) => agent === undefined || session.agent === agent).flatMap((session) => session.cases.map((one, index) => ({ session, index, ...one })).filter(({ record }) => record.tag === tag));
}

export function factsFiles(dir = FACTS) {
  return Object.fromEntries(readdirSync(dir).filter((name) => name.endsWith('.facts.json')).map((name) => [name.slice(0, -'.facts.json'.length), JSON.parse(readFileSync(join(dir, name), 'utf8'))]));
}

export const events = (mapped) => mapped.events.map(({ kind, data }) => ({ kind, data }));

export function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), 'corpus-47-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export function copySessions(into, refs) {
  for (const ref of refs) cpSync(join(CORPUS, ref), join(into, ref), { recursive: true });
  return into;
}

export function copyFacts(into, agents, change = () => {}) {
  mkdirSync(into, { recursive: true });
  for (const agent of agents) {
    const facts = JSON.parse(readFileSync(join(FACTS, `${agent}.facts.json`), 'utf8'));
    change(agent, facts);
    writeFileSync(join(into, `${agent}.facts.json`), JSON.stringify(facts, null, 2));
  }
  return into;
}

export function rewriteCase(file, line, change) {
  const lines = readFileSync(file, 'utf8').split('\n');
  const record = JSON.parse(lines[line - 1]);
  change(record);
  lines[line - 1] = JSON.stringify(record);
  writeFileSync(file, lines.join('\n'));
}

export function corpusCli(...args) {
  // deadline: a hung replay or check fails its test at 10 minutes instead of holding the lane to its cap
  const run = spawnSync(process.execPath, [join(ROOT, 'scripts', 'corpus.mjs'), ...args], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 30, timeout: 600_000 });
  assert.equal(run.error, undefined, `corpus.mjs ${args.join(' ')} did not finish: ${run.error?.message}`);
  const parsed = run.stdout.split('\n').flatMap((text) => { try { const value = JSON.parse(text); return value && typeof value === 'object' ? [value] : []; } catch { return []; } });
  return {
    status: run.status,
    stdout: run.stdout,
    stderr: run.stderr,
    payloads: parsed.filter((line) => line.type === 'payload'),
    summary: parsed.find((line) => line.type === 'summary'),
    failLines: run.stdout.split('\n').filter((text) => text.startsWith('FAIL')),
  };
}

export const caseOf = (lines, ref, line) => lines.filter((one) => typeof one.case === 'string' && (one.case === `${ref}/events.jsonl:${line}` || one.case.endsWith(`/${ref}/events.jsonl:${line}`)));

export function patchPaths(text, cwd) {
  const cd = text.match(/(?:^|\s)cd\s+(?:'([^']+)'|"([^"]+)"|(\S+))\s*&&/);
  const base = cd ? posix.resolve(cwd, cd[1] ?? cd[2] ?? cd[3]) : cwd;
  const found = [...text.matchAll(/^[ \t]*\*\*\*[ \t]*(?:Add File|Update File|Delete File|Move to)[ \t]*:[ \t]*(.+?)[ \t]*$/gm)].map((match) => posix.resolve(base, match[1]));
  return [...new Set(found)].sort();
}
