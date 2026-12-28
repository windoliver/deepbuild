import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_COMBOS, ALL_KEYS, ALL_TARGETS, OfflinePage, TIMEOUT, appStillExport, comboName, exportedReceipt, fileOf, firstFrameHash,
  manifestStates, none, pageExport, rawFrameHash, requestsOutside, runShow, useShow, useTemp, walkSteps, walkthroughDoc, type Controls,
} from './helpers.ts';

const showBin = useShow();
const temp = useTemp();
const sameControls = (a: Controls, b: Controls): boolean => a.stage === b.stage && a.explode === b.explode && a.color === b.color;

describe('#169 AC1 redraft b: the 24-state walkthrough page', () => {
  it("AC1 #169.b1f34a83 the walkthrough's page reaches all 24 states offline in Chrome by every target and key, each still the app's raw frame", async () => {
    const bin = showBin();
    const dir = temp();
    const evidence = join(dir, 'evidence');
    const page = join(dir, 'page');
    const replies = runShow(bin, evidence, walkthroughDoc(), [pageExport(page), ...ALL_COMBOS.map((c, i) => appStillExport(join(dir, `app-${i}`), c))], 'the page and the app stills');

    const receipt = exportedReceipt(replies[0]!, 'the page export');
    expect(receipt['states'], 'the page export counts 24 states').toBe(24);
    const app = new Map(ALL_COMBOS.map((c, i) => [comboName(c), firstFrameHash(replies[i + 1]!, `the app's still of ${comboName(c)}`)]));
    expect(new Set(app.values()).size, 'the app draws the 24 states as 24 different frames').toBe(24);

    const manifest = manifestStates(page);
    expect(manifest.states.length, 'the manifest lists 24 states').toBe(24);
    const byId = new Map(manifest.states.map((s) => [s.id, s.controls]));

    const failures: string[] = [];
    const stillOf = new Map<string, string>();
    const reached = new Set<string>();
    const clicked = new Set<string>();
    const pressed = new Set<string>();
    const browser = await OfflinePage.open(join(page, 'index.html'));
    try {
      const start = await browser.shown();
      expect(start, 'the page shows a state').not.toBeNull();
      const record = async (state: string, expected: Controls, what: string): Promise<void> => {
        const controls = byId.get(state);
        if (!controls) { failures.push(`${what}: shows ${state}, which the manifest doesn't list`); return; }
        if (!sameControls(controls, expected)) { failures.push(`${what}: lands in ${state} (${comboName(controls)}), not ${comboName(expected)}`); return; }
        reached.add(state);
        const src = await browser.stillShown();
        if (!src) { failures.push(`${what}: ${state} shows no still`); return; }
        const before = stillOf.get(comboName(expected));
        if (before && before !== src) failures.push(`${what}: ${comboName(expected)} shows ${src}, and earlier ${before}`);
        stillOf.set(comboName(expected), src);
      };
      if (start !== manifest.start) failures.push(`the page opens in ${String(start)}, not its manifest's start ${manifest.start}`);
      await record(start!,{ stage: 's1', explode: false, color: 'amber' }, 'the start');
      for (const [k, step] of walkSteps().entries()) {
        const what = `step ${k + 1} (${step.how} ${step.name})`;
        const { seen } = await browser.now();
        if (step.how === 'click') {
          const missing = await browser.click(step.name);
          if (missing) { failures.push(`${what}: ${missing}`); break; }
          clicked.add(step.name);
        } else {
          await browser.press(step.name);
          pressed.add(step.name);
        }
        const landed = await browser.landing(seen);
        if (landed.problem || !landed.state) { failures.push(`${what}: ${landed.problem ?? 'no state'}`); break; }
        await record(landed.state, step.expect, what);
      }
      for (const r of requestsOutside(browser.requests, page)) failures.push(`a request outside the page's folder: ${r}`);
      for (const e of browser.errors) failures.push(`the page threw: ${e}`);
    } finally {
      await browser.close();
    }

    for (const t of ALL_TARGETS) if (!clicked.has(t)) failures.push(`the target ${t} was never clicked`);
    for (const key of ALL_KEYS) if (!pressed.has(key)) failures.push(`the key ${key} was never pressed`);
    for (const s of manifest.states) if (!reached.has(s.id)) failures.push(`${s.id} (${comboName(s.controls)}) is never reached`);
    for (const c of ALL_COMBOS) {
      const src = stillOf.get(comboName(c));
      if (!src) { failures.push(`${comboName(c)}: no still seen`); continue; }
      let hash = '';
      try { hash = rawFrameHash(readFileSync(fileOf(src))); } catch (e) { failures.push(`${comboName(c)}: ${src} doesn't decode as a PNG: ${(e as Error).message}`); continue; }
      if (hash !== app.get(comboName(c))) failures.push(`${comboName(c)}: the still ${src} decodes to ${hash}, the app's export recorded ${app.get(comboName(c))}`);
    }
    none(failures, 'the walkthrough page, offline in Chrome');
  }, TIMEOUT);
});
