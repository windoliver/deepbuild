import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import { checkCall, onLogic } from '../533/helpers.ts';
import { assemble } from '../555/helpers.ts';
import { crawlerTwinPiece, crawlerTwinProgram, crawlerTwinText } from '../556/programs.ts';
import { show, type Obj } from './helpers.ts';

const READS_AT = 0;
const WRITES_AT = 40960;
const CRAWLER = 'crawler';
const WALLS_ONE_SEED_IN_50 = '(i64.eqz (i64.rem_u (local.get $seed) (i64.const 50)))';

function seedInitGets(documentSeed: number, item: string): bigint {
  const seed = Buffer.alloc(8);
  seed.writeBigInt64LE(BigInt(documentSeed));
  const step = Buffer.alloc(8);
  return createHash('sha256').update(seed).update(item).update(Buffer.alloc(1)).update(step).digest().readBigInt64BE(0);
}
const wallsEveryRunBut = (runSeeds: number[]): string =>
  `(i32.eqz ${runSeeds.map((seed) => `(i64.eq (local.get $seed) (i64.const ${seedInitGets(seed, CRAWLER)}))`).reduce((all, one) => `(i32.or ${all} ${one})`)})`;

export function crawlerWithAnExitOnlyFor(runSeeds: number[], documentSeed: number): Obj {
  const walled = crawlerTwinPiece(crawlerTwinProgram('walled'), 'walled', documentSeed);
  const [reply] = onLogic([checkCall(walled as never)]) as Obj[];
  const entries = reply?.['items']?.[CRAWLER]?.['layout']?.['entries'] as { region: string; name: string; offset: number }[] | undefined;
  expect(entries, `deep-logic check gives the walled crawler's layout: ${show(reply)}`).toBeDefined();
  const offset = (region: string, name: string): number => entries!.find((e) => e.region === region && e.name === name)!.offset;
  const text = crawlerTwinText('walled', READS_AT + offset('reads', 'aim'), READS_AT + offset('reads', 'wait_key'), READS_AT + offset('reads', 'stairs'), (name) => WRITES_AT + offset('writes', name));
  const parts = text.split(WALLS_ONE_SEED_IN_50);
  expect(parts, 'the walled crawler decides once, on its seed, whether its exits are walled').toHaveLength(2);
  return crawlerTwinPiece(assemble('crawler5909', parts.join(wallsEveryRunBut(runSeeds))), 'walled', documentSeed);
}
