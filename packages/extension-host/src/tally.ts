import { hubSlots } from '@deepbuild/contracts';
import type { LeaseTable } from '@deepbuild/leases';
import type { RecordStore } from '@deepbuild/record';
import { devicesOf } from './devices.js';
import type { Ext } from './host-types.js';
import type { Binding } from './lifecycle.js';
import type { ScheduleDecl } from './schedule-types.js';

export interface Tally { package: string; version: string; slots: Record<string, number>; handlers: number; schedules: number; chords: Record<string, number>; calls: number; leases: number; processes: number }
interface Held { exts: Ext[]; schedules: ScheduleDecl[]; bindings: Binding[]; leases: LeaseTable | undefined; record: RecordStore; version: (id: string) => string }
interface TallyReport { verdict: 'PASS' | 'FAIL'; failures: string[] }

const HELD: Record<string, (ext: Ext, variant: string | null) => number> = {
  'deep.registerCheck': (ext) => ext.kinds.length,
  'deep.registerResolver': (ext) => (ext.resolverDrop ? 1 : 0),
  'deep.registerSource': (ext, variant) => [...ext.sources.values()].filter((source) => source.variant === variant).length,
  'deep.registerEnvironment': (ext) => ext.environments.length,
  'deep.registerView': (ext) => ext.views.size,
  'deep.registerAdapter': (ext) => ext.adapters.size,
  'deep.registerRoute': (ext) => ext.routes.size,
  'deep.registerIndex': (ext) => (ext.index ? 1 : 0),
  'deep.registerAction': (ext) => ext.actions.size,
  'deep.registerJob': (ext) => ext.jobKinds.size,
  'deep.registerJobTool': (ext) => ext.jobTools.length,
  'deep.registerChannel': (ext) => ext.channels.size,
  'deep.registerStateSource': (ext) => ext.stateSources.length,
  'deep.registerPort': (ext) => ext.ports.size,
  'deep.registerDevice': (ext) => devicesOf(ext).size,
  'deep.registerModel': (ext) => ext.models.size,
};
const slotName = (row: { method: string; variant: string | null }): string => (row.variant ? `${row.method}/${row.variant}` : row.method);

async function running(record: RecordStore, run: string | null): Promise<number> {
  if (!run) return 0;
  const seen = await record.raw("SELECT kind, json_extract(data, '$.pid') AS pid FROM events WHERE kind IN ('process.tracked', 'process.ended') AND json_extract(data, '$.run') = ? ORDER BY log_pos", [run]) as { kind: string; pid: number }[];
  const live = new Set<number>();
  for (const { kind, pid } of seen) {
    if (kind === 'process.tracked') live.add(pid);
    else live.delete(pid);
  }
  return live.size;
}

export async function tally(held: Held): Promise<Tally[]> {
  const rows = hubSlots();
  const leases = held.leases ? (await held.leases.leases()).filter((l) => l.state === 'held').map((l) => l.lease.holder) : [];
  const owner = (b: Binding): { id: string; version: string } => (b.holder ? b.holder.entry : { id: b.extension, version: b.version });
  const count = (id: string, version: string, ext: Ext | null): Promise<Tally> => (async () => ({
    package: id,
    version,
    slots: Object.fromEntries(rows.flatMap((row) => {
      const reads = HELD[row.method];
      return reads ? [[slotName(row), ext ? reads(ext, row.variant) : 0]] : [];
    })),
    handlers: ext?.subscribed.size ?? 0,
    schedules: held.schedules.filter((decl) => decl.plugin === id && (ext !== null || (!held.exts.some((e) => e.entry.id === id) && version === held.version(id)))).length,
    chords: held.bindings.filter((b) => owner(b).id === id && owner(b).version === version).reduce<Record<string, number>>((n, b) => ({ ...n, [b.chord]: (n[b.chord] ?? 0) + 1 }), {}),
    calls: ext?.calling ?? 0,
    leases: ext || (!held.exts.some((e) => e.entry.id === id) && version === held.version(id)) ? leases.filter((holder) => holder === `ext:${id}`).length : 0,
    processes: ext ? await running(held.record, ext.run) : 0,
  }))();
  const loaded = new Set(held.exts.map((ext) => `${ext.entry.id}@${ext.entry.version}`));
  const left = new Map<string, { id: string; version: string }>();
  const leave = (id: string, version: string): void => { if (!loaded.has(`${id}@${version}`)) left.set(`${id}@${version}`, { id, version }); };
  for (const b of held.bindings) leave(owner(b).id, owner(b).version);
  for (const id of [...held.schedules.map((decl) => decl.plugin), ...leases.filter((h) => h.startsWith('ext:')).map((h) => h.slice(4))]) if (!held.exts.some((e) => e.entry.id === id)) leave(id, held.version(id));
  return Promise.all([...held.exts.map((ext) => count(ext.entry.id, ext.entry.version, ext)), ...[...left.values()].map((l) => count(l.id, l.version, null))]);
}

export function compareTally(expected: Tally[], read: Tally[], options: { slots?: readonly string[] } = {}): TallyReport {
  const slots = options.slots ?? hubSlots().map(slotName);
  const failures: string[] = [];
  const key = (r: Tally): string => `${r.package}@${r.version}`;
  const numbers = (r: Tally | undefined): Map<string, number> => new Map(r ? [
    ...Object.entries(r.slots), ['handlers', r.handlers], ['schedules', r.schedules], ['processes', r.processes], ['leases', r.leases ?? 0], ['calls', r.calls ?? 0],
    ...Object.entries(r.chords ?? {}).map(([chord, n]) => [`chord ${chord}`, n] as const),
  ] : []);
  for (const r of read) for (const slot of slots) if (typeof r.slots[slot] !== 'number') failures.push(`${key(r)} has no count for the slot ${slot}`);
  for (const at of new Set([...expected, ...read].map(key))) {
    const want = numbers(expected.find((r) => key(r) === at));
    const got = numbers(read.find((r) => key(r) === at));
    for (const name of new Set([...want.keys(), ...got.keys()])) {
      if ((want.get(name) ?? 0) !== (got.get(name) ?? 0)) failures.push(`${at} ${name}: ${got.get(name) ?? 0} held, ${want.get(name) ?? 0} expected`);
    }
  }
  return { verdict: failures.length ? 'FAIL' : 'PASS', failures };
}
