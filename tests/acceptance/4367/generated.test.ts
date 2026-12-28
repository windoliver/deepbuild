import { describe, expect, it } from 'vitest';
import { generateRust, listSchemas } from '../../../packages/contracts/src/index.ts';
import { serializationBodies } from './helpers.ts';

const MAX_LINES = 30_000;
const MAX_BYTES = 1_200_000;
const PARSE_CALL = /\bparse(?:_lossy)?\s*\(/;

function generatedTexts(): string[] {
  const output: unknown = generateRust(listSchemas());
  if (typeof output === 'string') return [output];
  if (output && typeof output === 'object') return Object.values(output as Record<string, unknown>).filter((text): text is string => typeof text === 'string');
  throw Error(`BLOCKED: generateRust(listSchemas()) returned ${typeof output}, neither Rust text nor files of it`);
}

describe('#4367 AC1 generated Rust size and serialization paths', () => {
  it('#4367.1e827a90 generateRust over all contract schemas writes at most 30,000 lines and 1.2 MB of Rust', () => {
    const texts = generatedTexts();
    const lines = texts.reduce((sum, text) => sum + text.split('\n').length - (text.endsWith('\n') ? 1 : 0), 0);
    const bytes = texts.reduce((sum, text) => sum + Buffer.byteLength(text), 0);
    expect({ lines: lines <= MAX_LINES, bytes: bytes <= MAX_BYTES }, `${texts.length} file(s): ${lines} lines, ${bytes} bytes`).toEqual({ lines: true, bytes: true });
  });

  it('#4367.1e827a90 no to_json or write_json body generateRust writes calls parse()', () => {
    const bodies = generatedTexts().flatMap((text) => serializationBodies(text));
    expect(bodies.length, 'the generated Rust holds to_json or write_json bodies').toBeGreaterThan(0);
    const parsing = bodies.filter((body) => PARSE_CALL.test(body));
    expect(parsing.length, `serialization bodies that call parse(), of ${bodies.length}; the first:\n${parsing[0]?.slice(0, 300) ?? ''}`).toBe(0);
  });
});
