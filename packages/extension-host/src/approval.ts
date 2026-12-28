import { isDeepStrictEqual } from 'node:util';
import type { Approval, InstallFrom } from './host-api.js';
import type { Entry, Manifest } from './host-types.js';

const shipped = (slot: string): boolean => slot.startsWith('deepbuild/') || !/\/|^ext\./.test(slot);
const texts = (list: unknown): string[] => (Array.isArray(list) ? list.map(String) : []);

export const approvalOf = (m: { id?: unknown; version?: unknown; access?: { words?: unknown } | undefined; replaces?: unknown; publisher_key?: unknown }, digest: string): Approval => ({
  id: String(m.id), version: String(m.version), digest, access: texts(m.access?.words), replaces: texts(m.replaces), publisher_key: typeof m.publisher_key === 'string' ? m.publisher_key : null,
});

export function refuseUnapproved(from: InstallFrom, read: Manifest, copied: Manifest, entry: Entry, entries: Readonly<Record<string, Entry>>, release: readonly Pick<Entry, 'id' | 'version' | 'digest'>[]): void {
  const { id, version, digest, builtBy, project } = entry;
  const confirmed = from.approval?.digest ?? from.digest;
  if (confirmed !== undefined && digest !== confirmed) throw Error(`${id} changed since you confirmed it: its copy's digest isn't ${confirmed}`);
  if (!isDeepStrictEqual(read, copied)) throw Error(`${id} changed while it was being installed, so it isn't installed`);
  if (from.approval) {
    if (!isDeepStrictEqual(from.approval, approvalOf(copied, digest))) throw Error(`${id}@${version} isn't what you approved, so it isn't installed`);
    return;
  }
  if (builtBy === null && (project === null || release.some((r) => r.id === id && r.version === version && r.digest === digest))) return;
  const others = Object.values(entries).filter((e) => e.id !== id);
  const taken = texts(copied.replaces).filter((slot) => shipped(slot) || others.some((e) => e.id === slot || e.holds.includes(slot) || e.jobs?.kinds[slot]));
  if (!taken.length) return;
  const route = builtBy === null ? `approve it with deep install ${from.from}` : 'stage it, and its one card asks you';
  throw Error(`${id}@${version}, ${builtBy === null ? `a pack of ${project}` : `which ${builtBy} built`}, replaces ${taken.join(', ')}, and you haven't approved that, so it isn't installed; ${route}`);
}
