import { blocked, docId, figure, show, world } from '../4215/core.mjs';

export function layerList() {
  const layers = new Map();
  return {
    hold(answer) {
      const listed = Array.isArray(answer?.presented?.layers) ? answer.presented.layers : [];
      for (const layer of listed) if (layer && typeof layer === 'object') layers.set(`${layer.doc}\u0000${layer.layer}`, layer);
      return answer;
    },
    pictures() {
      return [...new Set([...layers.values()].map((l) => l.picture).filter((p) => typeof p === 'string'))];
    },
    documentsPictured() {
      return [...new Set([...layers.values()].filter((l) => typeof l.picture === 'string').map((l) => l.doc))].sort();
    },
  };
}

export async function panelHeld(side, evidence, count) {
  const held = layerList();
  const set = await side.send({ world: world(evidence, count) });
  if (set.ok !== true) throw blocked(`the canvas core refused the world: ${JSON.stringify(set).slice(0, 600)}`);
  let last;
  for (let i = 1; i <= count; i++) {
    last = held.hold(await side.send({ call: show(docId(i), figure(i)) }));
    if (last?.reply?.outcome !== 'presented') throw blocked(`the show of document ${i} of ${count} wasn't presented: ${JSON.stringify(last).slice(0, 600)}`);
  }
  return { last, held };
}

export const everyDocument = (count) => Array.from({ length: count }, (_, i) => docId(i + 1)).sort();
