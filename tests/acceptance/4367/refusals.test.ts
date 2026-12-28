import { beforeAll, describe, expect, it } from 'vitest';
import { cargoBuild, compactFixture, REPO, run, type Build } from './helpers.ts';

let built: Build;
beforeAll(() => {
  built = cargoBuild(REPO, ['build', '--locked', '-q', '-p', 'deep-contracts', '--bin', 'deep-contracts'], 'deep-contracts', 'deep-contracts-check');
}, 40 * 60_000);

function checked(schema: string, lines: string[]): string[] {
  expect(built.ok, built.shown).toBe(true);
  const ran = run(built.bin, ['check', schema], REPO, process.env, `${lines.join('\n')}\n`);
  expect(ran.status, ran.out).toBe(0);
  return ran.out.trimEnd().split('\n');
}
const withField = (schema: string, edit: (value: Record<string, unknown>) => void): string => {
  const value = JSON.parse(compactFixture(schema)) as Record<string, unknown>;
  edit(value);
  return JSON.stringify(value);
};

describe('#4367 AC3 a decoder that takes an unlisted field or a malformed ULID is refused at its JSON Pointer', () => {
  it('#4367.fe34650e deep-contracts check refuses an unlisted field at the top and one nested in an object, each at its exact pointer', () => {
    expect(checked('hook.request@3', [
      compactFixture('hook.request@3'),
      withField('hook.request@3', (v) => { v.unlisted = 1; }),
      withField('hook.request@3', (v) => { v.heavy = { name: 'cargo', kinds: [], form: 'deep lease cargo test', unlisted: true }; }),
    ])).toEqual([
      'ok',
      'refused /unlisted: field is not listed',
      'refused /heavy/unlisted: field is not listed',
    ]);
  });

  it('#4367.fe34650e deep-contracts check refuses a malformed ULID at /id and at /ack', () => {
    const lowered = withField('hook.request@1', (v) => { v.id = '01K74FKZVK8Q2X5R7M3N9P4T6I'; });
    const short = withField('hook.request@1', (v) => { v.id = '01K74FKZVK8Q2X5R7M3N9P4T6'; });
    expect(checked('hook.request@1', [compactFixture('hook.request@1'), lowered, short])).toEqual(['ok', 'refused /id: not a ulid', 'refused /id: not a ulid']);
    const ack = withField('hook.ack@2', (v) => { v.ack = '81K74FKZVK8Q2X5R7M3N9P4T6W'; });
    expect(checked('hook.ack@2', [compactFixture('hook.ack@2'), ack])).toEqual(['ok', 'refused /ack: not a ulid']);
  });
});
