import { beforeAll, describe, expect, it } from 'vitest';
import { at, BLUE_TILE, drawn, exportStill, paintsWorld, picture, RED_TILE, sha, V1, V2, type Scoped } from '../1820-export-redraft-5765/world.ts';

let w: Scoped;
beforeAll(async () => { w = await paintsWorld(); }, 600_000);

const red = sha(RED_TILE.body);
const blue = sha(BLUE_TILE.body);

describe('#4791 an export draws only assets the document\'s named pack version lists', () => {
  it('#4791.9507eae5 a document naming v1 whose image names an asset only v2 lists exits nonzero with no PNG, naming the asset and v2', async () => {
    const r = await exportStill(w, picture(at(V1), blue));
    expect(r.code, `the document naming ${at(V1)} with ${at(V2)}'s asset drew ${drawn(r)}: ${r.said}`).not.toBe(0);
    expect(r.png, `the document naming ${at(V1)} with ${at(V2)}'s asset wrote a PNG that drew ${drawn(r)}`).toBeUndefined();
    expect(r.said, `the refusal does not name the asset ${blue}`).toContain(blue);
    expect(r.said, `the refusal does not name ${at(V2)}, the version the asset belongs to`).toContain(at(V2));
  }, 600_000);

  it('#4791.5ac57135 the same document naming v1\'s own asset still exports v1\'s bytes', async () => {
    const r = await exportStill(w, picture(at(V1), red));
    expect(r.code, `the document naming ${at(V1)} with its own asset: ${r.said}`).toBe(0);
    expect(drawn(r), `the document naming ${at(V1)} with its own asset: ${r.said}`).toBe('red');
  }, 600_000);
});
