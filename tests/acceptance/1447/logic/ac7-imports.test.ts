import { describe, expect, it } from 'vitest';
import { AC, PAINTER, TIMEOUT, changeLogic, checkCall, livePiece, onLogic, show, type JsonObject } from './helpers.ts';
import { GEN_ASK_QUERY, NET_FETCH, asker, type Imported } from './programs.ts';

const ID = AC[7];

function importRefusalFailures(reply: JsonObject | undefined, imported: Imported): string[] {
  const failures: string[] = [];
  if (reply?.['ok'] !== false || reply['code'] !== 'subset_refused') failures.push(`check doesn't refuse the program importing ${imported.module}.${imported.name} with the subset check's subset_refused: ${show(reply)}`);
  if (reply?.['item'] !== PAINTER) failures.push(`the refusal doesn't name the item ${PAINTER}: ${show(reply)}`);
  const refusals = Array.isArray(reply?.['refusals']) ? (reply['refusals'] as JsonObject[]) : [];
  const named = refusals.some((r) => r['rule'] === 'import' && JSON.stringify(r['import']) === JSON.stringify({ module: imported.module, name: imported.name }));
  if (!named) failures.push(`no refusal with rule import names ${imported.module}.${imported.name}: ${show(reply)}`);
  const others = refusals.filter((r) => r['rule'] !== 'import');
  if (others.length) failures.push(`the program without its import is admitted, yet check refuses more than the import: ${show(others as unknown as JsonObject)}`);
  return failures;
}

describe(`AC7 ${ID} logic's import list stays empty: the sandbox subset check refuses a program that imports a network call`, () => {
  it(`AC7 ${ID} an item asking gen.ask@1 with live templates and no import is admitted at check, and the same program importing net.fetch is refused naming the import`, () => {
    const bin = changeLogic();
    const [admitted, fetching] = onLogic(bin, [checkCall(livePiece(asker())), checkCall(livePiece(asker(NET_FETCH)))]);
    expect(admitted?.['ok'], `check admits the item that asks gen.ask@1 and imports nothing: ${show(admitted)}`).toBe(true);
    const failures = importRefusalFailures(fetching, NET_FETCH);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);

  it(`AC7 ${ID} the same program asking through an imported gen.ask@1 query function is refused at check naming the import: gen.ask@1 is a between-step service, never an import`, () => {
    const [asking] = onLogic(changeLogic(), [checkCall(livePiece(asker(GEN_ASK_QUERY)))]);
    const failures = importRefusalFailures(asking, GEN_ASK_QUERY);
    expect(failures, failures.join('\n')).toEqual([]);
  }, TIMEOUT);
});
