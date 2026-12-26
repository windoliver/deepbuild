export class KeptLately {
  private readonly kept = new Map<string, { at: number; value: unknown }>();
  constructor(private readonly now: () => number, private readonly forMs: number) {}
  async read<T>(what: string, fresh: () => Promise<T>): Promise<T> {
    const kept = this.kept.get(what);
    if (kept && this.now() - kept.at < this.forMs) return kept.value as T;
    const value = await fresh();
    this.kept.set(what, { at: this.now(), value });
    return value;
  }
}
