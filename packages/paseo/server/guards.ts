import { spawn, type ChildProcess } from 'node:child_process';
import { statSync } from 'node:fs';
import type net from 'node:net';
import { config, type Obj } from './hub.ts';
import { plant } from './plant.ts';

export interface Ruling { matched: string[]; notes?: Obj; stage?: Obj; denials: string[]; unread?: boolean }

const SHELL = new Set(plant === 'shell-unread' ? ['Bash', 'bash'] : ['Bash', 'bash', 'shell']);
const MATCH_MS = 1000;

class Matcher {
  private child: ChildProcess | undefined;
  private readonly waiting: ((ruling?: Ruling) => void)[] = [];
  readonly binary: string;
  readonly build: number;
  constructor(binary: string, build: number) {
    this.binary = binary;
    this.build = build;
  }
  private start(): ChildProcess {
    const child = spawn(this.binary, ['match'], { stdio: ['pipe', 'pipe', 'ignore'] });
    let buffer = '';
    child.on('error', () => this.stop(child));
    child.on('exit', () => this.stop(child));
    child.stdin!.on('error', () => this.stop(child));
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => {
      if (child !== this.child) return;
      buffer += chunk;
      for (let i = buffer.indexOf('\n'); i >= 0; i = buffer.indexOf('\n')) {
        const text = buffer.slice(0, i);
        buffer = buffer.slice(i + 1);
        let ruling: Ruling | undefined;
        try { ruling = JSON.parse(text) as Ruling; } catch { ruling = undefined; }
        if (!Array.isArray(ruling?.matched) || !Array.isArray(ruling.denials)) { this.stop(child); return; }
        this.waiting.shift()?.(ruling);
      }
    });
    child.unref();
    (child.stdin as unknown as net.Socket).unref();
    (child.stdout as unknown as net.Socket).unref();
    return child;
  }
  ask(call: Obj): Promise<Ruling | undefined> {
    const child = this.child ??= this.start();
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.stop(child), MATCH_MS);
      this.waiting.push((ruling) => { clearTimeout(timer); resolve(ruling); });
      child.stdin!.write(`${JSON.stringify(call)}\n`);
    });
  }
  stop(child = this.child): void {
    if (!child || child !== this.child) return;
    this.child = undefined;
    child.kill();
    for (const answer of this.waiting.splice(0)) answer();
  }
}

export class Guards {
  private matcher: Matcher | undefined;
  async read(tool: string, input: Obj, cwd: string): Promise<Ruling | undefined> {
    const binary = (config().hook as { binary?: unknown } | undefined)?.binary;
    if (typeof binary !== 'string') return undefined;
    let build: number;
    try { build = statSync(binary).mtimeMs; } catch { return undefined; }
    if (binary !== this.matcher?.binary || build !== this.matcher.build) { this.matcher?.stop(); this.matcher = new Matcher(binary, build); }
    const call = { ...(SHELL.has(tool) ? { tool_name: 'Bash', tool_input: { command: input.command } } : { tool_name: tool, tool_input: input }), cwd };
    const ruling = await this.matcher.ask(call) ?? await this.matcher.ask(call);
    return ruling && !ruling.unread ? ruling : undefined;
  }
  stop(): void {
    this.matcher?.stop();
  }
}
