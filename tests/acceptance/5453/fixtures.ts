import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const sha256 = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

export const PPQ = 480;
export const BAR = 4 * PPQ;
export const at = (bar: number, beat: number): number => (bar - 1) * BAR + Math.round((beat - 1) * PPQ);
export const CHANGE = { tick: at(5, 3), place: '5:3' } as const;
export const TEMPOS = [{ tick: 0, us: 500_000 }, { tick: CHANGE.tick, us: 666_667 }] as const;
export const END_TICK = at(9, 1);

export interface Note { track: number; channel: number; tick: number; len: number; pitch: number; vel: number }
const melody = [60, 62, 64, 65, 67, 69, 71, 72];
const notes: Note[] = [];
const keys = (bar: number, beat: number, len = 440): void => { notes.push({ track: 1, channel: 0, tick: at(bar, beat), len, pitch: melody[(bar * 3 + Math.floor(beat * 2)) % 8]!, vel: 90 }); };
for (let bar = 1; bar <= 4; bar++) for (let beat = 1; beat <= 4; beat++) keys(bar, beat);
keys(5, 1);
keys(5, 3.5, 200);
keys(5, 4);
for (let bar = 6; bar <= 8; bar++) for (let beat = 1; beat <= 4; beat++) keys(bar, beat);
keys(7, 2.5, 200);
for (let bar = 1; bar <= 8; bar++) notes.push({ track: 2, channel: 1, tick: at(bar, 1), len: 900, pitch: 36 + (bar % 4) * 2, vel: 100 });
export const NOTES: readonly Note[] = notes;
export const FIRST_AFTER = { tick: at(5, 3.5), place: '5:3.5' } as const;
export const PROGRAMS: Record<number, number> = { 1: 0, 2: 33 };

const vlq = (n: number): number[] => {
  const out = [n & 0x7f];
  for (let v = n >> 7; v > 0; v >>= 7) out.unshift((v & 0x7f) | 0x80);
  return out;
};
interface Ev { tick: number; order: number; bytes: number[] }
function track(events: Ev[]): Buffer {
  const out: number[] = [];
  let tick = 0;
  for (const e of [...events].sort((a, b) => a.tick - b.tick || a.order - b.order)) {
    out.push(...vlq(e.tick - tick), ...e.bytes);
    tick = e.tick;
  }
  out.push(...vlq(Math.max(0, END_TICK - tick)), 0xff, 0x2f, 0x00);
  const head = Buffer.alloc(8);
  head.write('MTrk', 0, 'ascii');
  head.writeUInt32BE(out.length, 4);
  return Buffer.concat([head, Buffer.from(out)]);
}
export function midiFile(): Buffer {
  const header = Buffer.alloc(14);
  header.write('MThd', 0, 'ascii');
  header.writeUInt32BE(6, 4);
  header.writeUInt16BE(1, 8);
  header.writeUInt16BE(3, 10);
  header.writeUInt16BE(PPQ, 12);
  const conductor: Ev[] = [
    { tick: 0, order: 0, bytes: [0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08] },
    ...TEMPOS.map((t) => ({ tick: t.tick, order: 1, bytes: [0xff, 0x51, 0x03, (t.us >> 16) & 0xff, (t.us >> 8) & 0xff, t.us & 0xff] })),
  ];
  const tracks = [1, 2].map((n) => {
    const channel = NOTES.find((x) => x.track === n)!.channel;
    const events: Ev[] = [{ tick: 0, order: 0, bytes: [0xc0 | channel, PROGRAMS[n]!] }];
    for (const x of NOTES.filter((y) => y.track === n)) {
      events.push({ tick: x.tick, order: 2, bytes: [0x90 | channel, x.pitch, x.vel] });
      events.push({ tick: x.tick + x.len, order: 1, bytes: n === 2 ? [0x80 | channel, x.pitch, 64] : [0x90 | channel, x.pitch, 0] });
    }
    return track(events);
  });
  return Buffer.concat([header, track(conductor), ...tracks]);
}

export function sampleOf(tick: number, tempos: readonly { tick: number; us: number }[] = TEMPOS): number {
  let sum = 0n;
  tempos.forEach((t, i) => {
    const to = Math.min(tick, tempos[i + 1]?.tick ?? tick);
    if (to > t.tick) sum += BigInt(to - t.tick) * BigInt(t.us);
  });
  const per = BigInt(PPQ) * 1000n;
  return Number((2n * sum * 48n + per) / (2n * per));
}
export const sampleWithChangeAt = (tick: number, changeTick: number): number => sampleOf(tick, [TEMPOS[0], { tick: changeTick, us: TEMPOS[1].us }]);

export const SCORE_MAP: Record<string, { source: { synth: { preset: string } }; stem: string }> = {
  '0': { source: { synth: { preset: 'triangle' } }, stem: 'keys' },
  '33': { source: { synth: { preset: 'saw' } }, stem: 'bass' },
};

export const INPUTS = { 'midbar.mid': midiFile } as const;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) throw Error('usage: node tests/acceptance/5453/fixtures.ts <folder>');
  mkdirSync(dir, { recursive: true });
  for (const [name, make] of Object.entries(INPUTS)) {
    const bytes = make();
    writeFileSync(join(dir, name), bytes);
    console.log(`${sha256(bytes)}  ${name}`);
  }
}
