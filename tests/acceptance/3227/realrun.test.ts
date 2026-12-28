import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CATEGORIES, DRAFTED, RECORD, REPO, TIMEOUT, brief, isObject, isSha, kitOf, kitRunOf, none, obj, proof, requireMetal, reviewKit, run, same,
  scenarioOf, useFolders, useShow, type JsonValue,
} from './helpers.ts';

const ID = '#3227.17286607';
const show = useShow();
const folder = useFolders();

describe(`${ID} one recorded run of the kit by the model the owner names, its table and replies' hashes committed`, () => {
  it(`AC7 ${ID} the owner's recorded run of the kit commits its table of hit, false and agree per category with the replies' hashes, lists the categories it doesn't read, and the floors set from it`, () => {
    const path = join(REPO, RECORD);
    if (!existsSync(path)) expect.fail(`BLOCKED: criterion 7 waits on the owner's paid run of the review kit by a model the owner names; no recorded run is committed at ${RECORD}, so its table, its replies' hashes, the categories it doesn't read and the floors set from it are unproven. This is not a pass`);
    const record = obj(JSON.parse(readFileSync(path, 'utf8')) as JsonValue, RECORD);
    const r = kitRunOf({ run: record }, RECORD);
    const failures: string[] = [];
    const model = r.key['model'];
    if (typeof model !== 'string' || model === '' || model.startsWith('stub:')) failures.push(`the record's model is ${brief(model)}, not a model the owner named`);
    if (typeof r.key['version'] !== 'string' || r.key['version'] === '') failures.push(`the record's key names no version: ${brief(r.key)}`);
    if (!isSha(r.key['prompt'])) failures.push(`the record's key names no prompt by SHA-256: ${brief(r.key)}`);
    for (const c of CATEGORIES) {
      const t = r.table[c];
      if (!t || ![t.hit, t.false, t.agree].every((x) => x >= 0 && x <= 1)) { failures.push(`the record's table has no hit, false and agree for ${c}: ${brief(t as unknown as JsonValue)}`); continue; }
      const failed = [...(t.hit < DRAFTED.hit ? ['hit'] : []), ...(t.false > DRAFTED.false ? ['false'] : []), ...(t.agree < DRAFTED.agree ? ['agree'] : [])];
      if (t.status !== (failed.length ? 'not_read' : 'read') || !same(t.failed, failed)) failures.push(`${c} reads ${brief(t as unknown as JsonValue)}, so it is ${failed.length ? `not_read for ${failed.join(', ')}` : 'read'} at the drafted floors`);
    }
    const notRead = CATEGORIES.filter((c) => r.table[c]?.status === 'not_read');
    if (!same(r.notRead, notRead)) failures.push(`the record lists ${brief(r.notRead)} as not read, not ${brief(notRead)}`);
    if (!r.replies.every((x) => isSha(x.sha256) && (x.order === 1 || x.order === 2))) failures.push('a recorded reply has no SHA-256 or no order');
    const floors = record['floors'];
    if (!isObject(floors) || !['hit', 'false', 'agree'].every((k) => typeof floors[k] === 'number') || !isObject(floors['decided']) || typeof floors['decided']['by'] !== 'string') failures.push(`the record holds no floors {hit, false, agree} with who decided them: ${brief(floors)}`);
    requireMetal('the review kit');
    const kit = kitOf(run(show(), scenarioOf(folder(), { calls: [reviewKit()] }))[0]!, 'review_kit');
    if (r.key['kit'] !== kit.sha256) failures.push(`the record ran kit ${brief(r.key['kit'])}, not the kit ${kit.sha256}`);
    if (r.replies.length !== 2 * kit.frames.length || !kit.frames.every((f) => [1, 2].every((o) => r.replies.filter((x) => x.frame === f.id && x.order === o).length === 1))) failures.push(`the record holds ${r.replies.length} replies, not one for each of the kit's ${kit.frames.length} frames in each order`);
    none(failures, `the recorded real run at ${RECORD}`);
    proof('the recorded real run', { key: r.key, table: r.table as unknown as JsonValue, not_read: r.notRead, floors: floors ?? null });
  }, TIMEOUT);
});
