interface Table {
  lease(caller: { holder: string }, resource: { host: string; kind: string; key: string }, mode: 'exclusive'): Promise<{ status: string; lease?: { id: string } }>;
}

export class Turns {
  private readonly waiting: { holder: string; key: string; granted: (lease: string) => void; failed: (error: unknown) => void }[] = [];
  private serving: Promise<void> = Promise.resolve();
  constructor(private readonly table: Table, private readonly kind: string) {}

  take(holder: string, key: string): Promise<string> {
    const turn = new Promise<string>((granted, failed) => this.waiting.push({ holder, key, granted, failed }));
    this.wake();
    return turn;
  }

  wake(): void {
    this.serving = this.serving.then(async () => {
      while (this.waiting.length) {
        const next = this.waiting[0]!;
        const got = await this.table.lease({ holder: next.holder }, { host: 'local', kind: this.kind, key: next.key }, 'exclusive').catch((error: unknown) => {
          this.waiting.shift();
          next.failed(error);
          return undefined;
        });
        if (!got) continue;
        if (got.status !== 'granted' || !got.lease) return;
        this.waiting.shift();
        next.granted(got.lease.id);
      }
    }).catch(() => undefined);
  }
}
