import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { putEvidence, useBinary, useTemp } from '../499/video/helpers.ts';
import { BOARD, DOC, ITEM_BOX, answered, boardOf, evalPixels, importCall, present, scenario, show, showRun, snapshot, type JsonObject } from '../1488/helpers.ts';
import {
  CUT_COLOR, CUT_NAME, PLANT, PROFILE_NAME, WIDE_CLIPPED, checkFixtures, cutPng, intakeOf, madeByColor, noticeFailures, rgbAt, tuple, widePng,
} from './helpers.ts';

const showBin = useBinary('deep-show');
const temp = useTemp('2380-unapplied');
// deadline: one deep-show run of an import, a show and a snapshot, far under an hour even on a loaded machine
const TIMEOUT = 3_600_000;

interface Shown { sha: string; file: string; replies: JsonObject[]; evidence: string }
function cutShown(planted?: string): Shown {
  const dir = temp();
  const bytes = cutPng();
  const file = join(dir, 'cut-short.png');
  writeFileSync(file, bytes);
  const evidence = join(dir, 'evidence');
  const sha = putEvidence(evidence, bytes);
  const item: JsonObject = { id: 'cut', kind: 'image@1', layer: 'main', name: 'Cut-short profile', order: 'a0', params: { asset: sha, box: ITEM_BOX, fit: 'contain', alt: 'The #2380 suite\'s picture whose profile is cut short' } };
  const doc = boardOf('cut', BOARD, [item], { cut: sha });
  const run = showRun(showBin(), scenario(evidence, [importCall(file), present(DOC.a, doc), evalPixels(DOC.a, 0)], planted));
  return { sha, file, replies: answered(run, `${planted ? `planted ${planted}: ` : ''}the intake of the cut-short PNG, then a board that shows it`), evidence };
}

describe('AC5 #2380.df8e22e4 a profile that can\'t be applied is named, and clipped colors are counted', () => {
  it('AC5 #2380.df8e22e4 a fixture whose embedded profile is cut short draws as stored and raises image.profile_unapplied, naming the asset and the profile', () => {
    checkFixtures();
    const s = cutShown();
    const [imported, shown, evaluated] = s.replies as [JsonObject, JsonObject, JsonObject];
    const i = intakeOf(imported, s.evidence, s.file, 'the cut-short PNG');
    expect(i.sha, 'the picture is kept as stored: the asset is the file, by its SHA-256').toBe(s.sha);
    expect(madeByColor(i.asset), `nothing was converted: ${show(i.asset)}`).toBeNull();
    const drawn = snapshot(s.evidence, evaluated);
    expect(typeof drawn === 'string' ? drawn : '', 'the board is drawn').toBe('');
    const got = rgbAt(drawn as Exclude<typeof drawn, string>, 120, 120);
    expect(Math.max(...got.map((v, k) => Math.abs(v - CUT_COLOR[k]!))) <= 2, `the picture draws as stored: the pixel (120, 120) is ${tuple(got)}, the stored color is ${tuple(CUT_COLOR)} within 2 codes`).toBe(true);
    const failures = noticeFailures([imported, shown, evaluated], s.sha, CUT_NAME, 'the cut-short PNG');
    expect(failures, failures.join(' | ')).toEqual([]);
    console.log(`AC5 #2380.df8e22e4 the cut-short PNG ${s.sha} draws ${tuple(got)}`);
  }, TIMEOUT);

  it('AC5 #2380.df8e22e4 planted intake_raises_no_notice raises nothing for the cut-short profile and fails', () => {
    const s = cutShown(PLANT.raisesNothing);
    const failures = noticeFailures(s.replies, s.sha, CUT_NAME, `planted ${PLANT.raisesNothing}: the cut-short PNG`);
    expect(failures.length, `the notice check fails on the plant: ${failures.join(' | ') || 'no failure'}`).toBe(1);
    console.log(`AC5 #2380.df8e22e4 planted ${PLANT.raisesNothing} fails as it should: ${failures[0]}`);
  }, TIMEOUT);

  it('AC5 #2380.df8e22e4 a Display P3 fixture whose colors fall outside sRGB reports its clipped count, 37 as the fixture states', () => {
    const dir = temp();
    const file = join(dir, 'wide.png');
    writeFileSync(file, widePng());
    const evidence = join(dir, 'evidence');
    const [reply] = answered(showRun(showBin(), scenario(evidence, [importCall(file)])), 'the intake of the wide-gamut PNG') as [JsonObject];
    const i = intakeOf(reply, evidence, file, 'the wide-gamut PNG');
    const color = madeByColor(i.asset);
    expect(color?.['from'], `made_by.color.from names the profile "${PROFILE_NAME}": ${show(i.asset['made_by'])}`).toBe(PROFILE_NAME);
    expect(color?.['clipped'], `made_by.color.clipped counts the fixture's ${WIDE_CLIPPED} pixels outside sRGB: ${show(i.asset['made_by'])}`).toBe(WIDE_CLIPPED);
  }, TIMEOUT);
});
