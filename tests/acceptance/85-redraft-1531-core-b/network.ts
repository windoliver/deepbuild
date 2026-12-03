import { openAsks } from '../../../packages/asks/src/index.ts';
import type { World } from '../85/helpers.ts';

export const API_HOST = 'api.anthropic.com:443';

export interface NetworkTry { host: string; reached: boolean; at: number }

export class TriedNetwork {
  private readonly finished: NetworkTry[] = [];
  tried(at: number, reached: boolean, host = API_HOST): void {
    this.finished.push({ host, reached, at });
  }
  read(): NetworkTry | null {
    return this.finished.shift() ?? null;
  }
}

export async function reopenAsksWithNetwork(w: World, network: TriedNetwork): Promise<void> {
  w.asks = await openAsks({ record: w.record, now: w.clock.now, deliver: (d) => { w.deliveries.push(d); }, home: w.home, threads: w.threads, network });
}
