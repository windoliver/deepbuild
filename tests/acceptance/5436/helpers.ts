import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync, writeSync } from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { basename } from 'node:path';
import { afterAll, expect } from 'vitest';
import { control, stopHub, type Hub } from '../29/h-d.ts';
import { load, MIN, shown, waitUntil, World, type Answer, type Card, type Ev, type Sent } from '../1342/helpers.ts';

export { load, MIN, shown, stopHub, waitUntil, World };
export type { Card, Ev, Sent };

export const AC = { 1: 'AC1 #5436.526c7312', 2: 'AC2 #5436.07204710', 3: 'AC3 #5436.056103d1' } as const;
export const CAP = 256 << 10;
export const MIB = 1 << 20;
const ACCOUNT = '0a0a0a0a-1111-4222-8333-555555555555';

export const digestOf = (bytes: string | Uint8Array): string => createHash('sha256').update(bytes).digest('hex');
export const wordsTagged = (tag: string): string => `write a one-page summary of the attached notes for my team, about ${tag}`;

export function answerCiting(sources: { at: string; quotes: string[] }[]): Answer {
  return {
    makes: 'document',
    lines: [
      { id: 'L1', field: 'makes', text: 'A one-page summary', cites: [{ at: 'words', quote: 'one-page summary' }] },
      { id: 'L2', field: 'for', text: 'The team', cites: [{ at: 'words', quote: 'for my team' }] },
      { id: 'L3', field: 'proves', text: 'The summary covers the attached notes on one page', cites: [{ at: 'words', quote: 'summary of the attached notes' }] },
      { id: 'L4', field: 'goes', text: 'A summary document in the project folder', cites: [], default: true },
      ...sources.flatMap((s, i) => s.quotes.map((q, j) => ({ id: `F${i}x${j}`, field: 'fact', text: q, cites: [{ at: s.at, quote: q }] }))),
    ],
    promises: [{ line: 'L3', kind: 'document' }],
    tasks: [{ title: 'Write the summary', serves: ['L1', 'L3'] }],
    held: [],
    fits: null,
  };
}

export function writeTextFileOfSize(path: string, head: string, size: number, fill = 'filler line of plain notes text\n'): void {
  const fd = openSync(path, 'w');
  try {
    writeSync(fd, head);
    let written = Buffer.byteLength(head);
    const block = Buffer.from(fill.repeat(Math.ceil(MIB / fill.length))).subarray(0, MIB);
    while (written < size) {
      const n = Math.min(block.length, size - written);
      writeSync(fd, block, 0, n);
      written += n;
    }
  } finally { closeSync(fd); }
}

export function overwriteAt(path: string, offset: number, text: string): void {
  const fd = openSync(path, 'r+');
  try { writeSync(fd, text, offset); } finally { closeSync(fd); }
}

export async function researchJobsAfter(w: World, since: number, count = 1, ms = 2 * MIN): Promise<Ev[] | undefined> {
  return waitUntil(async () => {
    const jobs = (await w.events()).filter((e) => e.log_pos > since && e.kind === 'job.recorded' && e.data.kind === 'read');
    return jobs.length >= count ? jobs : undefined;
  }, ms, 200);
}

export async function researchResumedAfter(w: World, since: number, ms = 2 * MIN): Promise<Ev | undefined> {
  return waitUntil(async () => (await w.events()).find((e) => e.log_pos > since && ((e.kind === 'job.recorded' && e.data.kind === 'read') || e.kind === 'brief.drafted' || (e.kind === 'brief.made' && e.data.step === 'refused'))), ms, 200);
}

export async function briefAskedAfter(w: World, since: number, ms = 2 * MIN): Promise<Ev | undefined> {
  return waitUntil(async () => (await w.events()).find((e) => e.log_pos > since && e.kind === 'brief.made' && e.data.step === 'asked'), ms, 50);
}

export interface Settled { card?: Card; refused?: string; events: Ev[] }
export async function settledAfter(w: World, since: number, ms = 10 * MIN, sent?: Sent): Promise<Settled> {
  await waitUntil(async () => {
    const events = await w.events();
    return w.cards(events, since).length > 0 || events.some((e) => e.log_pos > since && e.kind === 'brief.made' && e.data.step === 'refused') || !!sent?.ran;
  }, ms, 1000);
  const events = await w.events();
  const refused = events.find((e) => e.log_pos > since && e.kind === 'brief.made' && e.data.step === 'refused');
  const card = w.cards(events, since)[0];
  return { events, ...(card ? { card } : {}), ...(refused ? { refused: String(refused.data.reason) } : {}) };
}

export const keptAfter = (events: readonly Ev[], since: number): { sha256: string; size: number }[] =>
  events.filter((e) => e.log_pos > since && e.kind === 'evidence.stored').map((e) => ({ sha256: String(e.data.sha256), size: Number(e.data.size) }));

export const briefKeysAfter = (events: readonly Ev[], since: number): string[] =>
  [...new Set(events.filter((e) => e.log_pos > since && e.kind === 'brief.made' && e.data.step === 'asked').map((e) => String(e.data.key)))];

export async function textShownToPerson(w: World, s: Settled, replies: string[] = []): Promise<string> {
  const status = await w.deep(['status', '--json']);
  const asks = s.events.filter((e) => e.kind === 'ask.created').map((e) => JSON.stringify({ question: e.data.question, options: e.data.options }));
  return [...replies, s.refused ?? '', ...asks, status.stdout].join('\n');
}

export function namesChangeOf(path: string, text: string): boolean {
  const name = basename(path).replace(/[.]/g, '[.]');
  return new RegExp(`${name}[^.\\n]{0,200}\\b(changed|replaced|modified|edited|differs)\\b|\\b(changed|replaced|modified|edited|differs)\\b[^.\\n]{0,200}${name}`, 'i').test(text);
}
export const TRUNCATION = /truncat|excerpt|only the first|first 256 ?KiB|256 ?KiB/i;

export function changeReportedBeforeDraft(events: readonly Ev[], since: number, path: string): boolean {
  const report = events.find((e) => e.log_pos > since && ((e.kind === 'brief.made' && e.data.step === 'refused') || e.kind === 'ask.created') && namesChangeOf(path, JSON.stringify(e.data)));
  if (!report) return false;
  return !events.some((e) => e.log_pos > since && e.log_pos < report.log_pos && e.kind === 'brief.drafted');
}

export function expectResearchUsedSubmittedBytes(s: Settled, since: number, path: string, submitted: { bytes: string; fact: string }, replaced: { bytes: string; fact: string }): void {
  if (changeReportedBeforeDraft(s.events, since, path)) return;
  const kept = keptAfter(s.events, since).map((k) => k.sha256);
  expect(kept, `the kept evidence holds the submitted bytes of ${path} (sha256 ${digestOf(submitted.bytes)}), or the change is reported before drafting: ${s.refused ?? 'no refusal'}`).toContain(digestOf(submitted.bytes));
  expect(kept, `the kept evidence never holds the replacement written after submission (sha256 ${digestOf(replaced.bytes)})`).not.toContain(digestOf(replaced.bytes));
  expect(s.card, `research drafts a card from the submitted bytes: ${s.refused ?? 'none raised'}`).toBeDefined();
  const facts = s.card!.brief.lines.map((l) => l.text);
  expect(facts, 'the brief keeps the fact quoted from the submitted file').toContain(submitted.fact);
  expect(facts, 'the brief holds nothing quoted from the replacement').not.toContain(replaced.fact);
  expect(String(s.card!.created.data.question), 'the card shows the submitted text as the file\'s source, never the replacement').not.toContain(replaced.fact);
}

export async function startHubAgain(w: World): Promise<Hub> {
  const hub = await (w as unknown as { startHub(): Promise<Hub> }).startHub();
  w.hub = hub;
  const now = Math.floor(Date.now() / 1000);
  await control(hub, 'windows.report', { agent: 'claude-code', account: ACCOUNT, rate_limits: { five_hour: { used_percentage: 5, resets_at: now + 10_800 }, seven_day: { used_percentage: 20, resets_at: now + 400_000 } } });
  return hub;
}

export function peakRssMiB(pid: number): number {
  const line = readFileSync(`/proc/${pid}/status`, 'utf8').split('\n').find((l) => l.startsWith('VmHWM:'));
  return Number(/(\d+)/.exec(line ?? '')?.[1] ?? NaN) / 1024;
}

const servers: TextSource[] = [];
afterAll(async () => { for (const s of servers.splice(0)) await s.close(); });
export class TextSource {
  readonly served: { path: string; bytes: number; closedEarly: boolean }[] = [];
  private constructor(private readonly server: http.Server, readonly url: string) {}
  static async start(head: string): Promise<TextSource> {
    let source: TextSource | undefined;
    const server = http.createServer((req, res) => {
      const m = /^\/text\/(\d+)$/.exec(req.url ?? '');
      if (!m) { res.writeHead(404); res.end(); return; }
      const total = Number(m[1]);
      const record = { path: req.url!, bytes: 0, closedEarly: false };
      source!.served.push(record);
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      const chunk = Buffer.from('streamed filler line of plain text\n'.repeat(2000)).subarray(0, 64 << 10);
      let first = true;
      const pump = (): void => {
        if (res.destroyed) { record.closedEarly = true; return; }
        if (record.bytes >= total) { res.end(); return; }
        const piece = first ? Buffer.from(head) : chunk.subarray(0, Math.min(chunk.length, total - record.bytes));
        first = false;
        record.bytes += piece.length;
        const more = res.write(piece);
        if (more) setImmediate(pump); else res.once('drain', pump);
      };
      res.on('close', () => { if (record.bytes < total) record.closedEarly = true; });
      pump();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    source = new TextSource(server, `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    servers.push(source);
    return source;
  }
  link(bytes: number): string { return `${this.url}/text/${bytes}`; }
  async close(): Promise<void> { this.server.closeAllConnections(); await new Promise<void>((resolve) => this.server.close(() => resolve())); }
}

export async function sendAndSettle(w: World, words: string, files: string[] = []): Promise<{ sent: Sent; settled: Settled; reply: string }> {
  const sent = await w.send(words, files);
  const settled = await settledAfter(w, sent.since, 10 * MIN, sent);
  const ran = await waitUntil(() => sent.ran, 2 * MIN, 500);
  return { sent, settled, reply: ran ? ran.stdout : '' };
}
