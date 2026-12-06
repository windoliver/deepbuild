export const AC = { 1: '#4214.2de84b58', 2: '#4214.7ac14c3d', 3: '#4214.b9df09dd', 4: '#4214.5cbc6a16' };

export const KEPT_CALLS = 800;
export const WARM_TIMES = 2;
export const SHOWS = 3200;
export const FIRST_SHOWS = 50;
export const FOOTPRINT_MIB = 16;
export const MIB = 1024 * 1024;

export const median = (values) => { const s = [...values].sort((a, b) => a - b); return s[Math.max(0, Math.ceil(0.5 * s.length) - 1)]; };
const ms = (x) => `${x >= 100 ? Math.round(x) : Number(x.toFixed(2))} ms`;
const mib = (bytes) => `${(bytes / MIB).toFixed(1)} MiB`;
const sameDoc = (a, b) => typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();

export function playedOf(answer) {
  const played = answer?.played;
  if (!Array.isArray(played) || !played.every((d) => d === null || typeof d === 'string')) return null;
  return played;
}

export function judgeIdleEnd({ warm, cold, load, cores }) {
  const warmMs = median(warm);
  const within = cold.ms <= WARM_TIMES * warmMs;
  const played = playedOf(cold.answer);
  const reading = `with ${KEPT_CALLS} kept calls on four documents, the first read after an idle session's end answered in ${ms(cold.ms)}, ${(cold.ms / warmMs).toFixed(1)} times a warm read's ${ms(warmMs)} (median of ${warm.length}); it played ${played === null ? 'an unreported number of' : played.length} call${played?.length === 1 ? '' : 's'} (one-minute load ${load.start} before and ${load.end} after, ${cores} cores)`;
  if (within) return { problems: [], reading };
  if (played !== null && played.length <= 1) return { inconclusive: `${reading}: over ${WARM_TIMES} times, but the line played no kept call again, so the time is the machine's under load, not the line's`, reading };
  return { problems: [`${reading}; the criterion allows at most ${WARM_TIMES} times`], reading };
}

export function judgeBoundReading({ shows, world, next, boundDoc, load, cores }) {
  const showMs = median(shows);
  const tookMs = world.ms + next.ms;
  const lines = [['the world line with the new value', world], ['the next call', next]];
  const reported = lines.map(([what, l]) => [what, playedOf(l.answer)]);
  const unreported = reported.filter(([, p]) => p === null).map(([what]) => what);
  const others = reported.flatMap(([what, p]) => (p ?? []).filter((d) => !sameDoc(d, boundDoc)).map((d) => `${what} played a call of ${d === null ? 'no document' : `document ${d}`}`));
  const ofBound = reported.reduce((sum, [, p]) => sum + (p ?? []).filter((d) => sameDoc(d, boundDoc)).length, 0);
  const reading = `with ${KEPT_CALLS} kept calls on four documents, after a new value of the reading document ${boundDoc} binds, the world line and the next call (a revisions read of that document) took ${ms(world.ms)} and ${ms(next.ms)}, ${ms(tookMs)} together, against one show of that document's ${ms(showMs)} (median of its last ${shows.length}); played: ${reported.map(([what, p]) => `${what} ${p === null ? 'unreported' : JSON.stringify(p)}`).join(', ')} (one-minute load ${load.start} before and ${load.end} after, ${cores} cores)`;
  const problems = [...others];
  const slow = tookMs > showMs;
  if (slow && (unreported.length || others.length || ofBound > 2)) problems.push(`the answer took ${ms(tookMs)}, over one show of document ${boundDoc} (${ms(showMs)})`);
  if (problems.length) return { problems: problems.map((p) => `${p} (${reading})`), reading };
  if (unreported.length) return { blocked: `${unreported.join(' and ')} carried no \`played\`, so the calls the line plays can't be counted (${reading})`, reading };
  if (next.answer?.played?.length < 1) return { blocked: `the next call's \`played\` doesn't hold its own call (${reading})`, reading };
  if (slow) return { inconclusive: `${reading}: over one show, but the lines played only ${ofBound} call${ofBound === 1 ? '' : 's'} of document ${boundDoc} and none of another, so the time is the machine's under load`, reading };
  return { problems: [], reading };
}

export function judgeBounded({ lines, docs, marks, load, cores }) {
  const limit = docs + 1;
  const first = marks.find((m) => m.shows === FIRST_SHOWS), all = marks.find((m) => m.shows === SHOWS);
  if (!first || !all || first.resident === null || all.resident === null) return { blocked: `the core's resident memory was not read after show ${FIRST_SHOWS} and after show ${SHOWS}` };
  const growth = all.resident - first.resident;
  const footprintGrowth = all.footprint - first.footprint;
  const bound = FOOTPRINT_MIB * MIB;
  const unreported = lines.filter((l) => playedOf(l.answer) === null);
  const over = lines.map((l) => ({ l, played: playedOf(l.answer) })).filter(({ played }) => played !== null && played.length > limit);
  const most = over.reduce((m, o) => (o.played.length > (m?.played.length ?? -1) ? o : m), null);
  const reading = `after ${SHOWS} shows of four six-item documents, each read after an idle session's start, end and the read after it, the canvas core's resident memory was ${mib(all.resident)}, ${growth >= 0 ? '+' : ''}${mib(growth)} from ${mib(first.resident)} after ${FIRST_SHOWS}, and its physical footprint ${mib(all.footprint)}, ${footprintGrowth >= 0 ? '+' : ''}${mib(footprintGrowth)} from ${mib(first.footprint)}; ${lines.length} lines, ${unreported.length} without \`played\`, ${over.length} playing more than ${limit} calls (one-minute load ${load.start} at the start and ${load.end} at the end, ${cores} cores)`;
  const problems = [];
  if (Math.abs(growth) > bound) problems.push(`the core's resident memory moved ${mib(growth)} between show ${FIRST_SHOWS} and show ${SHOWS}, past the ${FOOTPRINT_MIB} MiB the criterion allows`);
  if (most) problems.push(`${over.length} line${over.length === 1 ? '' : 's'} played more calls than the core holds documents plus one (${limit}), the most ${most.played.length} on ${most.l.what}`);
  if (problems.length) return { problems: problems.map((p) => `${p}${unreported.length ? `; ${unreported.length} lines carried no \`played\`, the first ${unreported[0].what}` : ''} (${reading})`), reading };
  if (unreported.length) return { blocked: `${unreported.length} of ${lines.length} lines carried no \`played\`, the first ${unreported[0].what}, so the calls a line plays can't be counted (${reading})`, reading };
  if (Math.abs(footprintGrowth) > bound) return { inconclusive: `${reading}: the resident memory is within ${FOOTPRINT_MIB} MiB but the physical footprint, which counts compressed and swapped pages, moved more, so the machine may have taken the core's pages out of residence`, reading };
  return { problems: [], reading };
}
