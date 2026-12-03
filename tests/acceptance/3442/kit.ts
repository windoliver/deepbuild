import { burn, isObject, sha256, type Json, type JsonObject } from './programs.ts';

export const TRAP_FUEL = 1_000_000;
export const TRAP_STEPS = 4;
export const PAST_ITEM = 'runs_past';
export const PAST_COUNTS = [1_000, 50_000, 200_000, 1_000] as const;

export interface KitFixture { name: string; document: JsonObject }
export function logicKitFixtures(reply: unknown): KitFixture[] {
  const list = isObject(reply) && Array.isArray(reply['fixtures']) ? reply['fixtures'] : [];
  return list.filter(isObject).filter((f) => f['module'] === 'logic' && typeof f['name'] === 'string' && isObject(f['document']))
    .map((f) => ({ name: f['name'] as string, document: f['document'] as JsonObject }));
}

export function trapPiece(f: KitFixture): JsonObject {
  const doc = f.document;
  const assets: JsonObject = {};
  const items: JsonObject = {};
  for (const [id, item] of Object.entries(isObject(doc['items']) ? doc['items'] : {})) {
    if (!isObject(item) || item['kind'] !== 'logic@1') continue;
    const given = item['params'];
    if (!isObject(given)) continue;
    const { wasm, program, budget, ...params } = given;
    let named: Json | undefined = program;
    if (typeof wasm === 'string') {
      named = sha256(Buffer.from(wasm, 'base64'));
      assets[named] = wasm;
    }
    items[id] = { kind: 'logic@1', params: { ...params, program: named ?? null, budget: { ...(isObject(budget) ? budget : {}), fuel: TRAP_FUEL } } };
  }
  const past = burn(PAST_COUNTS);
  assets[past.sha] = past.b64;
  items[PAST_ITEM] = { kind: 'logic@1', params: { program: past.sha, step_rate: 60, writes: { acc: { type: 'i32' } }, budget: { fuel: TRAP_FUEL } } };
  return { seed: typeof doc['seed'] === 'number' ? doc['seed'] : 0, assets, items };
}

export const bakeCall = (piece: JsonObject, steps: number): JsonObject => ({ call: 'bake', piece, track: [], steps });

export interface StepSeen { step: number; hash: string | null; failed: boolean }
export interface TrapSeen { item: string; step: number | null; kind: string; function: Json; offset: Json }
export interface Outcome { steps: Record<string, StepSeen[]>; traps: TrapSeen[] }

export function outcomeOf(reply: unknown): Outcome | string {
  if (!isObject(reply) || reply['ok'] !== true) return `the bake didn't run: ${JSON.stringify(reply).slice(0, 600)}`;
  const steps: Record<string, StepSeen[]> = {};
  for (const record of Array.isArray(reply['steps']) ? reply['steps'] : []) {
    if (!isObject(record) || !Number.isSafeInteger(record['step']) || !isObject(record['items'])) continue;
    for (const [id, row] of Object.entries(record['items'])) {
      if (!isObject(row)) continue;
      (steps[id] ??= []).push({ step: record['step'] as number, hash: typeof row['hash'] === 'string' ? row['hash'] : null, failed: row['failed'] === true });
    }
  }
  for (const list of Object.values(steps)) list.sort((a, b) => a.step - b.step);
  const traps = (Array.isArray(reply['traps']) ? reply['traps'] : []).filter(isObject).map((t): TrapSeen => ({
    item: String(t['item']), step: Number.isSafeInteger(t['step']) ? (t['step'] as number) : null, kind: String(t['kind']), function: t['function'] ?? null, offset: t['offset'] ?? null,
  }));
  traps.sort((a, b) => `${a.item}/${a.step}`.localeCompare(`${b.item}/${b.step}`));
  return { steps, traps };
}

const trapInWords = (t: TrapSeen | undefined): string => (t ? `${t.kind} at step ${t.step} (function ${JSON.stringify(t.function)}, offset ${JSON.stringify(t.offset)})` : 'no trap');

export function outcomeProblems(fixture: string, base: Outcome, now: Outcome | string): string[] {
  if (typeof now === 'string') return [`${fixture}: ${now}`];
  const out: string[] = [];
  for (const item of new Set([...Object.keys(base.steps), ...Object.keys(now.steps)])) {
    const was = base.steps[item] ?? [];
    const is = now.steps[item] ?? [];
    for (const step of new Set([...was.map((s) => s.step), ...is.map((s) => s.step)])) {
      const a = was.find((s) => s.step === step);
      const b = is.find((s) => s.step === step);
      if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) {
        out.push(`${fixture}: ${item} at step ${step} was ${a ? `hash ${a.hash}${a.failed ? ', failed' : ''}` : 'not stepped'} on the merge base, and is ${b ? `hash ${b.hash}${b.failed ? ', failed' : ''}` : 'not stepped'} here`);
        break;
      }
    }
    const trapsWere = base.traps.filter((t) => t.item === item);
    const trapsAre = now.traps.filter((t) => t.item === item);
    if (JSON.stringify(trapsWere) !== JSON.stringify(trapsAre)) {
      out.push(`${fixture}: ${item} trapped ${trapsWere.map(trapInWords).join(', ') || 'nowhere'} on the merge base, and ${trapsAre.map(trapInWords).join(', ') || 'nowhere'} here`);
    }
  }
  return out;
}

export function runsPastTrap(o: Outcome): TrapSeen | undefined {
  return o.traps.find((t) => t.item === PAST_ITEM && t.kind === 'fuel' && t.step !== null);
}
