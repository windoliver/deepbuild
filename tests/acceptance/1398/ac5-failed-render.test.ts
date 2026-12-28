import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ENCODE_FALLBACK, FAILS_AT, ID, PNG_SEQ, SUITE, TIMEOUT, brief, docId, exportCall, exportedOf, failingTool, filesUnder, filmDoc, isObject, jobTool, none, pinned,
  present, presentedOf, proof, receiptCall, requireGpu, rowText, rowsOf, runShow, scenarioOf, sub, useBins, useFolders, type JsonObject,
} from './helpers.ts';

const bin = useBins(['deep-show']);
const folder = useFolders();
const FILM = docId(1);
const FRAMES = 12;
const RECORD_KEYS = ['receipt', 'degradations', 'pipelines'] as const;

const holdsRecord = (reply: JsonObject): string[] => RECORD_KEYS.filter((k) => reply[k] !== undefined);

describe(`${ID[5]} a render that fails partway leaves no record`, () => {
  it(`${ID[5]} an export whose encode tool fails at frame ${FAILS_AT} leaves no file, no receipt and no list; a request for its record is refused, where the render before it is answered with its own; and the next render carries none of its rows`, () => {
    requireGpu('a 3D export');
    const dir = folder();
    const outs = sub(dir, 'out');
    const [good, failed, after] = [join(outs, 'good'), join(outs, 'failed'), join(outs, 'after')];
    const handed = join(dir, 'handed.log');
    const failing = failingTool(handed);
    const [held, first, second, asked, askedGood, third] = runShow(bin('deep-show'), scenarioOf(join(dir, 'evidence'), [FILM], [
      present(FILM, filmDoc(FRAMES, { shadow: true })),
      exportCall(FILM, good, { ...PNG_SEQ, ...pinned(SUITE.memory.id) }),
      exportCall(FILM, failed, { ...PNG_SEQ, ...pinned(failing.id) }),
      receiptCall(failed),
      receiptCall(good),
      exportCall(FILM, after),
    ], { job_tools: [jobTool(SUITE.memory, dir), jobTool(failing, dir)] }));
    presentedOf(held!, 'the film');

    const before = exportedOf(first!, `the render before it, the export through ${SUITE.memory.id}`);
    none([...before.list.failures, ...before.pipelines.failures], `${ID[5]} the render before the failed one carries its record`);

    const frames = existsSync(handed) ? readFileSync(handed, 'utf8').split('\n').filter((l) => l !== '').map(Number) : [];
    expect(frames, `the failing tool took frames 0 to ${FAILS_AT - 1} and failed at frame ${FAILS_AT}: the render failed partway`).toEqual(Array.from({ length: FAILS_AT + 1 }, (_, k) => k));
    expect(second!['outcome'], `the export whose tool failed at frame ${FAILS_AT} is no delivery: ${brief(second, 800)}`).not.toBe('exported');
    proof('the failed render', { reply: second!, left: readdirSync(outs), asked: asked!, askedGood: { outcome: askedGood!['outcome'] ?? null, keys: Object.keys(askedGood!) } });

    const failures: string[] = [];
    if (holdsRecord(second!).length) failures.push(`the failed render's reply holds ${holdsRecord(second!).join(', ')}: a render that fails partway leaves no record: ${brief(second, 600)}`);
    if (filesUnder(failed).length || existsSync(failed)) failures.push(`the failed render left ${failed.slice(dir.length + 1)} behind`);
    const strays = readdirSync(outs).filter((n) => n !== 'good' && n !== 'after');
    if (strays.length) failures.push(`the failed render left ${strays.join(', ')} beside its destination`);

    if (asked!['outcome'] !== 'refused') failures.push(`the request for the failed render's record isn't refused: ${brief(asked, 600)}`);
    if (holdsRecord(asked!).length) failures.push(`the request for the failed render's record is answered with ${holdsRecord(asked!).join(', ')}, a record of another render: ${brief(asked, 600)}`);

    const kept = isObject(askedGood!['receipt']) ? askedGood!['receipt'] : undefined;
    if (!kept) failures.push(`the request for the record of the render before it isn't answered with its receipt: ${brief(askedGood, 600)}`);
    else {
      for (const k of ['degradations', 'pipelines', 'frames', 'frame_hashes'] as const) {
        if (JSON.stringify(kept[k]) !== JSON.stringify(before.receipt[k])) failures.push(`the record of the render before it holds another ${k} than its own receipt: ${brief(kept[k], 300)} against ${brief(before.receipt[k], 300)}`);
      }
    }

    const next = exportedOf(third!, 'the render after it, the export through the build\'s own PNG sequence writer');
    failures.push(...next.list.failures, ...next.pipelines.failures);
    for (const row of rowsOf(next.list.rows, ENCODE_FALLBACK)) failures.push(`the render after the failed one lists ${rowText(row)}: the failed render's capture wasn't dropped`);
    expect(filesUnder(after).length, `the render after it wrote its ${FRAMES} frames`).toBe(FRAMES);
    none(failures, ID[5]);
  }, TIMEOUT);
});
