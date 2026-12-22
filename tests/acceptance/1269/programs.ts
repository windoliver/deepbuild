import type { Program } from '../190/helpers.ts';
import { assemble } from '../416/interfaces/wat.ts';

export const MEMORY_MIB = 16;
const PAGES = MEMORY_MIB * 16;
const READS_AT = 0;
const DATA_AT = 4096;
const WRITES_AT = 0x10_0000;
const ASSETS_AT = 0x18_0000;
const STATE_AT = 0x40_0000;

type Write = { type: 'bool' | 'i32' | 'f64' | 'vec2'; count?: number };
export const writesOf = (slots: number): Record<string, Write> => ({
  pos: { type: 'vec2', count: slots }, heading: { type: 'f64', count: slots }, speed: { type: 'f64', count: slots },
  class: { type: 'i32', count: slots }, state: { type: 'i32', count: slots }, lane: { type: 'i32', count: slots }, alive: { type: 'bool', count: slots },
  entered: { type: 'i32' }, left: { type: 'i32' },
});

const SIGNATURES = { graph: ['i32', 'i32'], vehicle: ['i32', 'i32', 'f64', 'f64', 'i32'], go: ['i32', 'i64', 'i32'] };
type Export = keyof typeof SIGNATURES;
export const EXPORTS = Object.entries(SIGNATURES).map(([name, params]) => ({ name, params, results: [] as string[] }));

export interface Seat { lane: number; before: number; speed: number; class: number }
const f64 = (v: number): string => `(f64.const ${Number.isInteger(v) ? v.toFixed(1) : String(v)})`;
export function trafficProgram(module: string, seats: Seat[]): Program {
  const uses: Export[] = ['graph', ...(seats.length ? ['vehicle' as const] : []), 'go'];
  return assemble(`traffic_${module.replace(/[^a-z0-9]/gi, '_')}`, `
(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${uses.map((e) => `  (import "${module}" "${e}" (func $${e} (param ${SIGNATURES[e].join(' ')})))`).join('\n')}
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param $seed i64)
    (call $graph (i32.const ${STATE_AT}) (i32.const ${ASSETS_AT + 4}))
${seats.map((s) => `    (call $vehicle (i32.const ${STATE_AT}) (i32.const ${s.lane}) ${f64(s.before)} ${f64(s.speed)} (i32.const ${s.class}))`).join('\n')})
  (func (export "step") (param $k i64)
    (call $go (i32.const ${STATE_AT}) (local.get $k) (i32.const ${WRITES_AT})))
  (data (i32.const ${DATA_AT}) "\\00\\00\\00\\00\\00\\00\\00\\00"))`, 'program');
}
