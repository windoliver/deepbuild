// The import job (#162; canvas primitives: Asset job: Lottie import, Asset job: imports): the job kind `import`, a file
// people already have in and a checked document out, with a tool a format, each run here on this machine:
// lottie-import (./tool: deep-lottie built to WebAssembly), urdf-import (./urdf: deep-urdf built to WebAssembly, #3035),
// a robot description's links as items and bodies, its joints as joints, and a report of the rotation it applied and of
// every element that had no place; table-import (./table, #3570) and tilemap-import (./tilemap, #515), each tile map
// layer's table (all of them, or those `layers` names), an atlas, objects, a fragment and a report. A fixture of the kind's qualification runs on the tools whose own
// params take it, so each tool qualifies on its format's fixtures. Lottie's params are {from: lottie, look: generated |
// <look>@<major>}; its inputs the Lottie file and, declared `many` so it may be left out, at most one look@1 file the
// named look is read from. It writes the document (canonical JSON, naming its look by hash), the report (`{issues:
// [{code, layer, …}], colors}`: what the document can't hold, each naming its Lottie layer, and where each literal color
// went) and the look@1 it names. Its output checks run on those bytes before any is kept: import.document (the document
// check a document an agent wrote passes, its look resolved, and the physics module's check on each world it holds),
// import.colors_mapped (no paint holds a literal color) and import.no_expression (no expression's text in the document).
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { check } from './tool/lottie.mjs';
import { worlds } from './urdf/urdf.mjs';
import { tableProbe } from './table/probe.mjs';
import { tilemapOutputs } from './tilemap/check.mjs';
import { sceneOutputs } from './scene/check.mjs';
import { moleculeOutputs } from './molecule/check.mjs';
import { paletteProbe } from './palette/palette.mjs';
import { PIXEL, spritesHold } from './sprites/check.mjs';
import { onsetsHold } from './midi/check.mjs';
import { toolpathOutputs } from './gcode/check.mjs';
import { GEO_CHECKS, geoCheck } from './geo/checks.mjs';
import { LAYOUT, readSparse } from './vdb/sparse.mjs';

const TOOL = 'lottie-import@1.0.0';
const URDF_TOOL = 'urdf-import@1.3.0';
const TABLE_TOOL = 'table-import@1.0.0';
const TILEMAP_TOOL = 'tilemap-import@1.2.0';
const NRRD_TOOL = 'nrrd-import@1.0.0';
const VDB_TOOL = 'vdb-convert@1.1.0';
const SCENE_TOOL = 'scene-import@1.0.0';
const MOLECULE_TOOL = 'molecule-import@1.0.0';
const PALETTE_TOOL = 'palette-import@1.0.0';
const SPRITES_TOOL = 'sprites-import@1.2.0';
const MIDI_TOOL = 'midi-import@1.0.0';
const GCODE_TOOL = 'gcode-import@1.0.0';
const GEO_TOOL = 'geo-import@1.3.0';
const GEOTIFF_TOOL = 'geotiff-import@1.2.0';
const GEOGRID_TOOL = 'geogrid-import@1.0.0';
const CONTOUR_TOOL = 'contour-build@1.0.0';

const TABLE_FIELDS = {
  member: { type: 'string', minLength: 1 },
  format: { enum: ['csv', 'jsonl', 'xlsx'] },
  delimiter: { enum: ['comma', 'tab', 'pipe'] },
  sheet: { type: 'string', minLength: 1 },
  header: { type: 'integer', minimum: 1 },
  encoding: { enum: ['utf-8', 'latin-1', 'windows-1252'] },
  columns: {
    type: 'object', propertyNames: { pattern: '^.+$' },
    additionalProperties: {
      type: 'object',
      properties: {
        from: { type: 'string' }, index: { type: 'integer', minimum: 0 }, dtype: { enum: ['i64', 'f64', 'str'] }, unit: { type: 'string' },
        missing: { type: 'array', items: { type: 'string' } }, group: { type: 'string', minLength: 1 },
      },
      required: ['dtype'], additionalProperties: false,
    },
  },
  key: { type: 'string' },
  where: { type: 'array', items: { type: 'object', properties: { column: { type: 'string' }, in: { type: 'array', items: { type: 'string' } }, prefix: { type: 'string' } }, required: ['column'], additionalProperties: false } },
  max_bytes: { type: 'integer', minimum: 1 },
};
const LAYER_NAMES = { type: 'array', items: { type: 'string', minLength: 1 }, minItems: 1 };
const LAYERS_MERGED = { enum: ['merge', 'each'] };
const TILEMAP_FIELDS = {
  layers: LAYER_NAMES,
  images: { 'x-opaque': 'each image source the map names: a list in input order, or an object of each source to its SHA-256' },
};
const LOOK = { type: 'string', pattern: '^(generated|[a-z0-9][a-z0-9_-]*@[0-9]+)$', default: 'generated' };
const VDB_FIELDS = { grid: { type: 'string', minLength: 1 }, layout: { enum: [LAYOUT] }, max_bytes: TABLE_FIELDS.max_bytes };
const SHA = { type: 'string', pattern: '^[0-9a-f]{64}$' };
const PALETTE_FIELDS = { file: { enum: ['.gpl', '.hex', '.pal', '.act', '.png'] }, sprite: SHA };
const YEAR = { type: 'number' };
const GEO_FIELDS = {
  files: { type: 'array', minItems: 1, items: { type: 'object', properties: { file: SHA, from: YEAR, to: YEAR }, required: ['file', 'from', 'to'], additionalProperties: false } },
  key: { type: 'string', minLength: 1 },
  snap: { type: 'number', exclusiveMinimum: 0 },
  group_by: { type: 'array', items: { type: 'string', minLength: 1 } },
};
const GEOTIFF_FIELDS = {
  file: SHA,
  projection: { type: 'string', minLength: 1 },
  plate: { type: 'object', properties: { size: { oneOf: [{ type: 'number', exclusiveMinimum: 0 }, { type: 'array', items: { type: 'number', exclusiveMinimum: 0 }, minItems: 2, maxItems: 2 }] }, spacing: { type: 'number', exclusiveMinimum: 0 } }, required: ['size', 'spacing'], additionalProperties: false },
  nodata: { enum: ['refuse', 'sea_level'] },
};
const GRID_PLACED = {
  type: 'object',
  properties: { origin: { type: 'array', items: { type: 'number' }, minItems: 2, maxItems: 2 }, cell: { type: 'number', exclusiveMinimum: 0 }, size: { type: 'array', items: { type: 'integer', minimum: 1 }, minItems: 2, maxItems: 2 } },
  required: ['origin', 'cell', 'size'], additionalProperties: false,
};
const GEOGRID_FIELDS = { file: SHA, role: { enum: ['data'] }, unit: { type: 'string', minLength: 1 }, projection: { type: 'string', minLength: 1 }, grid: GRID_PLACED };
const SPRITES_FIELDS = {
  layers: LAYERS_MERGED,
  pixel: { type: 'object', properties: { palette: { type: 'string', pattern: `^(${Object.keys(PIXEL.palettes).join('|')}|[0-9a-f]{64})$` }, cell: { type: 'integer', enum: PIXEL.cells } }, required: ['palette', 'cell'], additionalProperties: false },
};
const MIDI_FIELDS = {
  map: { type: 'object', propertyNames: { pattern: '^(0|[1-9][0-9]?|1[01][0-9]|12[0-7])$' }, additionalProperties: { 'x-opaque': 'the score.music@1 instrument this program plays: {source, stem, bass}' } },
};
const SCENE_FIELDS = { variants: { type: 'object', propertyNames: { pattern: '^.+$' }, additionalProperties: { type: 'string', minLength: 1 } } };
const MOLECULE_FIELDS = { scale: { type: 'number', exclusiveMinimum: 0 } };
const PARAMS = { type: 'object', properties: { from: { enum: ['lottie', 'urdf', 'table', 'tilemap', 'nrrd', 'vdb', 'sprites', 'midi', 'palette', 'gcode', 'scene', 'molecule', 'geojson', 'topojson', 'geotiff', LAYOUT], default: 'lottie' }, look: LOOK, ...GEO_FIELDS, ...GEOTIFF_FIELDS, ...TABLE_FIELDS, ...TILEMAP_FIELDS, ...VDB_FIELDS, ...SPRITES_FIELDS, ...MIDI_FIELDS, ...SCENE_FIELDS, ...MOLECULE_FIELDS, ...PALETTE_FIELDS, file: { type: 'string', pattern: '^(\\.(gpl|hex|pal|act|png)|[0-9a-f]{64})$' }, layers: { oneOf: [LAYER_NAMES, LAYERS_MERGED] }, role: GEOGRID_FIELDS.role, unit: GEOGRID_FIELDS.unit, grid: { 'x-opaque': 'a VDB grid\'s name, or where a data grid lands, {origin: [x, y], cell, size: [columns, rows]}; the tool refuses a wrong one by name' } }, additionalProperties: false };
const LOTTIE_PARAMS = { ...PARAMS, properties: { from: { enum: ['lottie'], default: 'lottie' }, look: LOOK } };
const URDF_PARAMS = { ...PARAMS, properties: { from: { enum: ['urdf'] }, look: { enum: ['generated'], default: 'generated' } }, required: ['from'] };
const TABLE_PARAMS = { ...PARAMS, properties: { from: { enum: ['table'] }, look: { enum: ['generated'], default: 'generated' }, ...TABLE_FIELDS }, required: ['from', 'columns'] };
const TILEMAP_PARAMS = { ...PARAMS, properties: { from: { enum: ['tilemap'] }, look: { enum: ['generated'], default: 'generated' }, ...TILEMAP_FIELDS }, required: ['from'] };
const NRRD_PARAMS = { ...PARAMS, properties: { from: { enum: ['nrrd'] }, look: { enum: ['generated'], default: 'generated' } }, required: ['from'] };
const VDB_PARAMS = { ...PARAMS, properties: { from: { enum: ['vdb', LAYOUT] }, look: { enum: ['generated'], default: 'generated' }, ...VDB_FIELDS }, required: ['from'] };
const SCENE_PARAMS = { ...PARAMS, properties: { from: { enum: ['scene'] }, look: { enum: ['generated'], default: 'generated' }, ...SCENE_FIELDS }, required: ['from'] };
const MOLECULE_PARAMS = { ...PARAMS, properties: { from: { enum: ['molecule'] }, look: { enum: ['generated'], default: 'generated' }, ...MOLECULE_FIELDS }, required: ['from'] };
const PALETTE_PARAMS = { ...PARAMS, properties: { from: { enum: ['palette'] }, look: { enum: ['generated'], default: 'generated' }, ...PALETTE_FIELDS }, required: ['from'] };
const SPRITES_PARAMS = { ...PARAMS, properties: { from: { enum: ['sprites'] }, look: { enum: ['generated'], default: 'generated' }, ...SPRITES_FIELDS }, required: ['from'] };
const MIDI_PARAMS = { ...PARAMS, properties: { from: { enum: ['midi'] }, look: { enum: ['generated'], default: 'generated' }, ...MIDI_FIELDS }, required: ['from', 'map'] };
const GCODE_PARAMS = { ...PARAMS, properties: { from: { enum: ['gcode'] }, look: { enum: ['generated'], default: 'generated' } }, required: ['from'] };
const GEO_PARAMS = { ...PARAMS, properties: { from: { enum: ['geojson', 'topojson'] }, look: { enum: ['generated'], default: 'generated' }, ...GEO_FIELDS }, required: ['from', 'files', 'key'] };
const GEOTIFF_PARAMS = { ...PARAMS, properties: { from: { enum: ['geotiff'] }, look: { enum: ['generated'], default: 'generated' }, ...GEOTIFF_FIELDS }, required: ['from', 'file', 'projection', 'plate'] };
const GEOGRID_PARAMS = { ...PARAMS, properties: { from: { enum: ['geotiff'] }, look: { enum: ['generated'], default: 'generated' }, ...GEOGRID_FIELDS }, required: ['from', 'role', 'file', 'unit'] };
const CONTOUR_PARAMS = {
  type: 'object',
  properties: {
    heights: SHA,
    interval: { oneOf: [{ type: 'number', exclusiveMinimum: 0 }, { enum: ['auto'] }] },
    index: { type: 'integer', minimum: 1, maximum: 255, default: 5 },
    smooth: { 'x-opaque': 'none, or {sigma: m} above 0; the tool refuses any other', default: 'none' },
  },
  required: ['heights', 'interval'],
  additionalProperties: false,
};
const INPUTS = { file: { media: 'application/octet-stream' }, look: { media: 'application/json', many: true }, tileset: { media: 'image/png', many: true }, image: { media: 'image/png', many: true }, palette: { media: 'application/json', many: true }, period: { media: 'application/octet-stream', many: true }, document: { media: 'application/json', many: true } };
const OUTPUTS = ['document', 'report', 'look'];
const TABLE_OUTPUTS = ['table', 'report'];
const TILEMAP_OUTPUTS = ['table', 'tables', 'atlas', 'fragment', 'objects', 'report'];
const GRID_OUTPUTS = ['grid', 'report'];
const SCENE_OUTPUTS = ['mesh', 'report'];
const MOLECULE_OUTPUTS = ['atoms', 'bonds', 'fragment', 'look', 'report'];
const PALETTE_OUTPUTS = ['palette', 'report', 'record'];
const SPRITES_OUTPUTS = ['frame.*', 'clips', 'plays', 'slices', 'anchors', 'ground', 'atlas', 'fragment', 'dropped'];
const MIDI_OUTPUTS = ['fragment', 'report'];
const GCODE_OUTPUTS = ['table', 'fragment', 'report'];
const GEO_OUTPUTS = ['shapes', 'table', 'report'];
const GEOTIFF_OUTPUTS = ['heightmap', 'report'];

/** The qualification: each fixture's file and the bytes its format's tool must write, kept beside this file. */
const read = (file: string): string => readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8');
const fixture = (name: string, file: string, params: Record<string, string>, look = name) => ({
  name,
  params,
  inputs: { file: read(file) },
  expect: Object.fromEntries(OUTPUTS.map((o) => [o, read(`${o === 'look' ? look : name}.${o}.json`)])),
});
/** A robot description's fixture (#3035): its look is the shipped clean look, one file for the three. */
const robot = (name: string) => fixture(name, `${name}.urdf`, { from: 'urdf' }, 'robot');
const table = (name: string, file: string, params: Record<string, unknown>) => ({
  name,
  params: { from: 'table', ...params },
  inputs: { file: { base64: readFileSync(new URL(`./fixtures/${file}`, import.meta.url)).toString('base64') } },
  expect: { table: read(`${name}.table.csv`), report: read(`${name}.report.json`) },
});
const base64 = (file: string) => ({ base64: readFileSync(new URL(`./fixtures/${file}`, import.meta.url)).toString('base64') });
const tilemap = (file: string, layer: string) => {
  const stem = `${file.slice(0, file.indexOf('.'))}-${layer.toLowerCase()}`;
  return {
    name: `${file} ${layer}`,
    params: { from: 'tilemap', layers: [layer], images: ['tiles.png'] },
    inputs: { file: base64(file), tileset: base64('tiles.png') },
    expect: { report: read(`${stem}.report.json`), table: read(`${stem}.table.csv`), objects: read(`${stem}.objects.csv`) },
  };
};
const sha = (file: string): string => createHash('sha256').update(readFileSync(new URL(`./fixtures/${file}`, import.meta.url))).digest('hex');
const tilemapAll = (file: string, images: string[]) => {
  const stem = file.slice(0, file.indexOf('.'));
  return {
    name: file,
    params: { from: 'tilemap', images: Object.fromEntries(images.map((i) => [i, sha(i)])) },
    inputs: { file: base64(file), image: images.map(base64) },
    expect: { report: read(`${stem}.report.json`), tables: read(`${stem}.tables.json`), objects: read(`${stem}.objects.csv`) },
  };
};
const cellsFixture = (file: string, images: string[], expect: string[], layers?: string[]) => {
  const stem = file.slice(0, file.indexOf('.'));
  return {
    name: file,
    params: { from: 'tilemap', images: Object.fromEntries(images.map((i) => [i, sha(`2388/${i}`)])), ...(layers && { layers }) },
    inputs: { file: base64(`2388/${file}`), image: images.map((i) => base64(`2388/${i}`)) },
    expect: Object.fromEntries(expect.map((o) => [o, read(`2388/${stem}.${o}.${o === 'table' ? 'csv' : 'json'}`)])),
  };
};
const grid = (name: string, file: string, params: Record<string, string>) => ({
  name, params, inputs: { file: base64(file) }, expect: { report: read(`${name}.report.json`) },
});
const sparse = (name: string, file: string, params: Record<string, string>) => ({
  name, params, inputs: { file: base64(file) }, expect: { grid: base64('ball.vol'), report: read(`${name}.report.json`) },
});
const scene = (file: string, params: Record<string, unknown> = {}) => {
  const stem = file.slice(0, file.indexOf('.'));
  return { name: `scene/${file}`, params: { from: 'scene', ...params }, inputs: { file: base64(`scene/${file}`) }, expect: { mesh: base64(`scene/${stem}.glb`), report: read(`scene/${stem}.report.json`) } };
};
const molecule = (file: string) => {
  const stem = file.slice(0, file.indexOf('.'));
  return { name: `molecule/${file}`, params: { from: 'molecule' }, inputs: { file: base64(`molecule/${file}`) }, expect: Object.fromEntries(['atoms', 'bonds', 'report'].map((o) => [o, read(`molecule/${stem}.${o}.${o === 'report' ? 'json' : 'csv'}`)])) };
};
const palette = (form: string, report = 'four') => ({
  name: `four${form}`,
  params: { from: 'palette', file: form },
  inputs: { file: base64(`palette/four${form}`) },
  expect: { palette: read('palette/four.palette.json'), report: read(`palette/${report}.report.json`) },
});
const sprites = (name: string, file: string, params: Record<string, string>, image?: string) => ({
  name, params: { from: 'sprites', ...params }, inputs: { file: base64(file), ...(image && { image: [base64(image)] }) },
  expect: { ...(image && JSON.parse(read(`${name}.frames.json`))), clips: read(`${name}.clips.json`), fragment: read(`${name}.fragment.json`) },
});
const SONG_MAP = {
  0: { source: { synth: { preset: 'triangle' } }, stem: 'keys' },
  33: { source: { synth: { preset: 'saw' } }, stem: 'bass' },
  81: { source: { synth: { preset: 'square' } }, stem: 'lead' },
};
const midi = (stem: string) => ({
  name: `${stem}.mid`, params: { from: 'midi', map: SONG_MAP }, inputs: { file: base64(`${stem}.mid`) },
  expect: { fragment: read(`${stem}.fragment.json`), report: read(`${stem}.report.json`) },
  rows: { report: { note_on: JSON.parse(read(`${stem}.report.json`)).note_on } },
});
const toolpath = (name: string) => ({
  name, params: { from: 'gcode' }, inputs: { file: read(`${name}.gcode`) },
  expect: { table: read(`${name}.table.csv`), fragment: read(`${name}.fragment.json`), report: read(`${name}.report.json`) },
});
const regions = (file: string, from: string) => {
  const stem = file.replace(/\.\w+$/, '');
  return {
    name: `geo/${file}`, params: { from, files: [{ file: sha(`geo/${file}`), from: 2000, to: 2010 }], key: 'code' }, inputs: { file: base64(`geo/${file}`) },
    expect: { shapes: base64(`geo/${stem}.shapes`), table: read(`geo/${stem}.table.csv`), report: read(`geo/${stem}.report.json`) },
  };
};
const COUNTY = {
  columns: { GEO_ID: { from: 'GEO_ID', dtype: 'str', unit: 'text' }, NAME: { from: 'NAME', dtype: 'str', unit: 'text' }, POP: { from: 'POP', dtype: 'i64', unit: 'people', missing: ['(D)'] } },
  key: 'GEO_ID', where: [{ column: 'GEO_ID', prefix: '0500000US' }],
};
const contour = (name: string, params: Record<string, unknown>) => ({
  name: `geo/${name}`, params: { heights: sha('geo/cone.tif'), index: 5, ...params }, inputs: { heights: [base64('geo/cone.tif')] },
  expect: { shapes: base64(`geo/${name}.shapes`), report: read(`geo/${name}.report.json`) },
});
const FIXTURES = [
  fixture('loader', 'loader.json', { from: 'lottie', look: 'generated' }), fixture('loader-clean', 'loader.json', { from: 'lottie', look: 'clean@1' }),
  robot('arm'), robot('axes'), robot('gripper'),
  table('counties-pipe', 'counties.psv', { delimiter: 'pipe', ...COUNTY }),
  table('counties-zip', 'counties.zip', { member: 'data/counties.tsv', delimiter: 'tab', ...COUNTY }),
  table('sum-xlsx', 'sum.xlsx', { format: 'xlsx', sheet: 'Counties', columns: { name: { from: 'name', dtype: 'str', unit: 'text' }, pop: { from: 'pop', dtype: 'i64', unit: 'people' } }, key: 'name' }),
  tilemap('map.tmx', 'Ground'), tilemap('turns.tmj', 'Floor'), tilemap('rooms.ldtk', 'Floor'),
  tilemapAll('flips.tmx', ['ground.png', 'props.png']), tilemapAll('script.tmx', ['ground.png']),
  cellsFixture('forms.tmx', ['tiles.png'], ['table', 'report'], ['base64']), tilemap('map.tmx', 'Top'),
  cellsFixture('order-stone-first.tmx', ['grass.png', 'stone.png'], ['table', 'report']),
  cellsFixture('chunks.tmx', ['tiles.png'], ['report', 'table']), cellsFixture('stagger-odd.tmx', ['iso.png'], ['report', 'table', 'fragment']),
  cellsFixture('hex-pointy.tmx', ['hex60.png'], ['report', 'table']), cellsFixture('tall-iso.tmx', ['wall.png'], ['fragment', 'report']),
  cellsFixture('flame.tmx', ['tiles.png'], ['report', 'fragment']),
  grid('scan-u16', 'scan-u16.nrrd', { from: 'nrrd' }), grid('ball', 'ball.vdb', { from: 'vdb', grid: 'density' }),
  sparse('ball-sparse', 'ball.vdb', { from: 'vdb', layout: LAYOUT }), sparse('ball-vol', 'ball.vol', { from: LAYOUT }),
  scene('chairs.usda'), scene('clip.usdc'), scene('room.usdz', { variants: { color: 'blue' } }), scene('arm.usda'),
  molecule('water.xyz'), molecule('benzene.sdf'), molecule('alanine.pdb'),
  palette('.gpl', 'four-gpl'), palette('.hex'), palette('.pal'), palette('.act'), palette('.png'),
  { name: 'four sprite', params: { from: 'palette', sprite: sha('palette/four.png') }, inputs: { file: base64('palette/four.png') }, expect: { palette: read('palette/four.palette.json'), report: read('palette/four.report.json') } },
  sprites('sheet', 'sheet.json', {}, 'sheet.png'), sprites('walker', 'walker.aseprite', {}), sprites('walker-each', 'walker.aseprite', { layers: 'each' }),
  { name: 'walk tags and slices', params: { from: 'sprites' }, inputs: { file: base64('2377/walk.aseprite') }, expect: Object.fromEntries([['clips', 'json'], ['plays', 'json'], ['slices', 'csv'], ['anchors', 'json']].map(([o, ext]) => [o, read(`2377/walk.${o}.${ext}`)])) }, midi('song'), midi('midbar'),
  toolpath('squares'), toolpath('arc'), regions('three.geojson', 'geojson'), regions('three.topojson', 'topojson'), regions('roads.geojson', 'geojson'), regions('roads.topojson', 'topojson'),
  { name: 'geo/cover.tif', params: { from: 'geotiff', role: 'data', file: sha('geo/cover.tif'), unit: 'class' }, inputs: { file: base64('geo/cover.tif') }, expect: { grid: base64('geo/cover.grid'), report: read('geo/cover.report.json') } },
  { name: 'geo/cone.tif', params: { from: 'geotiff', file: sha('geo/cone.tif'), projection: 'map', plate: { size: [200, 200], spacing: 10 } }, inputs: { file: base64('geo/cone.tif'), document: [base64('geo/cone.document.json')] }, expect: { heightmap: base64('geo/cone.heightmap.png'), report: read('geo/cone.report.json') } },
  table('places-latin1', 'places.csv', { encoding: 'latin-1', columns: { id: { from: 'id', dtype: 'i64', unit: 'id' }, name: { from: 'name', dtype: 'str', unit: 'text' }, people: { from: 'people', dtype: 'i64', unit: 'people', group: ',' } }, key: 'id' }),
];

interface Spec { outputs?: Record<string, string>; job?: { params?: Record<string, unknown>; inputs?: Record<string, string | string[]> } }

const jobFile = (spec: Spec): Buffer => Buffer.from(String(spec?.job?.inputs?.file ?? ''), 'base64');

const text = (spec: Spec, name: string): string => Buffer.from(String(spec?.outputs?.[name] ?? ''), 'base64').toString('utf8');

function held(found: () => string | undefined): string | undefined {
  try { return found(); } catch (e) { return `its outputs don't read: ${e instanceof Error ? e.message : String(e)}`; }
}

function result(name: string, why?: string) {
  return {
    outcome: why ? 'failed' : 'passed', testsRun: 1, evidence: [], read: [], mask: null,
    failures: why ? [{ test: name, file: 'index.ts', line: 1, stack: null, assertion: true, message: `${name} ${why}` }] : [],
  };
}

/** The module's checks on one job's outputs, run once for the three checks that read them in turn. */
let last: { document: string; look: string; found: ReturnType<typeof check> } | undefined;
function checked(document: string, look: string): ReturnType<typeof check> {
  if (last?.document !== document || last.look !== look) last = { document, look, found: check({ document, look }) };
  return last.found;
}

function outputCheck(name: string, finding: (found: ReturnType<typeof check>) => unknown, more?: (document: string) => unknown) {
  return async (spec: Spec) => {
    if (spec?.outputs?.document === undefined && (spec?.outputs?.table !== undefined || spec?.outputs?.fragment !== undefined || spec?.outputs?.grid !== undefined || spec?.outputs?.mesh !== undefined || spec?.outputs?.palette !== undefined || spec?.outputs?.heightmap !== undefined)) return result(name);
    const found = checked(text(spec, 'document'), text(spec, 'look'));
    if (found.failed) return result(name, JSON.stringify({ why: found.failed }));
    const f = finding(found) ?? more?.(text(spec, 'document'));
    return result(name, f === null || f === undefined ? undefined : JSON.stringify({ at: f }));
  };
}

export default async function (deep: any): Promise<void> {
  // A document's worlds are held to the physics module's check too, which the document check leaves to it.
  await deep.registerCheck('import.document', outputCheck('import.document', (f) => f.document, (document) => { const w = worlds(document); return w.length ? w : null; }));
  await deep.registerCheck('import.colors_mapped', outputCheck('import.colors_mapped', (f) => f.colors_mapped));
  await deep.registerCheck('import.no_expression', outputCheck('import.no_expression', (f) => f.no_expression));
  await deep.registerCheck('import.table', async (spec: Spec) => (spec?.outputs?.table === undefined ? result('import.table') : result('import.table', tableProbe(Buffer.from(spec.outputs.table, 'base64')))));
  await deep.registerCheck('import.tilemap', async (spec: Spec) => (spec?.outputs?.tables === undefined ? result('import.tilemap') : result('import.tilemap', tilemapOutputs(spec.outputs))));
  await deep.registerCheck('import.palette', async (spec: Spec) => (spec?.outputs?.palette === undefined ? result('import.palette') : result('import.palette', paletteProbe(Buffer.from(spec.outputs.palette, 'base64')))));
  await deep.registerCheck('import.sprites', async (spec: Spec) => (spec?.job?.params?.from !== 'sprites' ? result('import.sprites') : result('import.sprites', held(() => spritesHold(spec.outputs, spec.job)))));
  await deep.registerCheck('import.midi', async (spec: Spec) => (spec?.job?.params?.from !== 'midi' ? result('import.midi') : result('import.midi', held(() => onsetsHold(Buffer.from(String(spec.job?.inputs?.file ?? ''), 'base64'), Buffer.from(String(spec.outputs?.fragment ?? ''), 'base64'))))));
  await deep.registerCheck('import.toolpath', async (spec: Spec) => (spec?.job?.params?.from !== 'gcode' ? result('import.toolpath') : result('import.toolpath', toolpathOutputs(spec.outputs))));
  await deep.registerCheck('import.scene', async (spec: Spec) => (spec?.job?.params?.from !== 'scene' ? result('import.scene') : result('import.scene', await sceneOutputs(jobFile(spec), spec.outputs ?? {}, spec.job.params))));
  await deep.registerCheck('import.molecule', async (spec: Spec) => (spec?.job?.params?.from !== 'molecule' ? result('import.molecule') : result('import.molecule', moleculeOutputs(jobFile(spec), spec.outputs ?? {}, spec.job.params))));
  await deep.registerCheck('import.volume', async (spec: Spec) => (![spec?.job?.params?.from, spec?.job?.params?.layout].includes(LAYOUT) ? result('import.volume') : result('import.volume', held(() => { readSparse(Buffer.from(String(spec.outputs?.grid ?? ''), 'base64')); return undefined; }))));
  for (const name of GEO_CHECKS) await deep.registerCheck(name, geoCheck(name));
  await deep.registerJob('import', {
    schema: { params: PARAMS, inputs: INPUTS },
    outputs: { ...Object.fromEntries(OUTPUTS.map((o) => [o, { media: 'application/json' }])), table: { media: 'text/csv' }, tables: { media: 'application/json' }, atlas: { media: 'image/png' }, fragment: { media: 'application/json' }, objects: { media: 'text/csv' }, grid: { media: 'application/octet-stream' }, 'frame.*': { media: 'image/png' }, clips: { media: 'application/json' }, plays: { media: 'application/json' }, slices: { media: 'text/csv' }, anchors: { media: 'application/json' }, ground: { media: 'application/json' }, markers: { media: 'application/json' }, dropped: { media: 'application/json' }, palette: { media: 'application/json' }, record: { media: 'application/json' }, mesh: { media: 'model/gltf-binary' }, atoms: { media: 'text/csv' }, bonds: { media: 'text/csv' }, shapes: { media: 'application/octet-stream' }, heightmap: { media: 'image/png' } },
    key: ['tool', 'params', 'inputs'],
    output_checks: ['import.document', 'import.colors_mapped', 'import.no_expression', 'import.table', 'import.tilemap', 'import.sprites', 'import.midi', 'import.palette', 'import.toolpath', 'import.scene', 'import.molecule', 'import.volume'],
    qualification: { fixtures: FIXTURES },
  });
  await deep.registerJobTool('import', {
    tool: TOOL,
    params: LOTTIE_PARAMS,
    run: { dir: 'tool', entry: 'lottie.mjs' },
    qualification: { same_bytes: true },
    outputs: OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: URDF_TOOL,
    params: URDF_PARAMS,
    run: { dir: 'urdf', entry: 'urdf.mjs' },
    qualification: { same_bytes: true },
    outputs: OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: TABLE_TOOL,
    params: TABLE_PARAMS,
    run: { dir: 'table', entry: 'table.mjs' },
    qualification: { same_bytes: true },
    outputs: TABLE_OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: TILEMAP_TOOL,
    params: TILEMAP_PARAMS,
    run: { dir: 'tilemap', entry: 'tilemap.mjs' },
    qualification: { same_bytes: true },
    outputs: TILEMAP_OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: NRRD_TOOL,
    params: NRRD_PARAMS,
    run: { dir: 'nrrd', entry: 'nrrd.mjs' },
    qualification: { same_bytes: true },
    outputs: GRID_OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: SPRITES_TOOL,
    params: SPRITES_PARAMS,
    run: { dir: 'sprites', entry: 'sprites.mjs' },
    qualification: { same_bytes: true },
    outputs: SPRITES_OUTPUTS,
    may_write: ['markers', 'palette'],
  });
  await deep.registerJobTool('import', {
    tool: MIDI_TOOL,
    params: MIDI_PARAMS,
    run: { dir: 'midi', entry: 'midi.mjs' },
    qualification: { same_bytes: true },
    outputs: MIDI_OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: VDB_TOOL,
    params: VDB_PARAMS,
    run: { dir: 'vdb', entry: 'vdb.mjs' },
    qualification: { same_bytes: true },
    outputs: GRID_OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: SCENE_TOOL,
    params: SCENE_PARAMS,
    run: { dir: 'scene', entry: 'scene.mjs' },
    qualification: { same_bytes: true },
    outputs: SCENE_OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: MOLECULE_TOOL,
    params: MOLECULE_PARAMS,
    run: { dir: 'molecule', entry: 'molecule.mjs' },
    qualification: { same_bytes: true },
    outputs: MOLECULE_OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: PALETTE_TOOL,
    params: PALETTE_PARAMS,
    run: { dir: 'palette', entry: 'palette.mjs' },
    qualification: { same_bytes: true },
    outputs: PALETTE_OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: GCODE_TOOL,
    params: GCODE_PARAMS,
    run: { dir: 'gcode', entry: 'gcode.mjs' },
    qualification: { same_bytes: true },
    outputs: GCODE_OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: GEO_TOOL,
    params: GEO_PARAMS,
    run: { dir: 'geo', entry: 'geo.mjs' },
    qualification: { same_bytes: true },
    outputs: GEO_OUTPUTS,
  });
  await deep.registerJob('contour.build', {
    schema: { params: CONTOUR_PARAMS, inputs: { heights: { media: 'image/tiff', many: true } } },
    outputs: { shapes: { media: 'application/octet-stream' }, report: { media: 'application/json' } },
    key: ['tool', 'params', 'inputs'],
    output_checks: [],
    qualification: { fixtures: [contour('cone-contours', { interval: 'auto', smooth: 'none' }), contour('cone-contours-smooth', { interval: 250, smooth: { sigma: 20_000 } })] },
  });
  await deep.registerJobTool('contour.build', {
    tool: CONTOUR_TOOL,
    params: CONTOUR_PARAMS,
    run: { dir: 'geo', entry: 'contour.mjs' },
    qualification: { same_bytes: true },
  });
  await deep.registerJobTool('import', {
    tool: GEOTIFF_TOOL,
    params: GEOTIFF_PARAMS,
    run: { dir: 'geo', entry: 'geo.mjs' },
    qualification: { same_bytes: true },
    outputs: GEOTIFF_OUTPUTS,
  });
  await deep.registerJobTool('import', {
    tool: GEOGRID_TOOL,
    params: GEOGRID_PARAMS,
    run: { dir: 'geo', entry: 'geo.mjs' },
    qualification: { same_bytes: true },
    outputs: GRID_OUTPUTS,
  });
}
