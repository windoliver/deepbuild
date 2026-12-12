import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Units { usd: number; gpu_hours: number }
export interface Cap { session?: Partial<Units>; day?: Partial<Units> }
const UNITS = ['usd', 'gpu_hours'] as const;
const zero = (): Units => ({ usd: 0, gpu_hours: 0 });

const reached = (cap: Partial<Units> | undefined, spent: Units): boolean =>
  cap !== undefined && UNITS.some((u) => (cap[u] === undefined ? spent[u] > 0 : spent[u] >= cap[u]!));

function lines(file: string): Record<string, unknown>[] {
  try {
    return readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
  } catch {
    return [];
  }
}

export class Spend {
  private readonly session = new Map<string, Units>();
  constructor(private readonly dir: string, private readonly now: () => number, private readonly hostedOnly: boolean) {}

  private day(): string {
    return new Date(this.now()).toISOString().slice(0, 10);
  }

  private dayOf(text: string): Units {
    const day = this.day();
    return lines(join(this.dir, 'spent.jsonl')).filter((r) => r.day === day && r.template === text)
      .reduce<Units>((sum, r) => ({ usd: sum.usd + Number(r.usd), gpu_hours: sum.gpu_hours + Number(r.gpu_hours) }), zero());
  }

  capped(name: string, text: string, cap: Cap | null): boolean {
    return cap !== null && (reached(cap.session, this.session.get(name) ?? zero()) || reached(cap.day, this.dayOf(text)));
  }

  add(name: string, text: string, cost: Record<string, unknown>): { session: Units; day: Units } | undefined {
    const usd = Number(cost.usd ?? 0);
    const gpu_hours = this.hostedOnly ? 0 : Number(cost.gpu_hours ?? 0);
    if (!(usd > 0 || gpu_hours > 0)) return undefined;
    const held = this.session.get(name) ?? zero();
    const session = { usd: held.usd + usd, gpu_hours: held.gpu_hours + gpu_hours };
    this.session.set(name, session);
    mkdirSync(this.dir, { recursive: true });
    appendFileSync(join(this.dir, 'spent.jsonl'), `${JSON.stringify({ day: this.day(), template: text, usd, gpu_hours })}\n`);
    return { session, day: this.dayOf(text) };
  }
}

export function released(dir: string): Record<string, number> {
  try {
    return JSON.parse(readFileSync(join(dir, 'releases.json'), 'utf8')) as Record<string, number>;
  } catch {
    return {};
  }
}

export function markRelease(dir: string, game: string): number {
  const marked = released(dir);
  marked[game] = (marked[game] ?? 0) + 1;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'releases.json'), JSON.stringify(marked));
  return marked[game];
}
