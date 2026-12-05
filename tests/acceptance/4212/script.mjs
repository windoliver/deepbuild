import { Hub, board, docId } from './hub.mjs';

export const SEED = 4212;
const STEPS = 48;
const DOCS = [1, 2, 3, 4].map((n) => docId(100 + n));

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function itemsOf(label, random) {
  const at = (k) => [10 + Math.floor(random() * 200), 10 + 40 * k + Math.floor(random() * 10), 20 + Math.floor(random() * 80), 16];
  return [[`${label}-a`, at(0)], [`${label}-b`, at(1)]];
}

export async function playScript(seed = SEED) {
  const random = seeded(seed);
  const pick = (list) => list[Math.floor(random() * list.length)];
  const hub = new Hub();
  const steps = [];
  let started = 0;
  const labels = new Map();
  const startOne = () => {
    const label = `s${started++}`;
    labels.set(hub.start(label), label);
    steps.push(`start ${label}`);
  };
  startOne();
  for (let i = 0; i < STEPS; i++) {
    const live = [...hub.live.keys()];
    const r = random();
    if (!live.length || (r < 0.15 && started < 8)) startOne();
    else if (r < 0.27 && live.length) {
      const id = pick(live);
      hub.end(id);
      steps.push(`end ${labels.get(id)}`);
    } else if (r < 0.37) {
      hub.restart();
      steps.push('restart');
    } else {
      const id = pick(live);
      const doc = pick(DOCS);
      const { reply } = await hub.show(id, doc, board(itemsOf(labels.get(id), random)));
      steps.push(`show ${labels.get(id)} ${doc} ${reply.outcome} ${reply.rev ?? ''}`);
    }
  }
  startOne();
  const closer = [...hub.live.keys()].at(-1);
  for (const doc of DOCS) {
    const { reply } = await hub.show(closer, doc, board(itemsOf(labels.get(closer), random)));
    steps.push(`show ${labels.get(closer)} ${doc} ${reply.outcome} ${reply.rev ?? ''}`);
  }
  hub.end(closer);
  steps.push(`end ${labels.get(closer)}`);
  const reader = hub.start('reader');
  steps.push('start reader');
  return { hub, reader, steps, docs: DOCS.filter((d) => hub.docs.includes(d)) };
}

async function readOf(hub, reader, doc) {
  const revisions = (await hub.revisions(doc)).revisions ?? [];
  const rows = (await hub.query(reader, doc)).rows ?? null;
  const rev = revisions.find((r) => r.state === 'current')?.rev ?? 0;
  const back = await hub.renderBack(reader, doc, rev);
  return {
    revisions: revisions.map((r) => ({ rev: r.rev, writer: r.writer, hash: r.hash, state: r.state })),
    rows,
    snapshots: (back.snapshots ?? []).map((s) => s.sha256),
  };
}

export async function firstDifferingDocument(hub, reader, docs) {
  const fresh = hub.startedAtEnd();
  try {
    for (const doc of docs) {
      const lived = await readOf(hub, reader, doc);
      const started = await readOf(fresh, reader, doc);
      for (const what of ['revisions', 'rows', 'snapshots']) {
        if (JSON.stringify(lived[what]) === JSON.stringify(started[what])) continue;
        const [a, b] = [lived[what] ?? [], started[what] ?? []];
        const i = Array.from({ length: Math.max(a.length, b.length) }, (_, k) => k).find((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
        return `document ${doc}: its ${what} differ first at entry ${i} of ${a.length} and ${b.length}: ${JSON.stringify(a[i] ?? null).slice(0, 500)} on the core that lived through the script, ${JSON.stringify(b[i] ?? null).slice(0, 500)} on a core started at its end`;
      }
    }
    return null;
  } finally {
    await fresh.close();
  }
}
