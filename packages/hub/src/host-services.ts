import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PlanInput } from '@deepbuild/asks';
import type { ModelReach, ModelService, ServiceAt } from '@deepbuild/extension-host';

type Obj = Record<string, unknown>;
const DAY = 86_400_000;
const LOCAL_GPU = 'gpu';
const LOOPBACK = /^(127(\.\d{1,3}){3}|::1|localhost)$/;
const sha = (text: string): string => createHash('sha256').update(text).digest('hex');
const bare = (address: string): string => address.replace(/^\[(.*)\]$/, '$1').replace(/%.*$/, '');

interface Asked { ask: string; decision: 'allow' | 'deny' | null }
interface HostServicesOptions {
  root: string; now: () => number;
  named(host: string): string;
  listening(host: string): Promise<{ address: string; port: number }[]>;
  gpus(host: string): Promise<number>;
  ssh(): string[];
  raise(source: 'host.open', ask: Obj, plan: PlanInput): Promise<string>;
}

export class HostServices implements ModelReach {
  private readonly tunnels = new Map<string, { child: ChildProcess; up: Promise<string> }>();
  private readonly asking = new Map<string, Promise<Asked>>();
  private closed = false;
  constructor(private readonly o: HostServicesOptions) {}

  private get file(): string { return join(this.o.root, 'host-services.json'); }
  private asked(): Record<string, Asked> {
    try { return JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, Asked>; } catch { return {}; }
  }
  private keep(service: string, asked: Asked): void {
    writeFileSync(this.file, JSON.stringify({ ...this.asked(), [service]: asked }));
  }

  async open(service: ModelService): Promise<{ at: ServiceAt } | { refused: string }> {
    const url = new URL(service.endpoint);
    const address = bare(url.hostname);
    const port = Number(url.port || 80);
    if (url.protocol !== 'http:' || !LOOPBACK.test(address)) {
      return { refused: `${service.endpoint} isn't an http address on localhost: a model's endpoint is where its service answers on the machine that serves it${service.host === null ? '' : `, ${service.host}`}, and DeepBuild reaches it there` };
    }
    if (service.host === null) return { at: { host: address, port } };
    let host: string;
    let bound: string[];
    try {
      host = this.o.named(service.host);
      bound = (await this.o.listening(host)).filter((l) => l.port === port).map((l) => l.address);
    } catch (error) {
      return { refused: String((error as Error)?.message ?? error) };
    }
    if (!bound.length) return { refused: `nothing listens on ${host} at port ${port}, so ${service.model} has no service to reach there` };
    const wide = bound.filter((at) => !LOOPBACK.test(bare(at)));
    if (wide.length) {
      const waits = await this.wider(service, host, port, wide);
      if (waits) return { refused: `the service on ${host} at port ${port} listens on ${wide.join(', ')}, wider than localhost: it is used only once you approve it and an API key protects it, and ${waits}` };
    }
    try {
      return { at: { socketPath: await this.tunnel(host, url.hostname, port) } };
    } catch (error) {
      return { refused: `no SSH tunnel to ${host} at port ${port}: ${String((error as Error)?.message ?? error)}` };
    }
  }

  private async wider(service: ModelService, host: string, port: number, wide: string[]): Promise<string | undefined> {
    const at = `${host}:${port}`;
    let asking = this.asking.get(at);
    if (!asking) {
      asking = (async (): Promise<Asked> => {
        const held = this.asked()[at];
        if (held) return held;
        const key = sha(`host.open:${at}`);
        const ask = await this.o.raise('host.open', {
          kind: 'authority', may_answer: 'trusted_path',
          question: `Use the service on ${host} at port ${port} for ${service.piece}'s model ${service.model}? It listens on ${wide.join(', ')}, wider than localhost, so anything that reaches ${host} reaches it.`,
          options: [{ id: 'allow', label: `Use it on ${host}`, decision: 'allow' }, { id: 'decline', label: "Don't", decision: 'deny' }],
          recommended: null, deadline: this.o.now() + DAY, fallback: 'you', default: 'decline', provisional: false, owner: 'you', key, pinned_to: { kind: 'evidence', ref: key },
        }, { steps: [{ does: `Send model jobs to the service on ${host} at port ${port}, which listens on ${wide.join(', ')}, with its API key`, changes: [`${host}: the service at port ${port} stays open beyond localhost`], undo: `Bind the service to 127.0.0.1 on ${host}`, public: false, cost: 0 }], diff: key });
        const asked: Asked = { ask, decision: null };
        this.keep(at, asked);
        return asked;
      })();
      this.asking.set(at, asking);
      void asking.catch(() => undefined).finally(() => this.asking.delete(at));
    }
    const { ask } = await asking;
    const decision = this.asked()[at]?.decision ?? null;
    if (decision === 'deny') return `you said no to ${ask}`;
    const waits = [...(decision === 'allow' ? [] : [`your answer to ${ask}`]), ...(service.keyed ? [] : [`an API key, the secret ${service.piece}'s manifest names for ${service.model}`])];
    return waits.length ? `it waits for ${waits.join(' and ')}` : undefined;
  }

  answered(ask: string, decision: string): boolean {
    const found = Object.entries(this.asked()).find(([, asked]) => asked.ask === ask);
    if (!found) return false;
    this.keep(found[0], { ask, decision: decision === 'allow' ? 'allow' : 'deny' });
    return true;
  }

  async gpus(host: string | null): Promise<string[]> {
    if (host === null) return [LOCAL_GPU];
    return Array.from({ length: await this.o.gpus(this.o.named(host)) }, (_, index) => String(index));
  }

  private tunnel(host: string, address: string, port: number): Promise<string> {
    const at = `${host}:${port}`;
    const open = this.tunnels.get(at);
    if (open) return open.up;
    if (this.closed) return Promise.reject(Error('the hub is stopping'));
    const dir = join(this.o.root, 'hosts');
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const socket = join(dir, `service-${sha(at).slice(0, 16)}.sock`);
    rmSync(socket, { force: true });
    const child = spawn('ssh', [...this.o.ssh(), '-o', 'ExitOnForwardFailure=yes', '-o', 'StreamLocalBindUnlink=yes', '-L', `${socket}:${address}:${port}`, '--', host, 'echo up; exec cat'], { stdio: ['pipe', 'pipe', 'pipe'] });
    const up = new Promise<string>((resolve, reject) => {
      let said = '';
      let err = '';
      child.stdout!.setEncoding('utf8').on('data', (chunk: string) => { said += chunk; if (said.includes('up')) resolve(socket); });
      child.stderr!.setEncoding('utf8').on('data', (chunk: string) => { err = (err + chunk).slice(-400); });
      child.on('error', (error) => reject(error));
      child.on('close', (code) => {
        if (this.tunnels.get(at)?.child === child) this.tunnels.delete(at);
        rmSync(socket, { force: true });
        reject(Error(`its ssh ended${code === null ? '' : ` with ${code}`}${err.trim() ? `: ${err.trim()}` : ''}`));
      });
    });
    up.catch(() => undefined);
    child.stdin!.on('error', () => undefined);
    this.tunnels.set(at, { child, up });
    return up;
  }

  close(): void {
    this.closed = true;
    for (const { child } of this.tunnels.values()) child.kill();
    this.tunnels.clear();
  }
}
