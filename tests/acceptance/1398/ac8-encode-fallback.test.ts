import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ENCODE_FALLBACK, H264_AAC, HARDWARE_TOOL, ID, TIMEOUT, blocked, brief, docId, exportCall, exportedOf, jobTool, none, pinned, present, presentedOf, proof,
  putEvidence, qualifyCall, requireGpu, requireReferenceMac, rowText, rowsOf, runShow, scenarioOf, smallSoundFilm, softwareH264, surfaceAttachFails, toneWav,
  useBins, useFolders, type Exported, type JsonValue, type Row, type ShowPlanted,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const FILM = docId(1);
const FRAMES = 60;
const toolName = (id: string): string => id.split('@')[0]!;

function film(dir: string): { evidence: string; document: ReturnType<typeof smallSoundFilm> } {
  const evidence = join(dir, 'evidence');
  return { evidence, document: smallSoundFilm(putEvidence(evidence, toneWav(FRAMES / 60)), FRAMES) };
}
function recorded(e: Exported, what: string): void {
  proof(what, { encoder: e.receipt['encoder'] as JsonValue, handoff: e.handoff, degradations: e.receipt['degradations'] ?? null });
}

function throughHardware(fault: boolean): Exported {
  const dir = folder();
  const what = fault ? `the H.264 export with ${HARDWARE_TOOL}'s surface attach forced to fail` : `the H.264 export with ${HARDWARE_TOOL}'s surface attach granted`;
  const { evidence, document } = film(dir);
  const [held, reply] = runShow(bin('deep-show'), scenarioOf(evidence, [FILM], [present(FILM, document), exportCall(FILM, join(dir, 'film.mp4'), H264_AAC)],
    fault ? { fault: surfaceAttachFails(HARDWARE_TOOL) } : {}));
  presentedOf(held!, `${what}: the film`);
  const exported = exportedOf(reply!, what);
  expect([exported.encoder, exported.frames], `${what}: the hardware tool encoded the film's ${FRAMES} frames`).toEqual([HARDWARE_TOOL, FRAMES]);
  recorded(exported, what);
  return exported;
}

function bothTools(rows: readonly Row[], software: string): Row[] {
  return rowsOf(rows, ENCODE_FALLBACK).filter((r) => [toolName(HARDWARE_TOOL), toolName(software)].every((t) => r.name.includes(t) || r.consequence.includes(t)));
}
function throughSoftware(planted?: ShowPlanted): string[] {
  const dir = folder();
  const software = softwareH264(bin('deep-show'));
  const what = `${planted ? `planted ${planted}: ` : ''}the H.264 export through ${software.id}, which its brief pins in place of ${HARDWARE_TOOL}`;
  const { evidence, document } = film(dir);
  const [held, qualified, reply] = runShow(bin('deep-show'), scenarioOf(evidence, [FILM], [
    present(FILM, document), qualifyCall(software.id), exportCall(FILM, join(dir, 'film.mp4'), { ...H264_AAC, ...pinned(software.id) }),
  ], { job_tools: [jobTool(software, dir)], ...(planted ? { planted } : {}) }));
  presentedOf(held!, `${what}: the film`);
  if (qualified!['outcome'] === 'blocked') blocked(`the software tool can't be qualified on this machine: ${brief(qualified, 400)}`);
  expect(qualified!['outcome'], `the software tool ${software.id} is qualified: ${brief(qualified, 1200)}`).toBe('qualified');
  const exported = exportedOf(reply!, what);
  expect([exported.encoder, exported.frames], `${what}: the software tool encoded the film's ${FRAMES} frames`).toEqual([software.id, FRAMES]);
  expect((exported.receipt['encoder'] as { hardware?: JsonValue }).hardware, `${what}: the receipt's encoder is a software tool`).toBe(false);
  recorded(exported, what);
  if (exported.list.failures.length) return exported.list.failures;
  return bothTools(exported.list.rows, software.id).length > 0 ? []
    : [`${what}: no ${ENCODE_FALLBACK} row names both ${toolName(HARDWARE_TOOL)} and ${toolName(software.id)}: ${brief(exported.receipt['degradations'], 600)}`];
}

describe(`${ID[8]} the receipt says when the encode fell back`, () => {
  it(`${ID[8]} on the reference Mac, with the hardware tool's surface attach forced to fail, the receipt lists encode_fallback with copy as the handoff`, () => {
    requireReferenceMac('the hardware tool\'s surface hand-off');
    const exported = throughHardware(true);
    const failures = [...exported.list.failures];
    if (exported.handoff !== 'copy') failures.push(`the receipt's handoff reads ${exported.handoff}, not copy`);
    if (!exported.list.failures.length && rowsOf(exported.list.rows, ENCODE_FALLBACK).length === 0) failures.push(`the receipt lists no ${ENCODE_FALLBACK} row: ${brief(exported.receipt['degradations'], 600)}`);
    none(failures, ID[8]);
  }, TIMEOUT);

  it(`${ID[8]} on the reference Mac, with the surface attach granted, the frames reach the hardware tool as surfaces and the list is empty`, () => {
    requireReferenceMac('the hardware tool\'s surface hand-off');
    const exported = throughHardware(false);
    const failures = [...exported.list.failures];
    if (exported.handoff !== 'surface') failures.push(`the receipt's handoff reads ${exported.handoff}, not surface`);
    if (exported.list.rows.length) failures.push(`the receipt lists ${exported.list.rows.map(rowText).join(', ')}: with the surface attach granted the list is empty`);
    none(failures, ID[8]);
  }, TIMEOUT);

  it(`${ID[8]} with the hardware H.264 tool withheld and the software tool qualified, the receipt lists encode_fallback naming both tools`, () => {
    requireGpu('an H.264 export');
    none(throughSoftware(), ID[8]);
  }, TIMEOUT);

  it(`${ID[8]} a planted caller that never records the encode fallback still lists it, naming both tools`, () => {
    requireGpu('an H.264 export');
    none(throughSoftware('encode_fallback_never_recorded'), ID[8]);
  }, TIMEOUT);
});
