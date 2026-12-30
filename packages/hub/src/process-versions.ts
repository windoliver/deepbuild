import { execFile } from 'node:child_process';
import { readlink } from 'node:fs/promises';
import { basename } from 'node:path';
import type { JsonObject } from '@deepbuild/adapters/unchecked';
import { adapterOf } from './socket-adapters.js';
import { startOf } from './wire.js';

const DEADLINE_MS = 5000;

const printed = (file: string, args: string[], timeout?: number): Promise<string | null> => new Promise((done) => {
  try {
    execFile(file, args, { timeout, env: { ...process.env, LC_ALL: 'C' } }, (error, stdout) => done(error ? null : stdout));
  } catch {
    done(null);
  }
});

interface Served { start: string; program?: string; version?: string | null; sessions: Set<string> }

async function programOf(pid: number): Promise<string | undefined> {
  const exe = await readlink(`/proc/${pid}/exe`).catch(() => undefined);
  if (exe || process.platform !== 'darwin') return exe;
  return /^n(\/.*)$/m.exec(await printed('/usr/sbin/lsof', ['-w', '-a', '-p', String(pid), '-d', 'txt', '-Fn']) ?? '')?.[1];
}

export class ProcessVersions {
  private readonly byPid = new Map<number, Served>();
  private readonly asked = new Map<string, Promise<string | null>>();

  constructor(private readonly agent: string, private readonly unchecked: (session: string, text: string) => void) {}

  read(pid: number): { version?: string; covered?: boolean } | undefined {
    const served = this.byPid.get(pid);
    if (!served?.program) return undefined;
    if (!served.version) return {};
    const facts = adapterOf(this.agent)?.facts as JsonObject | undefined;
    return { version: served.version, covered: Array.isArray(facts?.versions) && facts.versions.includes(served.version) };
  }

  heard(pid: number, session: string, starting: boolean): void {
    const served = this.byPid.get(pid);
    if (served?.program) served.sessions.add(session);
    if (!served || starting) void this.ask(pid, session).catch(() => undefined);
  }

  private async ask(pid: number, session: string): Promise<void> {
    const start = await startOf(pid);
    if (start && this.byPid.get(pid)?.start === start) return;
    const program = start ? await programOf(pid) : undefined;
    const binary = ((adapterOf(this.agent)?.facts as JsonObject | undefined)?.process as JsonObject | undefined)?.binary;
    if (!start) return void this.byPid.delete(pid);
    let served = this.byPid.get(pid);
    if (served?.start !== start) this.byPid.set(pid, (served = { start, sessions: new Set(), ...(program && basename(program) === binary ? { program } : {}) }));
    if (!served.program) return;
    served.sessions.add(session);
    const key = `${served.program}\0${start}`;
    let answer = this.asked.get(key);
    if (!answer) {
      answer = printed(served.program, ['--version'], DEADLINE_MS).then((out) => /(\d+\.\d+\.\d+[\w.-]*)/.exec(out ?? '')?.[1] ?? null);
      this.asked.set(key, answer);
    }
    const version = await answer;
    if (served.version !== undefined) return;
    served.version = version;
    if (version === null) for (const s of served.sessions) this.unchecked(s, `This session's ${this.agent} version is not checked: \`${served.program} --version\` gave no version within ${DEADLINE_MS / 1000} s, so its holds stay on until a hook's payload lacks a field its rollout's version lists, which turns them watch-only.`);
  }
}
