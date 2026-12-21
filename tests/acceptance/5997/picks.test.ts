import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FULL, REPO, TIMEOUT, failsNaming, none, useShow, useTemp, type JsonObject, type JsonValue } from '../172/helpers.ts';
import { exportPiece, moduleSetOf, recordOf, setFailures, sliderDoc, type SizeRecord } from '../1490/helpers.ts';
import { logicBin, prebuild } from '../923/helpers.ts';
import { AC, FIGURE, FULL_SET, GAME3D, PLANTED_PICKER, RECORD, ovalDoc, ovalTrack, walker } from './helpers.ts';

prebuild(() => { logicBin(); });
const shows = useShow([FULL]);
const temp = useTemp();
const sizeRecord = (): SizeRecord => recordOf(JSON.parse(readFileSync(join(REPO, RECORD), 'utf8')) as JsonValue);

function exported(name: string, doc: (evidence: string) => JsonObject, track: (() => JsonObject[]) | undefined, planted?: string) {
  const evidence = temp();
  const document = doc(evidence);
  return exportPiece(shows(FULL), evidence, document, join(temp(), 'bundle'), `${name}${planted ? ` (planted ${planted})` : ''}`, { ...(track ? { track: track() } : {}), ...(planted ? { planted } : {}) });
}

describe(`${AC[3]} the picker takes game3d for a 3D piece with no net`, () => {
  it(`${AC[3]} the oval and the walker export with ${GAME3D} and their receipts name it; the oval with a net@1 item exports with ${FULL_SET}; #1490's 2D slider exports with ${FIGURE}; the planted ${PLANTED_PICKER} fails, naming the fixture`, () => {
    const record = sizeRecord();
    const pieces: [string, (e: string) => JsonObject, () => JsonObject[]][] = [
      ['the oval', (e) => ovalDoc(e), ovalTrack],
      ['the walker', (e) => walker(e).document, () => walker(temp()).track],
    ];
    for (const [name, doc, track] of pieces) {
      const e = exported(name, doc, track);
      expect(moduleSetOf(e.receipt), `${name}'s receipt names ${GAME3D}`).toBe(GAME3D);
      none(setFailures(e, record, GAME3D, name), `${name} bundles ${GAME3D}, as ${RECORD} gives it`);
    }
    const net = exported('the oval with a net@1 item', (e) => ovalDoc(e, { net: true }), ovalTrack);
    none(setFailures(net, record, FULL_SET, 'the oval with a net@1 item'), `the oval with a net@1 item bundles ${FULL_SET}`);
    const slider = exported('#1490\'s 2D slider', () => sliderDoc(), undefined);
    none(setFailures(slider, record, FIGURE, '#1490\'s 2D slider'), `#1490's 2D slider bundles ${FIGURE}`);

    const failures: string[] = [];
    for (const [name, doc, track] of pieces) {
      const e = exported(name, doc, track, PLANTED_PICKER);
      failures.push(...setFailures(e, record, GAME3D, name));
    }
    failsNaming(failures, 'the oval', `the planted picker ${PLANTED_PICKER}`);
    failsNaming(failures, 'the walker', `the planted picker ${PLANTED_PICKER}`);
  }, TIMEOUT);
});
