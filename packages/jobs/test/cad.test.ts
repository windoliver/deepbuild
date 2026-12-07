import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readOcc, readStep } from '../asset-tools/check/brep.mjs';

const cube = readFileSync(join(import.meta.dirname, '..', 'asset-tools', 'fixtures', 'cube-1in.step'), 'utf8');
const rounded = (points: number[][]) => points.map((p) => p.map((c) => Math.round(c * 1e6) / 1e6)).sort((a, b) => a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!);

describe('the tessellate checks read a CAD file themselves', () => {
  it('reads the inch cube as 0.0254 m a unit, Z up, one solid of its eight corners', () => {
    const read = readStep(cube);
    expect([read.metres, read.up, read.bodies.length, read.bodies[0]!.solid, read.bodies[0]!.name]).toEqual([0.0254, 'z', 1, true, 'cube']);
    expect(rounded([...new Map(read.bodies[0]!.vertices.map((v) => [v.join(), v])).values()])).toEqual(rounded([0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => [x, y, z])))));
  });

  it('places a STEP part by its assembly transform: turned a quarter about Z and moved 10 along X', () => {
    const shape = /#(\d+)=SHAPE_REPRESENTATION\('',\(#(\d+)\),#(\d+)\)/.exec(cube)!;
    const assembly = [
      "#900=CARTESIAN_POINT('',(10.,0.,0.));", "#901=DIRECTION('',(0.,0.,1.));", "#902=DIRECTION('',(0.,1.,0.));", "#903=AXIS2_PLACEMENT_3D('',#900,#901,#902);",
      `#904=SHAPE_REPRESENTATION('assembly',(#903),#${shape[3]});`, `#905=ITEM_DEFINED_TRANSFORMATION('','',#${shape[2]},#903);`,
      `#906=( REPRESENTATION_RELATIONSHIP('','',#${shape[1]},#904) REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#905) SHAPE_REPRESENTATION_RELATIONSHIP() );`,
    ].join('\n');
    const read = readStep(cube.replace('ENDSEC;\nEND-ISO', `${assembly}\nENDSEC;\nEND-ISO`));
    const corners = rounded([...new Map(read.bodies[0]!.vertices.map((v) => [v.join(), v])).values()]);
    expect(corners).toEqual(rounded([0, 1].flatMap((x) => [0, 1].flatMap((y) => [0, 1].map((z) => [10 - y, x, z])))));
  });

  it('places an Open CASCADE vertex by the location its solid names, in millimetres with Z up', () => {
    const text = ['DBRep_DrawableShape', '', 'CASCADE Topology V1, (c) Matra-Datavision', 'Locations 1', '1', '1 0 0 5', '0 1 0 0', '0 0 1 0',
      'TShapes 2', 'Ve', '1e-07', '1 2 3', '0 0', '', '0101101', '*', 'So', '', '1100000', '+2 1 *', '', '+1 0', ''].join('\n');
    expect(readOcc(text)).toEqual({ metres: 0.001, up: 'z', bodies: [{ name: '', solid: true, vertices: [[6, 2, 3]] }] });
  });
});
