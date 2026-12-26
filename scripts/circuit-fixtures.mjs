export const WRITES_AT = 4096;
const READS_AT = 0, DATA_AT = 49152, ASSETS_AT = 262144, STATE_AT = 1 << 20, PAGES = 32;
const FLICKS = 705_600_000;
const S = `(i32.const ${STATE_AT})`, G = `(i32.const ${ASSETS_AT + 4})`;
const sigOf = (e) => `(param ${e.params.join(' ')}) (result ${e.results.join(' ')})`;

export const sizeOf = (ws) => Object.values(ws).reduce((s, w) => s + Math.ceil(((w.type === 'f64' ? 8 : 4) * w.count) / 8) * 8, 0);
export const entry = (control, k, rate, value, seq) => ({ t: (k * FLICKS) / rate, seq, control, value, writer: 'you', player: 1 });
export const parts = (p, at) => Array.from({ length: p }, (_, j) => at[j] ?? 0);
export const mains = (from, to) => ({ id: 'mains', kind: 'source_ac', from, to, v_rms: 230, f: 50 });

export function circuitFixtures({ assembled, put, exports, headOf, tolerance, library }) {
  function program(name, module, c, rate, own) {
    const kinds = new Set(c.parts.map((p) => p.kind));
    const used = exports.filter((e) => e.name === 'node' || e.name === 'solve' || kinds.has(e.name));
    const text = `
(module
  (import "env" "__linear_memory" (memory ${PAGES} ${PAGES}))
${used.map((e) => `  (import "${module}" "${e.name}" (func $${e.name} ${sigOf(e)}))`).join('\n')}
  (global (export "reads_at") i32 (i32.const ${READS_AT}))
  (global (export "writes_at") i32 (i32.const ${WRITES_AT}))
  (global (export "assets_at") i32 (i32.const ${ASSETS_AT}))
  (func (export "init") (param $seed i64)
    ${[...c.nodes.map((_, i) => `(drop (call $node ${S} ${G} (i32.const ${i})))`), ...c.parts.map((p, i) => `(drop (call $${p.kind} ${S} ${G} (i32.const ${i})))`)].join('\n    ')})
  (func (export "step") (param $k i64)${own === undefined ? '' : `\n    ${own}`}
    (drop (call $solve ${S} (i32.const ${READS_AT}) (local.get $k) (i64.const ${rate})))
    (memory.copy (i32.const ${WRITES_AT}) ${S} (i32.const ${sizeOf(headOf(c))})))
  (data (i32.const ${DATA_AT}) "\\00\\00\\00\\00\\00\\00\\00\\00"))`;
    return assembled(name, text);
  }
  return function fixture(name, { c, rate, inputs = [], track = [], steps, expect, answer, module = library, links, more = {}, own, rules }) {
    const sha = program(name, module, c, rate, own);
    const params = {
      program: sha, step_rate: rate, ...(inputs.length ? { reads: inputs } : {}), writes: { ...headOf(c), ...more }, circuit: c,
      budget: { fuel: 10_000_000 }, ...(links ? { links } : {}),
    };
    const f = {
      name, item: { kind: 'logic@1', params }, ...(inputs.length ? { controls: Object.fromEntries(inputs.map((i) => [i, { kind: 'slider' }])) } : {}),
      track, steps, expect: { arrays: expect, tolerance }, answer, ...(rules ? { rules } : {}),
    };
    return put(`fixtures/${name}.json`, Buffer.from(`${JSON.stringify(f, null, 2)}\n`));
  };
}
