import { closeSync, openSync, readdirSync, readSync, rmSync } from 'node:fs';
import { loadavg } from 'node:os';
import { join } from 'node:path';
import { docId, figure, show } from '../4215/core.mjs';

export const AC = { 1: 'AC1 #4213.c4b95b56', 2: 'AC2 #4213.9ab319bb', 3: 'AC3 #4213.656806e0', 4: 'AC4 #4213.d0019d8a' };

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function isPng(file) {
  const fd = openSync(file, 'r');
  try {
    const head = Buffer.alloc(PNG.length);
    return readSync(fd, head, 0, PNG.length, 0) === PNG.length && head.equals(PNG);
  } finally {
    closeSync(fd);
  }
}

export function picturesIn(evidence) {
  const shas = [];
  for (const dir of readdirSync(evidence)) {
    if (!/^[0-9a-f]{2}$/.test(dir)) continue;
    for (const rest of readdirSync(join(evidence, dir))) if (/^[0-9a-f]{62}$/.test(rest) && isPng(join(evidence, dir, rest))) shas.push(dir + rest);
  }
  return shas.sort();
}

export function removePicturesIn(evidence) {
  for (const sha of picturesIn(evidence)) rmSync(join(evidence, sha.slice(0, 2), sha.slice(2)));
}

export function revision(n, k) {
  const document = figure(n);
  document.items['bar-tests'].params.box = [16, 90, 100 + k, 16];
  return document;
}

export async function wholeRevision(side, n, k, document = revision(n, k)) {
  const answer = await side.send({ call: show(docId(n), document) });
  if (answer?.reply?.outcome !== 'presented') throw Error(`BLOCKED: the whole revision ${k} of document ${n} wasn't presented: ${JSON.stringify(answer).slice(0, 600)}`);
  return answer;
}

export const writerLayer = (layer) => `${layer?.doc} ${layer?.layer}`;

export const writerLayers = (presented) => (Array.isArray(presented?.layers) ? presented.layers : []);

export const load = () => loadavg().map((l) => Math.round(l * 100) / 100);
