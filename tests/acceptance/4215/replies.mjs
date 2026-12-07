import { putPng } from '../393/helpers.ts';
import { TRANSCRIPTS } from '../3262/scenarios.ts';
import { pageDocument, REFS_TARGET, PAGE_ROWS } from '../2896/helpers.ts';
import { PANELS, SESSION, SESSIONS, openSide, scratch } from './core.mjs';

const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const READS = ['render_back', 'deep_query'];
const FROM = /^#(393|384|806)/;

const PAGE_DOC = '01JB4215Q00000000000000001';
const rows2896 = {
  name: '#2896 deep_query rows and refs_to of a 1,000-row document, page by page, and a render-back of it',
  assets: [],
  feed: async ({ evidence, send }) => {
    await send({ world: { evidence, sessions: SESSIONS, record: {}, panels: PANELS, packs: [], docs: { [PAGE_DOC]: { panel: 'main' } } } });
    const shown = await send({ call: { call: 'deep_show', session: SESSION, doc: PAGE_DOC, include: ['issues'], document: pageDocument() } });
    if (shown?.reply?.outcome !== 'presented') throw Error(`BLOCKED: the 1,000-row document wasn't presented: ${JSON.stringify(shown).slice(0, 600)}`);
    for (const ask of [{ what: 'rows', cap: PAGE_ROWS }, { what: 'rows', cap: 100 }, { what: 'refs_to', target: REFS_TARGET, cap: PAGE_ROWS }]) {
      let cursor;
      for (let page = 0; page < 40; page++) {
        const answer = await send({ call: { call: 'deep_query', session: SESSION, doc: PAGE_DOC, ...ask, ...(cursor ? { cursor } : {}) } });
        cursor = answer?.reply?.next;
        if (typeof cursor !== 'string') break;
      }
    }
    await send({ call: { call: 'render_back', session: SESSION, doc: PAGE_DOC, t: 0, rev: shown.reply.rev, size: [800, 600] } });
  },
};

export const SCENARIOS = [...TRANSCRIPTS.filter((t) => FROM.test(t.name)), rows2896];

export function picked(call, reply) {
  if (!isObject(reply)) return { call, reply };
  const shots = Array.isArray(reply.snapshots) ? reply.snapshots.map((s) => (isObject(s) ? s.sha256 ?? null : null)) : null;
  const out = { call, outcome: reply.outcome ?? null, code: reply.code ?? null, rev: reply.rev ?? null, issues: reply.issues ?? null, snapshots: shots };
  for (const k of ['rows', 'next', 'visible', 'hidden', 'cut']) if (k in reply) out[k] = reply[k];
  return out;
}

async function play(t) {
  const space = scratch();
  const side = openSide();
  const seen = [];
  const latest = new Map();
  let n = 0;
  try {
    for (const png of t.assets) await putPng(space.evidence, png);
    const send = async (line) => {
      if (isObject(line.world)) return side.send({ world: { ...line.world, evidence: space.evidence } });
      const answer = await side.send(line);
      n++;
      const name = String(line.call?.call);
      if (READS.includes(name)) seen.push({ n, ...picked(line.call, answer?.reply) });
      const rev = answer?.reply?.rev;
      if (name === 'deep_show' && typeof line.call.session === 'string' && typeof line.call.doc === 'string' && Number.isInteger(rev) && answer.reply.outcome !== 'refused') latest.set(line.call.doc, { session: line.call.session, rev });
      return answer;
    };
    await t.feed({ evidence: space.evidence, fresh: space.evidence, send });
    for (const [doc, { session, rev }] of [...latest].sort(([a], [b]) => a.localeCompare(b))) {
      await send({ call: { call: 'render_back', session, doc, t: 0, rev, size: [320, 200] } });
      await send({ call: { call: 'deep_query', session, doc, what: 'rows', cap: 200 } });
    }
  } finally {
    await side.close();
    space.remove();
  }
  return { name: t.name, replies: seen };
}

export async function playAll() {
  const all = [];
  for (const t of SCENARIOS) all.push(await play(t));
  return all;
}
