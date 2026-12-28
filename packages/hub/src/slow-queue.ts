const AGED_AFTER = 1;

export class SlowQueue<T extends { claim: string; personOpened?: boolean; check?: { on_base?: string } }> {
  private places = new Map<string, T>();
  private readonly seats = new Map<string, number>();
  private readonly kept = new Map<string, string>();
  private readonly passed = new Map<string, number>();
  private last = 0;

  get(key: string): T | undefined {
    return this.places.get(key);
  }
  has(key: string): boolean {
    return this.places.has(key);
  }
  values(): IterableIterator<T> {
    return this.places.values();
  }
  [Symbol.iterator](): IterableIterator<[string, T]> {
    return this.places.entries();
  }
  set(key: string, place: T): void {
    const queued = this.places.has(key);
    this.places.set(key, place);
    if (queued) return;
    const by = this.kept.get(key);
    this.kept.delete(key);
    if (by !== undefined && by !== place.claim) this.unseat(key);
    if (!this.seats.has(key)) this.seats.set(key, ++this.last);
    this.places = new Map([...this.places].sort(([a], [b]) => this.seats.get(a)! - this.seats.get(b)!));
  }
  inStartOrder(): [string, T][] {
    const first = (key: string, e: T): number => (e.personOpened ? 0 : 3) + ((this.passed.get(key) ?? 0) >= AGED_AFTER ? 0 : e.check?.on_base === 'fails' ? 1 : 2);
    return [...this.places].sort(([a, x], [b, y]) => first(a, x) - first(b, y));
  }
  started(key: string): void {
    const seat = this.seats.get(key);
    if (seat !== undefined) for (const [other, at] of this.seats) if (at < seat) this.passed.set(other, (this.passed.get(other) ?? 0) + 1);
    this.delete(key);
  }
  delete(key: string): void {
    this.places.delete(key);
    this.unseat(key);
    this.kept.delete(key);
  }
  replaced(key: string, by: string): void {
    this.places.delete(key);
    this.kept.set(key, by);
  }
  private unseat(key: string): void {
    this.seats.delete(key);
    this.passed.delete(key);
  }
}
