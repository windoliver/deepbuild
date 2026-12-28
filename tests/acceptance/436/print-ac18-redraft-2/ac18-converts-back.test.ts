import { describe, expect, it } from 'vitest';
import { readGlb } from '../../434/export/helpers.ts';
import { useBuild } from '../../1938/helpers.ts';
import { TIMEOUT } from '../../1985/helpers.ts';
import { AC18, convertedBack, exportHouse, linesNamed } from './house.ts';
import { hashesAgainst, trianglesOf } from './surface.ts';

const show = useBuild();

describe(`${AC18} the house written as OBJ and as PLY converts back in with the source's hashes`, () => {
  it(`${AC18} the house's OBJ, its MTL and its base color map convert back in with the position, normal, uv0 and color hashes of the house's glTF export`, async () => {
    const { source, files } = exportHouse(show(), 'obj');
    const libraries = linesNamed(files['house.obj']!.toString('utf8'), 'mtllib');
    expect(libraries.filter((name) => files[name]), `house.obj, which starts ${JSON.stringify(files['house.obj']!.toString('latin1', 0, 24))}, names a material library written beside it`).toHaveLength(1);
    const maps = [...new Set(linesNamed(files[libraries[0]!]!.toString('utf8'), 'map_Kd'))];
    expect(maps.filter((name) => files[name]), `${libraries[0]} names base color maps written beside it, of ${Object.keys(files).join(', ')}`).not.toEqual([]);
    const converted = readGlb(await convertedBack(files, 'obj', [...libraries, ...maps]), 'the converted OBJ');
    const hashes = hashesAgainst(source);
    expect(hashes(trianglesOf(converted)), 'the converted OBJ\'s hashes are the house\'s').toEqual(hashes(source));
  }, TIMEOUT);

  it(`${AC18} the house's binary little-endian PLY with vertex colors converts back in with the position, normal, uv0 and color hashes of the house's glTF export`, async () => {
    const { source, files } = exportHouse(show(), 'ply');
    const header = files['house.ply']!.toString('latin1').split(/\r?\nend_header\r?\n/)[0]!.split(/\r?\n/);
    expect(header.slice(0, 2), 'house.ply is a binary little-endian PLY').toEqual(['ply', 'format binary_little_endian 1.0']);
    expect(['red', 'green', 'blue'].filter((c) => !header.some((l) => l.startsWith('property ') && l.endsWith(` ${c}`))), 'house.ply\'s vertices have red, green and blue').toEqual([]);
    const converted = readGlb(await convertedBack(files, 'ply', []), 'the converted PLY');
    const hashes = hashesAgainst(source);
    expect(hashes(trianglesOf(converted)), 'the converted PLY\'s hashes are the house\'s').toEqual(hashes(source));
  }, TIMEOUT);
});
