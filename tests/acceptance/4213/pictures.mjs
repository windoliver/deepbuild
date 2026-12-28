import { putPng } from '../393/helpers.ts';
import { TRANSCRIPTS } from '../3262/scenarios.ts';
import { playScript } from '../3262/script.mjs';
import { openSide, scratch } from '../4215/core.mjs';
import { writerLayer, writerLayers } from './panel.mjs';

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const FROM = /^#(393|384|806)/;
const SESSIONS = 16;

const script = {
  name: `#3222's ${SESSIONS}-session script`,
  assets: [],
  feed: async ({ send }) => {
    const { ended } = await playScript(SESSIONS, send);
    if (ended !== SESSIONS) throw Error(`BLOCKED: #3222's script ended ${ended} of its ${SESSIONS} sessions`);
  },
};

export const SCENARIOS = [...TRANSCRIPTS.filter((t) => FROM.test(t.name)), script];

async function play(t) {
  const space = scratch();
  const side = openSide();
  const presented = [];
  let n = 0;
  try {
    for (const png of t.assets) await putPng(space.evidence, png);
    const send = async (line) => {
      if (isObject(line.world)) {
        const set = await side.send({ world: { ...line.world, evidence: space.evidence } });
        if (set.ok !== true) throw Error(`BLOCKED: ${t.name}: the canvas core refused a world: ${JSON.stringify(set).slice(0, 600)}`);
        return set;
      }
      const answer = await side.send(line);
      n++;
      const p = answer?.presented;
      if (isObject(p)) presented.push({ n, doc: p.doc ?? null, rev: p.rev ?? null, layers: writerLayers(p).map((l) => ({ layer: writerLayer(l), name: l?.name ?? null, picture: l?.picture ?? null })) });
      return answer;
    };
    await t.feed({ evidence: space.evidence, fresh: space.evidence, send });
  } finally {
    await side.close();
    space.remove();
  }
  return { name: t.name, presented };
}

export async function playAll() {
  const all = [];
  for (const t of SCENARIOS) all.push(await play(t));
  return all;
}

export function packed(base, scenarios) {
  const layers = [], shas = [];
  const at = (list, value) => { let i = list.indexOf(value); if (i < 0) i = list.push(value) - 1; return i; };
  return {
    base, layers, shas,
    scenarios: scenarios.map((s) => ({ name: s.name, presented: s.presented.map((p) => ({ n: p.n, doc: p.doc, rev: p.rev, drawn: p.layers.map((l) => [at(layers, l.layer), l.picture === null ? null : at(shas, l.picture)]) })) })),
  };
}

export function unpacked(fixture) {
  return fixture.scenarios.map((s) => ({ name: s.name, presented: s.presented.map((p) => ({ n: p.n, doc: p.doc, rev: p.rev, pictures: new Map(p.drawn.map(([l, s]) => [fixture.layers[l], s === null ? null : fixture.shas[s]])) })) }));
}
