import type { HookMeta } from './wire.js';

type Waiting = { id: string; release: () => void; queued: Promise<void> };

export class LiveOrder {
  private readonly chains = new Map<string, Promise<void>>();
  private readonly waiting = new Map<string, Waiting[]>();

  chained(session: string): boolean {
    return this.chains.has(session);
  }

  wait(meta: HookMeta, own: Promise<unknown> | undefined): { replayed: Promise<void>; queued: () => void } | undefined {
    if (!own && !this.chains.has(meta.session)) return undefined;
    let release!: () => void, joined!: () => void;
    const released = new Promise<void>((resolve) => { release = resolve; });
    const entry: Waiting = { id: meta.id, release, queued: new Promise<void>((resolve) => { joined = resolve; }) };
    this.waiting.set(meta.session, [...(this.waiting.get(meta.session) ?? []), entry]);
    void entry.queued.then(() => {
      const left = (this.waiting.get(meta.session) ?? []).filter((w) => w !== entry);
      if (left.length) this.waiting.set(meta.session, left);
      else this.waiting.delete(meta.session);
    });
    const replayed = Promise.all([this.chains.get(meta.session), Promise.race([own, released])]).then(() => undefined);
    this.chains.set(meta.session, replayed);
    const done = () => { if (this.chains.get(meta.session) === replayed) this.chains.delete(meta.session); };
    replayed.then(done, done);
    return { replayed, queued: () => { release(); joined(); } };
  }

  async earlierFirst(meta: HookMeta): Promise<void> {
    const waiting = this.waiting.get(meta.session) ?? [];
    const going = waiting.slice(0, waiting.findLastIndex((w) => w.id < meta.id) + 1);
    for (const w of going) w.release();
    await Promise.all(going.map((w) => w.queued));
  }
}
