import { join } from 'node:path';
import { describe, it } from 'vitest';
import { none, useBuild, useFolders } from '../../1938/helpers.ts';
import { useDir, useGpu } from '../../423/helpers.ts';
import { admittedMesh, probeOne } from '../../435/import/helpers.ts';
import {
  AC, CHIMNEY, TIMEOUT, exportReplies, hashesOverCarriedAttributes, houseDoc, nodesOfItem, probeHolds, readGlb, receiptOf, roundtripRows,
  transformPoint, triangleCount, validate, validatorFailures, worldMatrix, writtenFile, accessorValues,
} from './helpers.ts';

const show = useBuild();
const gpu = useGpu();
const folder = useFolders();
const dir = useDir();

describe(`${AC[1]} an exported house passes the Khronos glTF Validator and re-imports to the same geometry hashes`, () => {
  it(`${AC[1]} the house's .glb has no validator errors, and every primitive's round-trip hash is the re-imported primitive's geometry hash`, async () => {
    const evidence = folder();
    const out = join(evidence, 'house.glb');
    const [reply] = exportReplies(show(), evidence, houseDoc(), [{ out }]);
    const receipt = receiptOf(reply!, 'the house');
    const file = writtenFile(out, receipt, 'house.glb');
    const failures = validatorFailures(receipt, file, evidence, await validate(file, 'house.glb'));
    const g = readGlb(file, 'house.glb');
    const rows = roundtripRows(receipt);
    const drawn = new Set((g.json.nodes ?? []).flatMap((n) => (n.mesh === undefined ? [] : g.json.meshes![n.mesh]!.primitives.map((_, p) => `${n.mesh}/${p}`))));
    for (const key of drawn) if (!rows.some((r) => `${r.mesh}/${r.primitive}` === key)) failures.push(`mesh ${key.replace('/', ', primitive ')} is drawn but has no round-trip row`);
    for (const r of rows) {
      const node = g.json.nodes?.[r.node];
      if (!node || node.mesh !== r.mesh) { failures.push(`round-trip row ${JSON.stringify(r)} names node ${r.node}, which doesn't draw mesh ${r.mesh}`); continue; }
      if (!(node.name === r.item || (node.name ?? '').startsWith(`${r.item}#`))) failures.push(`round-trip row for ${r.item} names node ${r.node}, which is named ${node.name}`);
      if (!g.json.meshes?.[r.mesh]?.primitives[r.primitive]) { failures.push(`round-trip row for ${r.item} names mesh ${r.mesh} primitive ${r.primitive}, which the file lacks`); continue; }
      if (!hashesOverCarriedAttributes(g, r.mesh, r.primitive).has(r.hash)) failures.push(`${r.item}: mesh ${r.mesh} primitive ${r.primitive} re-imported hashes to none of its geometry hashes, where the round trip says ${r.hash}`);
    }
    for (const item of ['wa', 'wb', 'floor', 'roof', 'stair', 'chimney']) if (!rows.some((r) => r.item === item)) failures.push(`${item} has no round-trip row`);
    const corners: number[][] = [];
    for (const n of nodesOfItem(g, 'chimney')) {
      const node = g.json.nodes![n]!;
      if (node.mesh === undefined) continue;
      const m = worldMatrix(g, n);
      for (const p of g.json.meshes![node.mesh]!.primitives) {
        const pos = accessorValues(g, p.attributes['POSITION']!);
        for (let i = 0; i < pos.length; i += 3) corners.push(transformPoint(m, pos.slice(i, i + 3)));
      }
    }
    if (corners.length === 0) failures.push('the file holds no mesh node named chimney');
    else for (let k = 0; k < 3; k++) {
      const lo = Math.min(...corners.map((c) => c[k]!)); const hi = Math.max(...corners.map((c) => c[k]!));
      const want = [CHIMNEY.pos[k]! - CHIMNEY.size[k]! / 2, CHIMNEY.pos[k]! + CHIMNEY.size[k]! / 2];
      if (Math.abs(lo - want[0]!) > 1e-5 || Math.abs(hi - want[1]!) > 1e-5) failures.push(`chimney spans [${lo}, ${hi}] on axis ${k} in the file, not the document's [${want.join(', ')}]`);
    }
    const entry = probeOne(gpu(), dir(), file, 'the exported house');
    const mesh = admittedMesh(entry, 'the exported house');
    if (mesh['triangles'] !== triangleCount(g)) failures.push(`the re-import draws ${String(mesh['triangles'])} triangles, the file's mesh nodes ${triangleCount(g)}`);
    failures.push(...probeHolds(file, entry, {}));
    none(failures, `${AC[1]}: the exported house`);
  }, TIMEOUT);
});
