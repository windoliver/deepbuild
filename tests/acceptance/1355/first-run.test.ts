import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { AC1, MINUTE, REPO, blocked, parsed, requireWindows, type Ev, type Line } from './helpers.ts';

const EVIDENCE = 'docs/evidence/1355';
const FILES = { recording: 'clean-account.mp4', run: 'clean-account.json', record: 'DeepBuild/ledger.db', call: 'watched.json' } as const;
const HAD_NONE_OF = ['agent', 'node', 'git', 'developer_tools'];
const MARKS = ['app opened', 'Set up pressed', 'box ready', 'sentence sent', 'result finished'];
const at = (name: string): string => join(REPO, EVIDENCE, name);
const sha256 = (name: string): string => createHash('sha256').update(readFileSync(at(name))).digest('hex');
const shown = (value: unknown): string => (JSON.stringify(value) ?? 'nothing').slice(0, 300);

function recordedEvents(): Ev[] {
  const db = new DatabaseSync(at(FILES.record), { readOnly: true });
  try {
    const rows = db.prepare('SELECT id, kind, data, log_pos FROM events ORDER BY log_pos').all() as { id: string; kind: string; data: string; log_pos: number }[];
    return rows.map((row) => ({ id: row.id, kind: row.kind, log_pos: Number(row.log_pos), data: parsed(row.data) ?? {} }));
  } finally {
    db.close();
  }
}

function runFailures(run: Line): string[] {
  const failures: string[] = [];
  const had = (run.had ?? {}) as Line;
  for (const thing of HAD_NONE_OF) if (had[thing] !== false) failures.push(`${FILES.run} doesn't say the account had no ${thing}: had.${thing} is ${shown(had[thing])}`);
  if (typeof run.windows !== 'string' || !run.windows) failures.push(`${FILES.run} names no Windows version: windows is ${shown(run.windows)}`);
  if (typeof run.sentence !== 'string' || !run.sentence.trim()) failures.push(`${FILES.run} holds no sentence: sentence is ${shown(run.sentence)}`);
  const marks = (Array.isArray(run.marks) ? run.marks : []) as { at_s?: unknown; what?: unknown }[];
  let last = -1;
  for (const want of MARKS) {
    const mark = marks.find((m) => String(m.what).toLowerCase() === want.toLowerCase());
    if (typeof mark?.at_s !== 'number') { failures.push(`the recording's marks hold no "${want}"`); continue; }
    if (mark.at_s < last) failures.push(`the mark "${want}" at ${mark.at_s} s comes before the mark before it`);
    last = mark.at_s;
  }
  return failures;
}

function recordFailures(all: readonly Ev[], sentence: string): string[] {
  const failures: string[] = [];
  const installed = all.filter((e) => e.kind === 'setup.step' && e.data.step === 'install').map((e) => e.data.agent);
  if (installed.length !== 1 || installed[0] !== 'claude-code') failures.push(`the account's record names ${shown(installed)} as installed by Set up, not Claude Code once`);
  const words = sentence.toLowerCase().split(/\s+/).slice(0, 3).join(' ');
  const card = all.find((e) => e.kind === 'brief.drafted' && words !== '' && JSON.stringify(e.data.brief ?? {}).toLowerCase().includes(words));
  if (!card) failures.push(`no card in the account's record carries the sentence sent, ${shown(sentence)}`);
  const result = all.find((e) => e.kind === 'workspace.created' && e.log_pos > (card?.log_pos ?? Infinity));
  if (!result) failures.push("the account's record holds no workspace made after the sentence's card, so the sentence reached no finished result");
  else if (!/^[A-Za-z]:\\/.test(String(result.data.folder))) failures.push(`the result's folder, ${shown(result.data.folder)}, isn't a Windows path, so this record wasn't made on Windows`);
  return failures;
}

describe(`${AC1} On a clean Windows account, the first run reaches the box, and a sentence reaches a finished result, as on a Mac`, () => {
  it(`${AC1} the recorded run on a clean account of the reference Windows machine went from the app's first launch to the box and from one sentence to a finished result, and a person who watched it says so`, () => {
    requireWindows();
    const missing = [FILES.recording, FILES.run, FILES.record].filter((name) => !existsSync(at(name)));
    if (missing.length) blocked(`the clean account's run on the reference Windows machine isn't recorded: ${EVIDENCE}/ lacks ${missing.join(', ')}; a person makes the run by hand and keeps it there (README: AC1)`);
    const run = parsed(readFileSync(at(FILES.run), 'utf8')) ?? {};
    const failures = [...runFailures(run), ...recordFailures(recordedEvents(), String(run.sentence ?? ''))];
    expect(failures.length, `${AC1} the recorded run isn't a clean Windows account taken from the first launch to a finished result: ${failures.join('; ')}`).toBe(0);
    const call = existsSync(at(FILES.call)) ? parsed(readFileSync(at(FILES.call), 'utf8')) : undefined;
    if (!call) return blocked(`no one has watched the recording: ${EVIDENCE}/${FILES.call} holds no call (README: AC1)`);
    const files = (call.files ?? {}) as Line;
    if (files[FILES.recording] !== sha256(FILES.recording) || files[FILES.run] !== sha256(FILES.run)) blocked(`the call in ${FILES.call} is on other bytes than ${FILES.recording} and ${FILES.run} hold now`);
    if (typeof call.who !== 'string' || !call.who || typeof call.when !== 'string' || !call.when) blocked(`the call in ${FILES.call} names no one or no time`);
    const said = ((call.calls ?? {}) as Line).AC1;
    expect(said, `${AC1} ${String(call.who)}'s call on the recording: ${shown(call.note ?? '')}`).not.toBe('fail');
    if (said !== 'pass') blocked(`${FILES.call} holds no call for AC1`);
  }, 10 * MINUTE);
});
