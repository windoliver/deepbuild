import { rmSync } from 'node:fs';
import { message, Overran, type HostFiles } from './host-shared.js';
import type { Entry, Ext } from './host-types.js';
import type { Plant } from './plants.js';

export interface Binding { chord: string; view: string; action: string; extension: string; version: string; holder: Ext | null }

const FILE = 'keymap.json';
const KEPT = 'previous.json';

export class Keymap {
  readonly bindings: Binding[] = [];
  constructor(private readonly files: HostFiles, private readonly plant: Plant | undefined) {
    if (plant === 'restores-chords-then-loads') for (const b of Object.values(files.read<Binding>(FILE))) this.bindings.push({ ...b, holder: null });
  }
  keysRefusal(ext: Ext, view: string, keys: unknown): string | null {
    if (keys === undefined) return null;
    if (!Array.isArray(keys)) return `${view}'s keys is a list of { chord, action }`;
    const actions = ext.manifest.actions ?? [];
    for (const k of keys as { chord?: unknown; action?: unknown }[]) {
      if (typeof k?.chord !== 'string' || !k.chord) return `${view} binds a key with no chord`;
      if (typeof k.action !== 'string' || !actions.includes(k.action)) return `${view} binds ${k.chord} to ${String(k.action)}, which isn't an action ${ext.entry.id}'s manifest declares`;
    }
    return null;
  }
  bind(ext: Ext, view: string, keys: { chord: string; action: string }[] | undefined): void {
    if (ext.mode !== 'loaded') return;
    for (let i = this.bindings.length - 1; i >= 0; i--) if (this.bindings[i]!.holder === ext && this.bindings[i]!.view === view) this.bindings.splice(i, 1);
    for (const k of keys ?? []) this.bindings.push({ chord: k.chord, view, action: k.action, extension: ext.entry.id, version: ext.entry.version, holder: ext });
    if (this.plant === 'restores-chords-then-loads') this.files.save(FILE, Object.fromEntries(this.bindings.map(({ holder: _, ...b }, i) => [i, b])));
  }
  drop(ext: Ext): void {
    if (this.plant === 'binds-chord-each-load' || this.plant === 'restores-chords-then-loads' || (this.plant === 'leaves-new-chord-bound' && !ext.live)) return;
    for (let i = this.bindings.length - 1; i >= 0; i--) if (this.bindings[i]!.holder === ext) this.bindings.splice(i, 1);
  }
  async press(chord: string, focus: string, call: (at: { id: string; version: string }, action: string) => Promise<boolean>): Promise<{ extension: string; version: string; action: string }[]> {
    const reached: { extension: string; version: string; action: string }[] = [];
    for (const b of this.bindings.filter((k) => k.chord === chord && k.view === focus)) {
      const at = b.holder ? b.holder.entry : { id: b.extension, version: b.version };
      if (await call(at, b.action)) reached.push({ extension: at.id, version: at.version, action: b.action });
    }
    return reached;
  }
}

type Kept = Entry & { next?: string };

export class Versions {
  private readonly previous: Record<string, Kept>;
  constructor(private readonly files: HostFiles, private readonly entries: Record<string, Entry>, private readonly saved: () => void, prunes: boolean) {
    this.previous = files.read<Kept>(KEPT);
    if (prunes) this.prune(false);
  }
  keep(id: string, before: Entry | undefined, entry: Entry): Entry | undefined {
    const stale = before && before.version !== entry.version ? this.previous[id] : before;
    if (before && before !== stale) {
      this.previous[id] = { ...before, next: entry.folder };
      this.files.save(KEPT, this.previous);
    }
    return stale;
  }
  pruned(): void {
    this.prune(false);
  }
  unproven(entry: Entry): boolean {
    return this.previous[entry.id]?.next === entry.folder;
  }
  proven(entry: Entry): void {
    if (!this.unproven(entry)) return;
    delete this.previous[entry.id]!.next;
    this.files.save(KEPT, this.previous);
  }
  backOf(id: string): Entry | undefined {
    const [kept, gone] = [this.previous[id], this.entries[id]];
    if (!kept || !gone || kept.folder === gone.folder) return undefined;
    const { next: _, ...back } = kept;
    return back;
  }
  takeBack(id: string): Entry | undefined {
    const [back, gone] = [this.backOf(id), this.entries[id]];
    if (!back || !gone) return undefined;
    delete this.previous[id];
    this.entries[id] = back;
    this.saved();
    rmSync(gone.folder, { recursive: true, force: true });
    this.prune(true);
    return back;
  }
  private prune(changed: boolean): void {
    for (const [id, e] of Object.entries(this.previous)) {
      if (this.entries[id] && this.entries[id].folder !== e.folder) continue;
      if (this.entries[id]) {
        delete this.previous[id];
        changed = true;
        continue;
      }
      rmSync(e.folder, { recursive: true, force: true });
      delete this.previous[id];
      changed = true;
    }
    if (changed) this.files.save(KEPT, this.previous);
  }
}

export function stopFailed(id: string, failed: unknown, plant: Plant | undefined): void {
  if (plant === 'first-failed-unload-ends-close') throw failed;
  const why = (failed instanceof AggregateError ? failed.errors : [failed]).map((e) => (e instanceof Overran ? `${message(e)}, so it overran` : message(e)));
  process.stderr.write(`deep hub: ${id} didn't stop: ${why.join('; ')}; its leases are released and its folder removed\n`);
}

export async function stopHandlers(ext: Ext, plant: Plant | undefined): Promise<void> {
  await Promise.allSettled([...ext.environmentStarts]);
  const stopped = await Promise.allSettled([...ext.environmentStops].map((down) => down()));
  delete ext.ask;
  await ext.stop?.();
  const failed = stopped.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
  if (failed.length && (plant === 'keeps-failed-leases' || plant === 'first-failed-unload-ends-close')) ext.leased.splice(0);
  if (failed.length) throw new AggregateError(failed, `${ext.entry.id}'s environments did not all stop`);
}
