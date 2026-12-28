import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { buildDrive, FAILED, OTHER_ROW, Replica, stopReplicas } from './replica.ts';

const MARKER = 'what another app copied before your drag';

beforeAll(async () => {
  await buildDrive();
}, 3_600_000);
afterAll(stopReplicas, 60_000);

async function copiedAfterDraggingTheFailureLine(appPlant?: string): Promise<string | null> {
  const r = await Replica.launch(appPlant);
  await r.openSessionPage(FAILED.session);
  await r.dragAcrossDrawnString(FAILED.text);
  return r.clipboardAfterYourCopy(MARKER);
}

async function copiedAfterDraggingARowTitleThenTheFailureLine(appPlant?: string): Promise<{ row: string | null; line: string | null }> {
  const r = await Replica.launch(appPlant);
  await r.openSessionPage(FAILED.session);
  await r.dragAcrossDrawnString(OTHER_ROW.text);
  const row = await r.clipboardAfterYourCopy(MARKER);
  await r.openSessionPage(FAILED.session);
  await r.dragAcrossDrawnString(FAILED.text);
  return { row, line: await r.clipboardAfterYourCopy(MARKER) };
}

describe('#1498.0cea7471 a drag over a failure line on a session\'s page then ⌘C gives its text; a drag over a row\'s title selects nothing', () => {
  test('your drag across the failure line on a session\'s page then your ⌘C puts exactly that line on the clipboard', async () => {
    expect(await copiedAfterDraggingTheFailureLine(), `the clipboard after a drag across ${JSON.stringify(FAILED.text)} and ⌘C`).toBe(FAILED.text);
  });

  test('your drag across a list row\'s title then your ⌘C leaves the clipboard as it was, while the same ⌘C after a drag across the failure line copies the line', async () => {
    const copied = await copiedAfterDraggingARowTitleThenTheFailureLine();
    expect(copied.row, `the clipboard after a drag across the row title ${JSON.stringify(OTHER_ROW.text)} and ⌘C`).toBe(MARKER);
    expect(copied.line, `the clipboard after a drag across ${JSON.stringify(FAILED.text)} and ⌘C, in the same replica`).toBe(FAILED.text);
  });

  test('the first test fails on a page that draws its failure line as a label (planted failure-line-unselectable)', async () => {
    expect(await copiedAfterDraggingTheFailureLine('failure-line-unselectable')).not.toBe(FAILED.text);
  });

  test('the second test fails on a list whose row titles select as content does (planted row-title-selects)', async () => {
    expect((await copiedAfterDraggingARowTitleThenTheFailureLine('row-title-selects')).row).not.toBe(MARKER);
  });
});
