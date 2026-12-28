import { spawn, type ChildProcess } from 'node:child_process';

const RELEASE_MS = 10_000;

export class Awake {
  private readonly holders = new Set<string>();
  private child: ChildProcess | undefined;
  private release: NodeJS.Timeout | undefined;

  get held(): boolean {
    return this.holders.size > 0;
  }

  hold(holder: string): void {
    this.holders.add(holder);
    clearTimeout(this.release);
    this.release = undefined;
    if (this.child || process.platform !== 'darwin') return;
    const child = this.child = spawn('/usr/bin/caffeinate', ['-i', '-w', String(process.pid)], { stdio: 'ignore' });
    const gone = () => { if (this.child === child) this.child = undefined; };
    child.on('error', gone).on('exit', gone);
  }

  end(holder: string): void {
    if (!this.holders.delete(holder) || this.held) return;
    clearTimeout(this.release);
    this.release = setTimeout(() => this.stop(), RELEASE_MS).unref();
  }

  stop(): void {
    clearTimeout(this.release);
    this.release = undefined;
    const child = this.child;
    this.child = undefined;
    child?.kill('SIGTERM');
  }
}
