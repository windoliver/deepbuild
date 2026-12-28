import { blocked, footprintOf, machineAt, openSide, revisionsLine, showLine, sixItemFigure, sixItemFigureBindingTheReading, worldLine } from './side.mjs';

export const AC3 = '#4214.b9df09dd';
export const DOCS = [1, 2, 3, 4];
export const BINDING_DOC = 2;
export const SHOWS = 3200;
export const FIRST_READING_AT = 50;
export const MIB = 1024 * 1024;
export const FOOTPRINT_LINE = 16 * MIB;

export async function playShowsWithWorldChanges() {
  const side = openSide();
  const lines = [];
  const footprints = {};
  const state = { live: [0, 1, 2, 3], docs: DOCS, readingValue: 12, checkKinds: [], evidence: side.evidence };
  const send = async (line, what) => {
    const t0 = performance.now();
    const answer = await side.send(line, what);
    const ms = performance.now() - t0;
    if (answer?.ok !== true) throw blocked(`${what} was answered ${JSON.stringify(answer).slice(0, 600)}`);
    lines.push({ n: lines.length + 1, what, doc: line.call?.doc ?? null, played: answer.played, held: answer.held, ms });
    return answer;
  };
  const changeWorld = async (what, change) => {
    Object.assign(state, change(state));
    await send(worldLine(state), `the world line after ${what}`);
    await send(revisionsLine(1), `the revisions read of document 1 after ${what}`);
  };
  try {
    await send(worldLine(state), 'the first world line');
    let shows = 0, width = 100;
    while (shows < SHOWS) {
      const n = DOCS[shows % DOCS.length];
      width = 100 + ((width - 99) % 140);
      const document = n === BINDING_DOC ? sixItemFigureBindingTheReading(width) : sixItemFigure(width);
      const answer = await send(showLine(n - 1, n, document), `show ${shows + 1}, of document ${n}`);
      if (answer.reply?.outcome !== 'presented') throw blocked(`show ${shows + 1} of document ${n} was not presented: ${JSON.stringify(answer.reply).slice(0, 600)}`);
      shows += 1;
      if (shows !== FIRST_READING_AT && shows !== SHOWS) continue;
      const idle = 900 + shows;
      await changeWorld(`an idle session starts (${shows} shows)`, ({ live }) => ({ live: [...live, idle] }));
      await changeWorld(`that idle session ends (${shows} shows)`, ({ live }) => ({ live: live.filter((s) => s !== idle) }));
      await changeWorld(`a reading document ${BINDING_DOC} binds takes a new value (${shows} shows)`, ({ readingValue }) => ({ readingValue: readingValue + 1 }));
      await changeWorld(`a plug-in registers a check kind (${shows} shows)`, ({ checkKinds }) => ({ checkKinds: [...checkKinds, `x.check.${shows}`] }));
      await send(revisionsLine(1), `a warm revisions read of document 1 (${shows} shows)`);
      footprints[shows] = { ...footprintOf(side.pid), machine: machineAt(side.pid) };
    }
  } finally {
    await side.close();
  }
  return { lines, footprints };
}

const sameDoc = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const isCount = (played) => Array.isArray(played) && played.every((entry) => entry === null || typeof entry === 'string');

export function firstLineOverTheBound(lines, bound) {
  return lines.find(({ played }) => isCount(played) && played.length > bound) ?? null;
}

export function firstLineWithoutAnHonestCount(lines) {
  for (const line of lines) {
    if (!isCount(line.played)) return { line, why: `carries no played array of document IDs and nulls (played: ${JSON.stringify(line.played) ?? 'absent'})` };
    if (line.doc !== null && !line.played.some((entry) => sameDoc(entry, line.doc))) return { line, why: `names no entry for its own call's document ${line.doc} (played: ${JSON.stringify(line.played).slice(0, 300)})` };
  }
  return null;
}

export function mostPlayed(lines) {
  return lines.reduce((most, line) => (isCount(line.played) && (!most || line.played.length > most.played.length) ? line : most), null);
}

export const mib = (bytes) => `${(bytes / MIB).toFixed(1)} MiB`;
export const describeReading = (shows, r) => `after ${shows} shows: footprint ${mib(r.bytes)} (peak ${mib(r.peakBytes)}), resident ${r.machine.rssBytes === null ? '?' : mib(r.machine.rssBytes)}, load ${r.machine.load.join('/')}, memory pressure level ${r.machine.pressureLevel} (1 is normal), ${r.machine.freePercent}% free, swap ${r.machine.swap}`;

export function judgeFootprint(footprints) {
  const first = footprints[FIRST_READING_AT], last = footprints[SHOWS];
  if (!first || !last) return { verdict: 'BLOCKED', text: `the footprint was not read after ${FIRST_READING_AT} and after ${SHOWS} shows` };
  const grew = last.bytes - first.bytes, peakGrew = last.peakBytes - first.peakBytes;
  const text = `the core's footprint grew by ${mib(grew)} from ${FIRST_READING_AT} to ${SHOWS} shows, against a line of ${mib(FOOTPRINT_LINE)} (its peak by ${mib(peakGrew)}); ${describeReading(FIRST_READING_AT, first)}; ${describeReading(SHOWS, last)}`;
  if (grew > FOOTPRINT_LINE) return { verdict: 'FAIL', grew, text };
  const pressed = [first, last].some((r) => r.machine.pressureLevel !== 1);
  if (pressed && peakGrew > FOOTPRINT_LINE) return { verdict: 'INCONCLUSIVE', grew, text: `${text}: the footprint is within the line but its peak is not, and memory pressure above normal can hand back memory the core would otherwise show` };
  return { verdict: 'PASS', grew, text };
}

export const lineName = (line) => `line ${line.n} (${line.what})`;
export const describeLine = (line) => `${lineName(line)} plays ${line.played.length} calls (${line.played.slice(0, 6).map((d) => (d === null ? 'null' : d.slice(-4))).join(', ')}${line.played.length > 6 ? ', ...' : ''}), held ${line.held} after it, answered in ${Math.round(line.ms)} ms`;
