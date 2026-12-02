export class SlowQueue<T extends { claim: string; personOpened?: boolean; check?: { on_base?: string } }> {
  private places = new Map<string, T>();
  private readonly seats = new Map<string, number>();
  private readonly kept = new Map<string, string>();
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
    if (by !== undefined && by !== place.claim) this.seats.delete(key);
    if (!this.seats.has(key)) this.seats.set(key, ++this.last);
    this.places = new Map([...this.places].sort(([a], [b]) => this.seats.get(a)! - this.seats.get(b)!));
  }
  inStartOrder(): [string, T][] {
    const first = (e: T): number => (e.personOpened ? 0 : 2) + (e.check?.on_base === 'fails' ? 0 : 1);
    return [...this.places].sort(([, a], [, b]) => first(a) - first(b));
  }
  delete(key: string): void {
    this.places.delete(key);
    this.seats.delete(key);
    this.kept.delete(key);
  }
  replaced(key: string, by: string): void {
    this.places.delete(key);
    this.kept.set(key, by);
  }
}
