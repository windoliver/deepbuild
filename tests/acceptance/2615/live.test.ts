import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALPHA, REPO, TERMINAL, blocked, newDir, readRecord, readingEvents, recordSetup, seedRecord, statusRecords, useShow, waitFor, withServe,
} from './helpers.ts';

const LIVE = process.env['DEEP_2615_LIVE'] === '1';
const show = LIVE ? useShow() : null;
const STATES = ['idle', 'working', 'done', 'blocked', 'error'];
const SCRUBBED = Buffer.from('scrubbed', 'utf8').toString('base64');
const PROMPT = 'Reply with the single word ok.';

function claudeBinary(): string | null {
  const named = process.env['DEEP_2615_CLAUDE'];
  if (named) return existsSync(named) ? named : null;
  const r = spawnSync('/usr/bin/which', ['claude'], { encoding: 'utf8' });
  const path = (r.stdout ?? '').trim();
  return r.status === 0 && path !== '' ? path : null;
}

function coveredVersions(): string[] {
  const facts = JSON.parse(readFileSync(join(REPO, 'adapters', 'claude-code.facts.json'), 'utf8')) as { versions?: unknown };
  return Array.isArray(facts.versions) ? facts.versions.map(String) : [];
}

const pairsOf = (body: string): Map<string, string> => {
  const m = new Map<string, string>();
  for (const part of body.split(':')) {
    const at = part.indexOf('=');
    if (at > 0) m.set(part.slice(0, at).trim(), part.slice(at + 1).trim());
  }
  return m;
};

interface CorpusReport { session: string; body: string }

function corpusFirstReports(version: string): { found: CorpusReport[]; problems: string[] } {
  const root = join(REPO, 'adapters', 'corpus', 'claude-code', version);
  const found: CorpusReport[] = [];
  const problems: string[] = [];
  if (!existsSync(root)) return { found, problems: [`the corpus has no claude-code set for ${version}`] };
  for (const session of readdirSync(root)) {
    const file = join(root, session, 'status.jsonl');
    if (!existsSync(file)) continue;
    const meta = JSON.parse(readFileSync(join(root, session, 'session.json'), 'utf8')) as Record<string, unknown>;
    if (meta['agent'] !== 'claude-code' || meta['version'] !== version || meta['surface'] !== 'terminal') { problems.push(`${session}/session.json is not a claude-code ${version} terminal session`); continue; }
    const lines = readFileSync(file, 'utf8').split('\n').filter((l) => l !== '').map((l) => JSON.parse(l) as Record<string, unknown>);
    const first = lines.find((l) => l['sent'] !== '?');
    if (!first || typeof first['sent'] !== 'string') { problems.push(`${session}/status.jsonl holds no report`); continue; }
    const pairs = pairsOf(first['sent']);
    for (const k of ['msg', 'title']) if (pairs.has(k) && pairs.get(k)!.replace(/=+$/, '') !== SCRUBBED.replace(/=+$/, '')) problems.push(`${session}/status.jsonl's first report keeps its ${k} unscrubbed`);
    found.push({ session, body: first['sent'] });
  }
  return { found, problems };
}

describe('#2615.8db5ebb7 a real Claude Code session in a terminal the hub hosts', () => {
  it('#2615.8db5ebb7 a real Claude Code session of a version its facts cover has its query answered, and its first report is in the fixture corpus with its text scrubbed (live only; BLOCKED where it cannot run)', async () => {
    if (!LIVE || !show) blocked('DEEP_2615_LIVE=1 is not set, so no real Claude Code session is started on this machine (README: The live run)');
    const claude = claudeBinary();
    if (!claude) blocked('no claude binary: DEEP_2615_CLAUDE is unset or missing, and claude is not on PATH');
    const v = spawnSync(claude, ['--version'], { encoding: 'utf8' });
    const version = /(\d+\.\d+\.\d+)/.exec(v.stdout ?? '')?.[1];
    if (!version) blocked(`claude --version printed no version: ${JSON.stringify((v.stdout ?? '') + (v.stderr ?? '')).slice(0, 200)}`);
    const covered = coveredVersions();
    if (!covered.includes(version)) blocked(`Claude Code ${version} is not a version adapters/claude-code.facts.json covers (${covered.join(', ')})`);

    const { dir, db } = newDir('live');
    const before = await seedRecord(db, false);
    const env: Record<string, string> = { HOME: process.env['HOME'] ?? dir, PATH: process.env['PATH'] ?? '/usr/bin:/bin', TERM: 'xterm-256color', LANG: 'en_US.UTF-8' };
    const answered = await withServe(show(), recordSetup(dir, db), async (s) => {
      const o = await s.call({ call: 'terminal_open', terminal: TERMINAL, session: ALPHA.id, cols: 120, rows: 36, program: { argv: [claude, PROMPT], env, cwd: REPO } }, 120_000);
      expect(o['opened'], `the session's terminal opens with Claude Code: ${JSON.stringify(o).slice(0, 400)}`).toBe(true);
      for (const k of ['host', 'program']) {
        const q = o[k] as { pid?: number } | null | undefined;
        if (q && typeof q.pid === 'number') s.known.add(q.pid);
      }
      await waitFor(async () => (await statusRecords(s)).answered > 0 && readingEvents(db, before.lastPos).length > 0, (x) => x, 180_000, 500);
      return (await statusRecords(s)).answered;
    });
    expect(answered, `Claude Code ${version} sent the OSC 7501 query and the terminal answered it`).toBeGreaterThan(0);
    const after = await readRecord(db, before);
    const firstReading = after.readings[0];
    expect(firstReading, `Claude Code ${version}'s first report reached the session's row as a reading`).toBeDefined();
    const liveState = STATES.find((st) => new RegExp(`\\b${st}\\b`).test(firstReading!));
    expect(liveState, `the first reading "${firstReading}" names one of the five states`).toBeDefined();

    const corpus = corpusFirstReports(version);
    expect(corpus.problems, `the corpus's program-status entries for claude-code ${version}`).toEqual([]);
    expect(corpus.found.length, `adapters/corpus/claude-code/${version}/<session>/status.jsonl holds the real session's first report`).toBeGreaterThan(0);
    const match = corpus.found.find((c) => pairsOf(c.body).get('state') === liveState);
    expect(match, `a corpus first report has the live session's first state ${liveState}: ${JSON.stringify(corpus.found)}`).toBeDefined();
  }, 1_200_000);
});
