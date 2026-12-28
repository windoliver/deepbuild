import { admitted as admitted531, checkCall as checkCall531, piece as piece531, seeded as seeded531, yours as yours531, type Entry as Entry531, type Layout as Layout531 } from '../531/helpers.ts';
import { probe as probe531, quiz, tableCopy, touchPages } from '../531/programs.ts';
import { bakeCall, bytesOf, layoutFor, onMac, piece, yours, type BakeSpec, type JsonObject } from '../532/helpers.ts';
import { flockPiece, windTrack } from '../532/flock.ts';
import { ASSET_BYTES, atlas, hungry, layoutProbe, secret } from '../532/programs.ts';
import { WIDE_PAGES, bandedPiece } from './helpers.ts';

let layouts531: Record<string, Layout531> | undefined;
function layout531(id: string): Layout531 {
  if (!layouts531) {
    const [table, quizReply] = onMac([
      checkCall531(piece531({ seed: 531_05, controls: ['nudge'], items: { table: { program: probe531(), reads: ['nudge'], writes: { acc: { type: 'i32' }, mix: { type: 'f64' } } } } })),
      checkCall531(piece531({ seed: 531_02, controls: ['start'], items: { quiz: { program: probe531(), reads: ['start'], writes: { order: { type: 'i32', count: 5 }, seed: { type: 'i32', count: 2 } } } } })),
    ]);
    layouts531 = { table: admitted531(table!, 'check of the table item')['table']!.layout, quiz: admitted531(quizReply!, 'check of the quiz item')['quiz']!.layout };
  }
  return layouts531[id]!;
}
function nudges(steps: number): Entry531[] {
  const r = seeded531(531_05);
  const out: Entry531[] = [];
  for (let k = 1; k < steps; k++) if (r() < 0.025) out.push(yours531('nudge', k, Math.floor(r() * 5)));
  return out;
}
const from = (list: number[], steps: number): { from: number; steps: number }[] => list.map((f) => ({ from: f, steps: steps - f }));

export interface Case { name: string; call: () => JsonObject }
export const CASES: Case[] = [
  {
    name: '532 flock',
    call: () => bakeCall(flockPiece(), {
      steps: 600, track: windTrack(532_02, 600), restores: from([0, 120, 240, 360], 600),
      probes: [{ at: 300, entries: [yours('wind', 302, 0.5, 1)], steps: 60 }],
    }),
  },
  {
    name: '532 secret',
    call: () => {
      const writes = { shown: { type: 'i32' as const }, tick: { type: 'i32' as const } };
      const l = layoutFor({ program: layoutProbe(), reads: ['a', 'reveal'], writes }, ['a', 'reveal']);
      const p = piece({ seed: 532_03, controls: ['a', 'reveal'], items: { flag: { program: secret(l), reads: ['a', 'reveal'], writes } } });
      return bakeCall(p, { steps: 240, track: [yours('a', 30, 1)], restores: from([0, 60, 120, 180], 240), probes: [{ at: 120, entries: [yours('reveal', 121, 1, 1)], steps: 30 }] });
    },
  },
  {
    name: '532 atlas',
    call: () => {
      const writes = { start_sum: { type: 'i32' as const }, step0_sum: { type: 'i32' as const }, len: { type: 'i32' as const } };
      const l = layoutFor({ program: layoutProbe(), writes });
      const p = piece({ seed: 532_04, items: { atlas: { program: atlas(l, 65_536), writes, assets: [bytesOf(532_041, ASSET_BYTES)], budget: { fuel: 4_000_000 } } } });
      return bakeCall(p, { steps: 240, restores: from([0, 60, 120, 180], 240) });
    },
  },
  {
    name: '532 hungry',
    call: () => bakeCall(piece({ seed: 532_02, class: 'figure', items: { hungry: { program: hungry(), writes: { k: { type: 'i32' } } } } }), { steps: 12 }),
  },
  {
    name: '531 table',
    call: () => {
      const p = piece531({ seed: 531_05, controls: ['nudge'], items: { table: { program: tableCopy(layout531('table')), reads: ['nudge'], writes: { acc: { type: 'i32' }, mix: { type: 'f64' } } } } });
      return bakeCall(p, {
        steps: 600, track: nudges(600) as unknown as NonNullable<BakeSpec['track']>, restores: from([0, 60, 180, 300], 600),
        probes: [0, 120, 240].map((c) => ({ at: c, entries: [yours531('nudge', c + 3, 2, 1)] as unknown as NonNullable<BakeSpec['track']>, steps: 60 })),
      });
    },
  },
  {
    name: '531 pages',
    call: () => bakeCall(piece531({ seed: 531_07, items: { mem: { program: touchPages(), writes: { k: { type: 'i32' } }, checkpoint: { every: 4 } } } }), { steps: 16, restores: [{ from: 4, steps: 8 }, { from: 8, steps: 8 }] }),
  },
  {
    name: '531 quiz toured',
    call: () => {
      const tour = { keys: { start: [[0.6, 1, 'hold']] }, idle_after: 1.4, resume_after: 3.6, loop: false };
      const p = piece531({ seed: 531_02, controls: ['start'], tour, items: { quiz: { program: quiz(layout531('quiz')), reads: ['start'], writes: { order: { type: 'i32', count: 5 }, seed: { type: 'i32', count: 2 } } } } });
      return bakeCall(p, { steps: 240, restores: from([0, 60, 120, 180], 240) });
    },
  },
  {
    name: 'banded 64 MiB',
    call: () => bakeCall(bandedPiece(WIDE_PAGES), { steps: 240, restores: from([0], 240) }),
  },
];
