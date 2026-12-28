// A socket's owned state, shared by the server's read, reply and shutdown paths (#2330).
import type net from 'node:net';
import { isRecord } from '@deepbuild/contracts/json';
import { line } from './wire.js';

/** A person's connection (#1337) reads only what that person may see. */
export type Role = 'hook' | 'app' | 'cli' | 'mcp' | 'person' | 'waiter';

export interface Peer { pid: number; start: string; unproved?: true }
export const processNamed = (named: unknown): Peer | undefined =>
  isRecord(named) && Number.isSafeInteger(named.pid) && typeof named.start === 'string' ? { pid: named.pid as number, start: named.start } : undefined;

export class Conn {
  role: Role | undefined;
  name = '';
  session: string | null = null;
  parent: Peer | undefined;
  /** For a deep mcp, the folder it runs in: which known worktree's spec an unbound deep_search reads. */
  cwd: string | undefined;
  /** For an app or cli connection, the process its hello names as its own: the peer check starts there. */
  peer: Peer | undefined;
  peered: Promise<void> | undefined;
  /** The person whose credential the connection presented (#1337); none for the owner. */
  person: string | undefined;
  credential: string | undefined;
  /**
   * A connection over the network listener (#1338), with the ID of the key its TLS handshake proved, if any: it says
   * hello first, with a credential bound to that key, or it gets nothing.
   */
  remote: { key: string | undefined } | undefined;
  /** The host whose link the connection came in on (#999): its hooks' events carry it. */
  host: string | undefined;
  /** A network connection that carries hooks its machine spooled while the link was down (#1338), one per line. */
  spool = false;
  first = true;
  done = false;
  settled = false;
  /** A waiter's connection: its close tells the core the waiter is gone. */
  waiter = false;
  queue: Promise<void> = Promise.resolve();
  pending: Buffer[] = [];
  size = 0;
  readonly subs = new Set<string>();
  /** Its deep mcp calls in flight, each `<connection>:<call ID>`: a cancel or the connection's close tells the core their caller is gone (#1923). */
  readonly calls = new Set<string>();
  readonly at = Date.now();
  constructor(readonly id: number, readonly sock: net.Socket) {}
  write(o: object): void {
    if (!this.done && this.sock.writable) this.sock.write(line(o));
  }
  settle(reply: string, sent?: (error?: Error | null) => void): void {
    this.settled = true;
    this.sock.end(reply, sent);
  }
  end(): void {
    if (this.done) return;
    this.done = true;
    this.sock.end();
  }
  learnPeer(named: Peer | undefined, coreStarted: Promise<unknown>, ask: (fd: number | undefined) => Promise<Peer | undefined>): Promise<void> {
    this.peered = coreStarted.then(() => this.lendSocket(ask)).catch(() => named && { ...named, unproved: true as const }).then((peer) => { this.peer = peer; });
    return this.peered;
  }
  async lendSocket<T>(ask: (fd: number | undefined) => Promise<T>): Promise<T> {
    const handle = (this.sock as unknown as { _handle?: { fd?: number; setBlocking?: (blocking: boolean) => number } })._handle;
    try {
      return await ask(handle?.fd);
    } finally {
      handle?.setBlocking?.(false);
    }
  }
}
