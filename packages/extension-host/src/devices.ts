import type { Ext } from './host-types.js';

const SIZES: Record<string, number> = { u8: 1, i8: 1, u16: 2, i16: 2, u32: 4, i32: 4 };
const CLASS = /^(ext\.([a-z0-9][a-z0-9_-]*)\.)?[a-z][a-z0-9_]*@[1-9][0-9]*$/;
const CAP = 256;

export interface DeviceBridge { fields: Record<string, string>; bytes: number; range: Record<string, [number, number]>; max_per_step: number; class: 'document' | 'viewer' }

const bridges = new WeakMap<Ext, Map<string, DeviceBridge>>();

export const devicesOf = (ext: Ext): Map<string, DeviceBridge> => bridges.get(ext) ?? new Map();

export function registerDevice(ext: Ext, method: string, args: unknown[]): null {
  if (method !== 'deep.registerDevice') throw Error(`${method} isn't wired into this host yet`);
  const [name, bridge] = args as [unknown, Partial<DeviceBridge> | undefined];
  const id = ext.entry.id;
  const plugin = id.slice(id.indexOf('/') + 1);
  const named = typeof name === 'string' ? CLASS.exec(name) : null;
  if (!named || typeof name !== 'string') throw Error(`deep.registerDevice takes a device class first, name@major or ext.<plug-in>.<name>@major, not ${JSON.stringify(name)}`);
  if (named[2] !== undefined && named[2] !== plugin) throw Error(`deep.registerDevice: ${name} is another plug-in's class; ${id} fills only ext.${plugin}.<name>@major`);
  const word = `device:${name}`;
  if (!(ext.manifest.access?.words ?? []).includes(word)) throw Error(`deep.registerDevice: ${id}'s manifest doesn't ask for the access word ${word}`);
  const fields = Object.entries(bridge?.fields ?? {});
  const bad = fields.find(([, t]) => !(t in SIZES));
  if (bad) throw Error(`deep.registerDevice: ${name}'s field ${bad[0]} is ${String(bad[1])}, not one of u8, i8, u16, i16, u32 or i32`);
  const bytes = fields.reduce((n, [, t]) => n + SIZES[t]!, 0);
  if (named[2] !== undefined && (!fields.length || bytes !== bridge?.bytes || bytes > CAP)) throw Error(`deep.registerDevice: ${name} holds ${bytes} B of fields and declares ${String(bridge?.bytes)} B; a plug-in's class is a fixed layout of at most ${CAP} B`);
  const held = bridges.get(ext) ?? new Map<string, DeviceBridge>();
  if (held.has(name)) throw Error(`deep.registerDevice: ${id} already registered a bridge for ${name}`);
  held.set(name, { fields: bridge?.fields ?? {}, bytes, range: bridge?.range ?? {}, max_per_step: bridge?.max_per_step ?? 16, class: bridge?.class ?? 'document' });
  bridges.set(ext, held);
  return null;
}
