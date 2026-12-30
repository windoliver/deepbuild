import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MERGE_BASE_SKILL, SKILL_ON_DISK, dumpedKinds, fieldLinesOf, fieldMismatches, fieldNamesBySkillKind, kindsListedIn, useDeepShow } from './helpers.ts';

const deepShow = useDeepShow();

describe('#3829.7973d6f1 #3829.15ba35fd deep_kinds gives each kind the canvas skill lists its fields', () => {
  // deadline: every listed kind's deep_kinds call and the core's dump on a loaded machine; a run that never ends fails instead of hanging
  it('#3829.7973d6f1 #3829.15ba35fd one deep_kinds call per listed kind returns every field with the name, type, unit, range and default the core dump gives it, and every field the merge base skill lists for that kind', () => {
    const bin = deepShow();
    const dumped = dumpedKinds(bin);
    const listed = kindsListedIn(readFileSync(SKILL_ON_DISK, 'utf8'), new Set(dumped.keys()));
    expect(listed.length, 'the generated canvas skill Kinds section lists kinds the core dump holds').toBeGreaterThan(0);
    const replies = fieldLinesOf(bin, listed);
    const atBase = fieldNamesBySkillKind(readFileSync(MERGE_BASE_SKILL, 'utf8'));
    const problems = listed.flatMap((kind) => {
      const lines = replies.get(kind);
      if (typeof lines === 'string' || lines === undefined) return [`${kind}: ${lines ?? 'no reply'}`];
      const names = new Set(lines.map((l) => String(l['name'])));
      const missingFromBase = (atBase.get(kind) ?? []).filter((name) => !names.has(name)).map((name) => `${kind}.${name}: the merge base skill lists it, deep_kinds doesn't return it`);
      return [...fieldMismatches(kind, dumped.get(kind) ?? [], lines), ...missingFromBase];
    });
    expect(problems, `deep_kinds against the core dump and the merge base skill, over ${listed.length} listed kinds`).toEqual([]);
  }, 3_600_000);
});
