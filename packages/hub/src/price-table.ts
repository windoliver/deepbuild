import { readFileSync } from 'node:fs';
import { isObj, type Obj } from './hub-shared.js';

export function priceIn(prices: string | undefined, check: string, of: 'prices' | 'costs'): number | null {
  if (!prices) return null;
  try {
    const table = (JSON.parse(readFileSync(prices, 'utf8')) as Obj)[of];
    const usd = isObj(table) ? table[check] : undefined;
    return typeof usd === 'number' && Number.isFinite(usd) && usd >= 0 ? usd : null;
  } catch {
    return null;
  }
}
