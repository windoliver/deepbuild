import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { binderItem, BOUND_ACTIONS, piece, SETTINGS } from './fixtures.ts';
import { putEvidence, regionsOf, runShow, scenario, Script, sha256, type JsonObject, type Program } from './helpers.ts';
import { binderProgram, SLOTS, stubProgram } from './programs.ts';

export function binderFor(evidence: string, doc: string, controls: JsonObject, items: JsonObject[] = []): { document: JsonObject; program: Program } {
  const stub = stubProgram();
  putEvidence(evidence, stub.bytes);
  const s = new Script();
  s.present(doc, piece('bound', controls, [binderItem(stub), ...items], [stub]));
  const queried = s.regions(doc, 'rules');
  const map = regionsOf(runShow(scenario(evidence, doc, s.calls), 'the region map of the bound fixture')[queried]!, 'rules', 'the bound fixture');
  const program = binderProgram(map, BOUND_ACTIONS.length * SLOTS, SETTINGS);
  putEvidence(evidence, program.bytes);
  return { document: piece('bound', controls, [binderItem(program), ...items], [program]), program };
}

export function savesWith(dir: string, record: JsonObject): string {
  mkdirSync(dir, { recursive: true });
  const bytes = Buffer.from(JSON.stringify(record));
  writeFileSync(join(dir, `${sha256(bytes)}.profile`), bytes);
  return dir;
}
