import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { homedir, userInfo } from 'node:os';
import { join } from 'node:path';
import type { ProcessReading } from '@deepbuild/supervisor';

interface Handle { type?: string; is_active?: boolean; is_referenced?: boolean; firesInMsFromNow?: number; repeat?: number; localEndpoint?: unknown; remoteEndpoint?: unknown; signal?: string }
interface Report { header?: { processId?: number }; javascriptStack?: { stack?: string[] }; libuv?: Handle[]; workers?: Report[] }
export interface Standing { text: string; quote: string | null; stacks: Map<number, string>; none: string[] }

const QUOTED = 3;
const homes = (): string[] => [...new Set([homedir(), userInfo().homedir].flatMap((h) => [h, h.replace(/^\/private(?=\/)/, '')]))].sort((a, b) => b.length - a.length);
const tilde = (text: string): string => homes().reduce((t, h) => t.split(h).join('~'), text);

const PLUMBING = new Set(['pipe', 'process', 'tty', 'loop']);
const handleOf = (h: Handle): string => h.type === 'timer' ? `a timer due in ${h.firesInMsFromNow} ms${h.repeat ? `, every ${h.repeat} ms` : ''}` : h.type === 'signal' && h.signal ? `a ${h.signal} handler` : `a ${h.type} handle`;
const liveOf = (r: Report): Handle[] => [r, ...r.workers ?? []].flatMap((w) => (w.libuv ?? []).filter((h) => h.is_active && h.is_referenced && h.type !== 'loop'));
const jsFrames = (r: Report): string[] => [r, ...r.workers ?? []].flatMap((w) => (w.javascriptStack?.stack ?? []).map((l) => l.trim()).filter((l) => l.startsWith('at ')));

function nativeFrames(text: string, reader: string, own: (line: string) => boolean): string[] {
  const lines = text.split('\n').filter(own);
  const depth = (l: string): number => l.length - l.replace(/^[\s+!:|]+/, '').length;
  return (reader.endsWith('/sample') ? [...lines].sort((a, b) => depth(b) - depth(a)) : lines).map((l) => l.replace(/^[\s+!:|\d]+/, '').replace(/\s+/g, ' ').trim());
}

export function reportsIn(dir: string): Map<number, Report> {
  const reports = new Map<number, Report>();
  for (const name of existsSync(dir) ? readdirSync(dir) : []) {
    try {
      const r = JSON.parse(readFileSync(join(dir, name), 'utf8')) as Report;
      if (typeof r.header?.processId === 'number') reports.set(r.header.processId, r);
    } catch { }
  }
  return reports;
}

export function standingOf(readings: readonly ProcessReading[], reports: Map<number, Report>, checkout: string): Standing {
  const own = (line: string): boolean => line.includes(checkout) && !line.includes('/node_modules/');
  const parts: string[] = [];
  const none: string[] = [];
  const stacks = new Map<number, string>();
  let frames: string[] = [];
  let handles: Handle[] = [];
  for (const [pid, r] of reports) {
    parts.push(`== pid ${pid}: node report\n${JSON.stringify(r)}`);
    const js = jsFrames(r);
    if (js.length) stacks.set(pid, js.join('\n'));
    if (!frames.length) frames = js.filter(own);
    const live = liveOf(r);
    const telling = (hs: Handle[]): boolean => hs.some((h) => !PLUMBING.has(h.type ?? ''));
    if (!js.length && (!handles.length || (telling(live) && !telling(handles)))) handles = live;
  }
  for (const r of readings) {
    if ('no_reading' in r) {
      none.push(`no_reading pid ${r.pid}: ${r.no_reading}`);
      continue;
    }
    parts.push(`== pid ${r.pid}: ${r.reader}\n${r.text}`);
    const native = nativeFrames(r.text, r.reader, own);
    if (native.length && !stacks.has(r.pid)) stacks.set(r.pid, native.join('\n'));
    if (!frames.length) frames = native;
  }
  const quote = frames.length ? frames.slice(0, QUOTED).join('; ') : handles.length ? `idle, its live handles: ${[...new Set(handles.map(handleOf))].join(', ')}` : null;
  return { text: tilde(parts.join('\n')), quote: quote === null ? null : tilde(quote), stacks: new Map([...stacks].map(([pid, s]) => [pid, tilde(s)])), none: none.map(tilde) };
}
