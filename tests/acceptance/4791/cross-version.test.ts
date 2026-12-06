import { beforeAll, describe, expect, it } from 'vitest';
import { at, BLUE_PNG, exportNaming, isRed, mean, PATH, RED_PNG, said, sha, tilesWorld, V1, V2, type Scoped } from './world.ts';

let w: Scoped;
beforeAll(async () => { w = await tilesWorld(); }, 600_000);

describe("#4791 an export draws only assets the document's named pack version lists", () => {
  it('#4791.9507eae5 a document naming v1 whose image names an asset only v2 lists exits nonzero with no PNG, naming the asset and v2', async () => {
    const r = await exportNaming(w, V1, sha(BLUE_PNG));
    expect(r.code, said(r)).not.toBe(0);
    expect(r.png, `a PNG was written from ${at(V2)}'s bytes for a document naming ${at(V1)}: ${said(r)}`).toBeUndefined();
    const out = `${r.stdout}${r.stderr}`;
    expect(out, `the refusal does not name the asset: ${said(r)}`).toMatch(new RegExp(`${sha(BLUE_PNG)}|${PATH}`));
    expect(out, `the refusal does not name ${at(V2)}: ${said(r)}`).toContain(V2);
  }, 600_000);

  it("#4791.5ac57135 the same document naming v1's own asset still exports v1's bytes", async () => {
    const r = await exportNaming(w, V1, sha(RED_PNG));
    expect(r.code, said(r)).toBe(0);
    expect(r.png, said(r)).toBeDefined();
    expect(isRed(mean(r.png!)), `the still is not ${at(V1)}'s red: ${JSON.stringify(mean(r.png!))}`).toBe(true);
  }, 600_000);
});
