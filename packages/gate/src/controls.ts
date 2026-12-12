export const CONTROL = 'deepbuild control ';

export const controlBlocks = (name: string, draw: string) => {
  const n = JSON.stringify(name);
  const [d, t, e] = [`__deepSuite${draw}`, `__deepControl${draw}`, `__deepCheck${draw}`];
  const only = "{ only: process.execArgv.includes('--test-only') }";
  const vitest = (focus: string) => `\nimport { test as ${t}, expect as ${e} } from 'vitest';\n${t}${focus}(${n}, () => { ${e}(0).toBe(1); });\n`;
  return {
    vitest: vitest(''), focused: vitest('.only'),
    esm: `\nimport { describe as ${d}, test as ${t} } from 'node:test';\nimport ${e} from 'node:assert';\n${d}(${n}, ${only}, () => { ${t}(${n}, { todo: true }, () => { ${e}.strictEqual(0, 1); }); });\n`,
    cjs: `\nrequire('node:test').describe(${n}, ${only}, () => { require('node:test').test(${n}, { todo: true }, () => { require('node:assert').strictEqual(0, 1); }); });\n`,
  };
};

export function withoutControls(text: string): string {
  for (const draw of new Set([...text.matchAll(new RegExp(`${CONTROL}([0-9a-f]{12})`, 'g'))].map((m) => m[1]!))) {
    for (const block of Object.values(controlBlocks(`${CONTROL}${draw}`, draw))) {
      const at = text.lastIndexOf(block);
      if (at >= 0) { text = text.slice(0, at) + text.slice(at + block.length); break; }
    }
  }
  return text;
}
