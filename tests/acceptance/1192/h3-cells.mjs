import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { H3_RESOLUTION, h3Rows } from './points.ts';

const folder = resolve(process.argv[2]);
const { name, version } = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
const h3 = createRequire(import.meta.url)(folder);
const rows = h3Rows().map(({ key, lon, lat }) => ({ key, lon, lat, cell: h3.latLngToCell(lat, lon, H3_RESOLUTION) }));
const cells = [...new Set(rows.map((row) => row.cell))].sort();
const boundaries = Object.fromEntries(cells.map((cell) => [cell, h3.cellToBoundary(cell).map(([lat, lon]) => [lon, lat])]));
const out = join(dirname(fileURLToPath(import.meta.url)), 'h3-cells.json');
writeFileSync(out, `${JSON.stringify({ reference: { package: name, version }, resolution: H3_RESOLUTION, rows, boundaries })}\n`);
console.log(`${rows.length} rows in ${cells.length} cells from ${name} ${version}`);
