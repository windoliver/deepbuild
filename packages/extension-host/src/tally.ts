import { hubSlots } from '@deepbuild/contracts';
import type { RecordStore } from '@deepbuild/record';
import { devicesOf } from './devices.js';
import type { Ext } from './host-types.js';
import type { ScheduleDecl } from './schedule-types.js';

export interface Tally { package: string; version: string; slots: Record<string, number>; handlers: number; schedules: number; processes: number }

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
};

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

export function tally(exts: Ext[], schedules: ScheduleDecl[], record: RecordStore): Promise<Tally[]> {
  const rows = hubSlots();
  return Promise.all(exts.map(async (ext) => ({
    package: ext.entry.id,
    version: ext.entry.version,
    slots: Object.fromEntries(rows.flatMap((row) => {
      const held = HELD[row.method];
      return held ? [[row.variant ? `${row.method}/${row.variant}` : row.method, held(ext, row.variant)]] : [];
    })),
    handlers: ext.subscribed.size,
    schedules: schedules.filter((decl) => decl.plugin === ext.entry.id).length,
    processes: await running(record, ext.run),
  })));
}
