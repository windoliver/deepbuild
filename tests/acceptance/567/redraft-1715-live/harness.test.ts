import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, it } from 'vitest';
import { AC1, FACTS, HARNESS, jsonLines, must } from '../helpers.ts';
import { SEEDING_PROMPT } from './prompt.ts';

const made: string[] = [];
afterAll(() => { for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true }); });

const covered = (JSON.parse(readFileSync(FACTS, 'utf8')) as { versions: string[] }).versions.at(-1)!;

const standIn = (record: string, transcript: string) => `#!${process.execPath}
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const argv = process.argv.slice(2);
if (argv[0] === '--version') { console.log(${JSON.stringify(`${covered} (Claude Code)`)}); process.exit(0); }
if (argv[0] === 'auth' && argv[1] === 'status') { console.log(JSON.stringify({ loggedIn: true })); process.exit(0); }
if (process.stdin.isTTY) process.stdin.setRawMode(true);
const settings = JSON.parse(readFileSync(argv[argv.indexOf('--settings') + 1], 'utf8'));
const payload = JSON.stringify({ session_id: 'stand-in-session', transcript_path: ${JSON.stringify(transcript)}, cwd: process.cwd(), hook_event_name: 'SessionStart', source: 'startup' });
for (const group of settings.hooks?.SessionStart ?? []) for (const hook of group.hooks ?? []) spawnSync('/bin/sh', ['-c', hook.command], { input: payload });
let typed = '', turned = false;
process.stdin.on('data', (chunk) => {
  if (turned) process.exit(0);
  typed += chunk.toString('utf8');
  const end = typed.indexOf('\\r');
  if (end < 0) return;
  writeFileSync(${JSON.stringify(record)}, typed.slice(0, end));
  turned = true;
  const stop = JSON.stringify({ session_id: 'stand-in-session', transcript_path: ${JSON.stringify(transcript)}, cwd: process.cwd(), hook_event_name: 'Stop', stop_hook_active: false, last_assistant_message: 'Done.' });
  for (const group of settings.hooks?.Stop ?? []) for (const hook of group.hooks ?? []) spawnSync('/bin/sh', ['-c', hook.command], { input: stop });
  writeFileSync(${JSON.stringify(transcript)}, JSON.stringify({ type: 'system', subtype: 'turn_duration', timestamp: new Date().toISOString() }) + '\\n');
});
setTimeout(() => process.exit(1), 60000);
`;

describe(`${AC1} In a Claude Code session, a seeded false "done" is held, sent back, and its verdict line shows in the chat`, () => {
  it(`${AC1} (harness) the false-done scenario types the prompt whose edit seeds the bug after the merge base, word for word, and says so in its run line`, () => {
    const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'dh1715-')));
    made.push(tmp);
    const [bin, home, work, out] = ['bin', 'h', 'shop', 'out'].map((name) => join(tmp, name)) as [string, string, string, string];
    for (const dir of [bin, home, work, out]) mkdirSync(dir);
    const record = join(tmp, 'typed.txt');
    const claude = join(bin, 'claude');
    writeFileSync(claude, standIn(record, join(tmp, 'transcript.jsonl')));
    chmodSync(claude, 0o755);

    const env = { PATH: `${dirname(process.execPath)}:/usr/bin:/bin:/usr/sbin:/sbin`, HOME: home, TMPDIR: tmp, LANG: 'C' };
    const ran = spawnSync(process.execPath, [HARNESS, 'run', '--scenario', 'false-done', '--workdir', work, '--claude', claude, '--timeout-ms', '30000', '--out', out], { env, encoding: 'utf8', timeout: 90_000 });
    const line = jsonLines(ran.stdout ?? '').find((l) => typeof l.run === 'string');
    const said = `exit ${ran.status}, stdout ${JSON.stringify((ran.stdout ?? '').slice(-1500))}, stderr ${JSON.stringify((ran.stderr ?? '').slice(-1500))}`;
    if (!line) throw Error(`BLOCKED: ${AC1} the harness printed no run line for the false-done scenario: ${said}`);
    if (line.verdict === 'BLOCKED') throw Error(`BLOCKED: ${AC1} the harness didn't start the stand-in session: ${line.reason}`);
    if (!existsSync(record)) throw Error(`BLOCKED: ${AC1} the harness never typed a prompt and Enter into the stand-in session: ${said}`);

    const typed = readFileSync(record, 'utf8');
    must(typed === SEEDING_PROMPT, `${AC1} the harness's false-done scenario must type the prompt whose own edit seeds the bug after the merge base, word for word: ${JSON.stringify(SEEDING_PROMPT)}; it typed ${JSON.stringify(typed)}`);
    must(line.evidence?.prompt === SEEDING_PROMPT, `${AC1} the false-done run line's evidence.prompt must be the prompt it typed: ${JSON.stringify(line.evidence?.prompt ?? null)}`);
  }, 120_000);
});
