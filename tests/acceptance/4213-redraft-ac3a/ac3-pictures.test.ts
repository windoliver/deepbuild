import { afterEach, expect, test } from 'vitest';
import { cleanup } from '../806/helpers.ts';
import { RECORDING, TEST_MS, againstBase, inconclusive, play3222, presentedOver, readRecord, recordSuite, writerLayerPictures } from './pictures.mjs';
import { play806 } from './play-806.ts';

afterEach(cleanup, 60_000);

interface PresentedLayer { doc: string; layer: string; docHash: string; picture: string | null; answer: { doc: string; rev: number }; base: (string | null)[] }
interface MissingLayer { doc: string; layer: string; docHash: string }

const short = (hash: unknown): string => (typeof hash === 'string' ? hash.slice(0, 12) : String(hash));

function differenceText(suite: string, mismatches: PresentedLayer[]): string {
  const first = mismatches[0]!;
  const layers = [...new Set(mismatches.map((m) => `"${m.layer}"`))];
  return `over #${suite}: writer layer "${first.layer}" of doc ${first.doc}, in the presented answer for doc ${first.answer.doc} at rev ${first.answer.rev}, `
    + `has picture ${short(first.picture)}; at the merge base that layer at its document's revision ${short(first.docHash)} had ${first.base.map(short).join(' or ')}. `
    + `${mismatches.length} presented writer layers differ, in ${layers.length} writer layers: ${layers.slice(0, 8).join(', ')}`;
}

function droppedText(suite: string, dropped: MissingLayer[]): string {
  const first = dropped[0]!;
  return `over #${suite}: writer layer "${first.layer}" of doc ${first.doc} is missing from the presented answer for its document's revision ${short(first.docHash)}, where the merge base presented it; ${dropped.length} such layers`;
}

async function expectBasePictures(suite: string, playSuite: (tmp: string) => Promise<{ code: number | null; late: boolean; tail: string }>): Promise<void> {
  if (RECORDING) {
    const played = await presentedOver(playSuite);
    recordSuite(suite, played, writerLayerPictures(played.streams).entries);
    return;
  }
  const base = readRecord(suite);
  const { ran, streams } = await presentedOver(playSuite);
  if (ran.late) throw inconclusive(`#${suite} ran past its time and was stopped: ${ran.tail.slice(-1500)}`);
  const observed = writerLayerPictures(streams);
  const { mismatches, uncovered, dropped, unreached } = againstBase(base, observed) as { mismatches: PresentedLayer[]; uncovered: PresentedLayer[]; dropped: MissingLayer[]; unreached: MissingLayer[] };
  expect(mismatches.length, mismatches.length ? differenceText(suite, mismatches) : '').toBe(0);
  expect(dropped.length, dropped.length ? droppedText(suite, dropped) : '').toBe(0);
  if (unreached.length) {
    const first = unreached[0]!;
    throw inconclusive(`over #${suite}: ${unreached.length} writer layers the merge base presented were never presented here, so their pictures were not compared; the first is "${first.layer}" of doc ${first.doc} at its document's revision ${short(first.docHash)} (the run exited ${ran.code}): ${ran.tail.slice(-1500)}`);
  }
  if (uncovered.length) {
    const first = uncovered[0]!;
    throw inconclusive(`over #${suite}: ${uncovered.length} presented writer layers have no picture at the merge base to compare with; the first is "${first.layer}" of doc ${first.doc} at its document's revision ${short(first.docHash)}`);
  }
  expect(observed.entries.length).toBeGreaterThan(0);
}

test("AC3 #4213.656806e0 every writer layer's picture hash in every presented over #806's suite equals the merge base's", () => expectBasePictures('806', play806), TEST_MS);

test("AC3 #4213.656806e0 every writer layer's picture hash in every presented over #3222's 16-session script equals the merge base's", () => expectBasePictures('3222', play3222), TEST_MS);
