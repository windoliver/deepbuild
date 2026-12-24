// The copy of one transcript, on whichever thread runs it. No raw key leaves it: a part carries only a key's hash.
import { createHash } from 'node:crypto';
import { isUtf8 } from 'node:buffer';
import type { BigIntStats } from 'node:fs';
import { open, type FileHandle } from 'node:fs/promises';
import { patternMatches, scrubPrefix, scrubReach } from '@deepbuild/evidence/scrubbing';

export interface Prefix { size: number; sha256: string; ended?: boolean; continuable?: boolean }
export interface Part { bytes: Uint8Array; complete: boolean; cwd?: string; keys: { key: string; uuid?: string }[] }
export interface CopyResult extends Prefix { grew: boolean; ended: boolean; continuable: boolean }
export interface Job { path: string; size: number; stamp: string; before?: Prefix; stable: boolean; sessionEnded: boolean; held: readonly string[]; session: string }
/** A part's target size. A megabyte: each cut scans its 64 KiB of lookahead again, a quarter of a 256 KiB part. */
export const PART = 1024 * 1024;
export const sourceStamp = (s: BigIntStats): string => `${s.dev}:${s.ino}:${s.size}:${s.mtimeNs}:${s.ctimeNs}`;

const STALE = Symbol('the copied prefix scrubs differently with what was added');
const sha = (text: string) => createHash('sha256').update(text).digest('hex');
type Obj = { [key: string]: unknown };
const object = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

// A field-name mask alone is not proof that someone pasted a key. Reuse the scrub's pattern matches instead of
// scanning each tool-result line a second time; wider matches still collapse to their independently matched key.
function keysIn(matches: { at: number; match: string; field: boolean }[]): string[] {
  const keys = matches.filter(({ match, field }) => !field || patternMatches(match).some((m) => m.match === match))
    .map(({ match, at }) => ({ match, at, end: at + Buffer.byteLength(match) })).sort((a, b) => a.at - b.at || b.end - a.end);
  return keys.filter((key, n) => {
    let around = key.match;
    for (let next = n + 1; next < keys.length && keys[next]!.at < key.end; next++) if (keys[next]!.end <= key.end) around = around.replaceAll(keys[next]!.match, ' ');
    return around === key.match || around.split(/[^\w+/=]+/).some((part) => part.length >= 8 && /\d/.test(part) && /[a-z]/i.test(part));
  }).map(({ match }) => match);
}
/** Copies what the transcript gained, in parts of about `target` bytes, each handed to `keep` before the next is read. */
export async function copyFile(job: Job, target: number, keep: (part: Part) => Promise<void>): Promise<CopyResult> {
  const file = await open(job.path, 'r');
  try {
    if (sourceStamp(await file.stat({ bigint: true })) !== job.stamp) throw Error('the transcript changed before it could be opened');
    // A stale prefix is found before any part is sent, so the copy starts again from the transcript's first byte.
    const result = await copy(file, job, target, keep, job.before).catch((error: unknown) => { if (error !== STALE) throw error; return copy(file, job, target, keep, undefined); });
    if (sourceStamp(await file.stat({ bigint: true })) !== job.stamp) throw Error('the transcript changed while it was copied');
    return result;
  } finally { await file.close(); }
}

async function copy(file: FileHandle, { size, stable, sessionEnded, held }: Job, target: number, keep: (part: Part) => Promise<void>, before: Prefix | undefined): Promise<CopyResult> {
  // Without a filesystem write journal, detecting any rewrite requires verifying the prefix. This bounded raw
  // scan never scrubs or stores it again; it cannot be replaced with sampling without losing rewrite detection.
  // No longer than the transcript: a pass over many small ones would otherwise allocate megabytes for each.
  let buffer = Buffer.allocUnsafe(Math.min(4 * target, size));
  let hash = createHash('sha256');
  let offset = 0;
  let grew = false;
  if (before && before.size <= size && before.ended !== false && before.continuable === true) {
    while (offset < before.size) {
      const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, before.size - offset), offset);
      if (!bytesRead) throw Error('the transcript shrank during prefix verification');
      hash.update(buffer.subarray(0, bytesRead));
      offset += bytesRead;
    }
    grew = hash.copy().digest('hex') === before.sha256;
  }
  if (!grew) { offset = 0; hash = createHash('sha256'); }
  let copied = offset, used = 0, flushAt = target;
  // The copied prefix's last whole lines, read again as context: a match may start in them and end in what was added.
  let context = 0;
  if (grew) {
    const reach = Math.min(offset, scrubReach(held));
    if (reach > buffer.length) buffer = Buffer.allocUnsafe(2 * reach);
    const { bytesRead } = await file.read(buffer, 0, reach, offset - reach);
    if (bytesRead !== reach) throw Error('the transcript shrank during prefix verification');
    const line = reach === offset ? 0 : buffer.subarray(0, reach).indexOf(10) + 1;
    buffer.copyWithin(0, line, reach); used = context = reach - line;
  }
  let ended = true, continuable = true, cwdFound = false;
  const flush = async (final: boolean | 'stable' | 'growing'): Promise<boolean> => {
    const complete = final ? used : buffer.lastIndexOf(10, used - 1) + 1;
    if (complete <= context) { flushAt = used + target; return false; }
    const pending = buffer.subarray(0, complete);
    const valid = isUtf8(pending);
    const decoded = valid ? pending : Buffer.from(pending.toString('utf8'));
    const from = valid ? context : Buffer.byteLength(pending.toString('utf8', 0, context));
    const kept = scrubPrefix(decoded, held, target, final, from);
    if (kept.stale) throw STALE;
    if (!kept.end) { flushAt = used + target; return false; }
    const text = decoded.subarray(from, kept.end).toString('utf8');
    let rawEnd = kept.end;
    if (!valid) {
      rawEnd = context;
      for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1)) rawEnd = pending.indexOf(10, rawEnd) + 1;
      if (!text.endsWith('\n')) rawEnd = complete;
    }
    const part: Part = { bytes: kept.bytes, complete: valid || isUtf8(pending.subarray(context, rawEnd)), keys: [] };
    let start = 0, matched = 0;
    for (const line of text.split('\n')) {
      const end = start + Buffer.byteLength(line) + 1;
      const first = matched;
      while (matched < kept.matches.length && kept.matches[matched]!.at < end) matched++;
      start = end;
      if (cwdFound && first === matched) continue;
      let entry: unknown;
      try { entry = JSON.parse(line); } catch { continue; }
      if (!object(entry)) continue;
      const payload = object(entry.payload) ? entry.payload : {};
      const role = entry.role ?? (object(entry.message) ? entry.message.role : undefined) ?? payload.role;
      const cwd = entry.cwd ?? (entry.type === 'session_meta' ? payload.cwd : undefined);
      if (!cwdFound && typeof cwd === 'string') { part.cwd = cwd; cwdFound = true; }
      const content = object(entry.message) ? entry.message.content : undefined;
      const output = Array.isArray(content) && content.some((block) => object(block) && block.type === 'tool_result');
      if (role === 'user' && !output) for (const secret of keysIn(kept.matches.slice(first, matched))) part.keys.push({ key: sha(`secret.pasted:${secret}`), ...(typeof entry.uuid === 'string' ? { uuid: entry.uuid } : {}) });
    }
    hash.update(pending.subarray(context, rawEnd)); copied += rawEnd - context;
    ended = buffer[rawEnd - 1] === 10;
    continuable = kept.continuable;
    // Compact in place rather than allocating a carry, a joined input and a pending copy on every read.
    buffer.copyWithin(0, rawEnd, used); used -= rawEnd; context = 0;
    flushAt = target;
    await keep(part);
    return true;
  };
  const reach = scrubReach(held);
  while (offset < size) {
    while (used >= flushAt + reach && await flush(false)) { /* drain before reading more */ }
    if (used === buffer.length) {
      const larger = Buffer.allocUnsafe(buffer.length * 2);
      buffer.copy(larger, 0, 0, used); buffer = larger;
    }
    // No further than the next flush: a flush scans all it holds, so what is read past it is scanned again.
    const { bytesRead } = await file.read(buffer, used, Math.min(flushAt + reach - used, buffer.length - used, size - offset), offset);
    if (!bytesRead) throw Error('the transcript shrank while being copied');
    used += bytesRead; offset += bytesRead;
  }
  if (!stable && !sessionEnded && used) used = buffer.lastIndexOf(10, used - 1) + 1;
  while (used > context && await flush(sessionEnded || (stable ? 'stable' : 'growing'))) { /* retain an unfinished multi-line match */ }
  return { grew, size: copied, sha256: hash.digest('hex'), ended, continuable };
}
