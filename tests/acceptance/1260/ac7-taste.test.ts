import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AC, MOVED_WALL, PICTURES, brief, docId, evidenceBytes, inconclusive, isObject, judge, overlayCheck, planDoc, readTaste, resultOf, sha256, useBins, useFolders,
} from './helpers.ts';

const ID = AC.ac7;
const bin = useBins(['deep-show']);
const folder = useFolders();

describe(`${ID} screenshots from the check's own overlay output, judged only by the recorded taste call`, () => {
  it(`${ID} the check run writes the plan pass, the section pass, the moved-wall failure and the section cut from its overlay output, and the recorded call on exactly these says they look right; without it the run is INCONCLUSIVE`, () => {
    const evidence = folder();
    const [right, moved] = judge(bin('deep-show'), evidence, [
      { doc: docId(11), document: planDoc(), check: overlayCheck(), right: true },
      { doc: docId(12), document: planDoc({ moveOne: { wall: MOVED_WALL, by: [0.3, 0] } }), check: overlayCheck() },
    ]);
    expect(moved!.result, `the moved-wall build fails: ${brief(moved!.raw)}`).toBe('FAIL');
    const [plan, section, failed] = [resultOf(right!, 'plan'), resultOf(right!, 'section'), resultOf(moved!, 'plan')];
    const shots: Record<string, Buffer> = {
      'plan-pass.png': evidenceBytes(evidence, plan['overlay'], 'the plan pass overlay'),
      'section-pass.png': evidenceBytes(evidence, section['overlay'], 'the section pass overlay'),
      'moved-wall.png': evidenceBytes(evidence, failed['overlay'], 'the moved-wall plan pass overlay'),
      'section-cut.png': evidenceBytes(evidence, section['cut'], 'the section cut'),
    };
    mkdirSync(PICTURES, { recursive: true });
    const files: Record<string, string> = {};
    for (const [name, bytes] of Object.entries(shots)) { writeFileSync(join(PICTURES, name), bytes); files[name] = sha256(bytes); }
    const listed = Object.entries(files).map(([f, h]) => `  docs/evidence/1260/${f}  ${h}`).join('\n');
    const taste = readTaste();
    if (!taste) inconclusive(`no taste call is recorded: show the owner\n${listed}\nand record the call in tests/acceptance/1260/TASTE.json (README: The taste call)`);
    expect(taste['issue'], 'TASTE.json: issue').toBe(1260);
    expect(taste['criterion'], 'TASTE.json: criterion').toBe(ID);
    const recorded = isObject(taste['screenshots']) ? taste['screenshots'] : {};
    if (JSON.stringify(Object.entries(recorded).sort()) !== JSON.stringify(Object.entries(files).sort())) inconclusive(`the recorded call is on other pictures (${brief(recorded)}) than this run's:\n${listed}`);
    expect(['looks_right', 'looks_wrong'], 'TASTE.json: verdict').toContain(taste['verdict']);
    expect(taste['verdict'], `the recorded taste call says they look wrong: ${String(taste['note'] ?? '')}`).toBe('looks_right');
  });
});
