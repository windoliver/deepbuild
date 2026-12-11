import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_STAGES, PLUGIN, RIDGES, erodeTool, json, plateItem, runTool } from '../969/helpers.ts';
import { C2, ERODE_OUTPUTS, TIMEOUT, runErodeWithFolder, sha256 } from './helpers.ts';

const FROM = json(plateItem(RIDGES, [128, 128], 1));
const PARAMS = ALL_STAGES(2_000, { fluvial: 5, thermal: 5 });
const hashes = (outputs: Record<string, Uint8Array>): Record<string, string> => Object.fromEntries(Object.entries(outputs).sort(([x], [y]) => x.localeCompare(y)).map(([n, b]) => [n, sha256(b)]));

describe(`${C2} the erode tool writes its outputs as files in the folder it is given`, () => {
  it(`${C2} erode of 129 × 129 samples, given a folder, writes its six outputs there as files holding the bytes it answers in base64 without one, names them in one short stdout line, and a planted erode_answers_base64 writes none`, async () => {
    const t = await erodeTool();
    const entry = join(PLUGIN, t.dir, t.entry);
    const bare = await runTool(PARAMS, FROM);
    expect(bare.refused, 'erode without a folder is not refused').toBeNull();
    const ran = runErodeWithFolder(entry, PARAMS, FROM);
    expect(ran.status, `erode given a folder exits 0: ${ran.stderr}`).toBe(0);
    expect(ran.written, 'erode writes one file a output in the folder, named by the output').toEqual(ERODE_OUTPUTS);
    expect([...((ran.answer['files'] as string[] | undefined) ?? [])].sort(), `erode's stdout line names the six files: ${ran.line.slice(0, 300)}`).toEqual(ERODE_OUTPUTS);
    expect(Buffer.byteLength(ran.line), 'erode\'s stdout line holds no output\'s bytes').toBeLessThan(1024);
    expect(hashes(ran.files), 'each file holds the bytes erode answers for that output without a folder').toEqual(hashes(bare.outputs));

    const twin = runErodeWithFolder(entry, PARAMS, FROM, 'erode_answers_base64');
    expect({ written: twin.written, outputs: Object.keys((twin.answer['outputs'] as Record<string, string> | undefined) ?? {}).sort() }, 'a planted erode_answers_base64 writes no file and answers its outputs in base64 on stdout').toEqual({ written: [], outputs: ERODE_OUTPUTS });
  }, TIMEOUT);
});
