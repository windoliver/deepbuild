import { CAP } from '../63/helpers.ts';
import type { LinkedSlice, Read } from './world.ts';

const LINE = 120;
const LISTED = 20;
const PAGES = 10;

function linkProblems(at: string, slice: LinkedSlice): string[] {
  if (slice.links !== undefined && !Array.isArray(slice.links)) return [`${at}: its slice's links are no list: ${JSON.stringify(slice.links).slice(0, 200)}`];
  const problems: string[] = [];
  for (const link of slice.links ?? []) {
    const to = typeof link?.handle === 'string' && link.handle ? link.handle : undefined;
    if (!to) { problems.push(`${at}: a link of its slice names no handle: ${JSON.stringify(link).slice(0, 200)}`); continue; }
    if (typeof link.kind !== 'string' || !link.kind.trim()) problems.push(`${at}: its link to ${to} names no kind`);
    if (typeof link.line !== 'string' || !link.line.trim()) problems.push(`${at}: its link to ${to} has no line`);
    else if (/[\n\r]/.test(link.line)) problems.push(`${at}: its link to ${to} holds more than one line`);
    else if ([...link.line].length > LINE) problems.push(`${at}: its link to ${to} has a line of ${[...link.line].length} characters, past ${LINE}`);
  }
  return problems;
}

export function sliceOf(read: Read, handle: string, cursor?: string): { slice?: LinkedSlice; reply: string; problems: string[] } {
  const ran = read(handle, cursor);
  const reply = ran.stdout.trimEnd();
  const at = cursor === undefined ? handle : `${handle} at ${cursor}`;
  if (ran.status !== 0) return { reply, problems: [`${at}: the read exited ${ran.status}: ${ran.stderr.trim().slice(0, 400)}`] };
  let slice: LinkedSlice;
  try { slice = JSON.parse(reply) as LinkedSlice; } catch { return { reply, problems: [`${at}: the read printed no slice: ${reply.slice(0, 400)}`] }; }
  if (typeof slice !== 'object' || slice === null) return { reply, problems: [`${at}: the read printed no slice: ${reply.slice(0, 400)}`] };
  const problems = linkProblems(at, slice);
  if (reply.length > CAP) problems.push(`${at}: its slice holds ${reply.length} characters as JSON writes it, past the cap of ${CAP}`);
  return { slice, reply, problems };
}

const linked = (slice: LinkedSlice, scheme = ''): string[] => (Array.isArray(slice.links) ? slice.links : []).map((link) => link?.handle).filter((handle): handle is string => typeof handle === 'string' && handle.startsWith(scheme));
const distinct = (handles: readonly string[]): string[] => [...new Set(handles)];
const cursorOf = (slice: LinkedSlice): string | undefined => (typeof slice.links_next === 'string' && slice.links_next ? slice.links_next : undefined);
const shown = (handles: readonly string[], none: string): string => (handles.length ? handles.join(', ') : none);

export function walkProblems(read: Read, session: string, record: { ask: string; decision: string }): { problems: string[]; replies: string[] } {
  const first = sliceOf(read, session);
  if (!first.slice) return { problems: first.problems, replies: [first.reply] };
  const asks = distinct(linked(first.slice, 'ask:'));
  if (asks.length !== 1 || asks[0] !== record.ask) {
    return { problems: [...first.problems, `${session}: its slice links ${shown(asks, 'no ask')}, where the record holds the one ask it raised, ${record.ask}, so no read leads on from ${session}`], replies: [first.reply] };
  }
  const second = sliceOf(read, record.ask);
  const problems = [...first.problems, ...second.problems.map((problem) => `${session}: the read its link leads to fails: ${problem}`)];
  const decisions = second.slice ? distinct(linked(second.slice, 'decision:')) : [];
  if (second.slice && (decisions.length !== 1 || decisions[0] !== record.decision)) {
    problems.push(`${session}: two reads from it, of itself and of ${record.ask}, reach ${shown(decisions, 'no decision')}, not ${record.decision} alone, which answered its ask`);
  }
  return { problems, replies: [first.reply, second.reply] };
}

export function recordLinkProblems(read: Read, session: string, record: { refers: readonly string[]; written: readonly { message: string; handle: string }[] }): string[] {
  const { slice, problems } = sliceOf(read, session);
  if (!slice) return problems;
  const links = new Set(linked(slice));
  for (const handle of record.refers) if (!links.has(handle)) problems.push(`${session}: its slice links no ${handle}, which the record refers to from it`);
  for (const { message, handle } of record.written) {
    const at = Array.isArray(slice.messages) ? slice.messages.find((entry) => entry.at === message) : undefined;
    if (!at || !String(slice.text).slice(at.start, at.end).includes(handle)) problems.push(`${message}: the slice of ${session} doesn't hold this message with ${handle} in its text`);
    if (links.has(handle)) problems.push(`${message}: its text holds ${handle}, and the slice of ${session} links ${handle}, which nothing in the record refers to from that session`);
  }
  return problems;
}

export function leftOutProblems(read: Read, session: string, asks: readonly string[]): string[] {
  const first = sliceOf(read, session);
  if (!first.slice) return first.problems;
  const problems = [...first.problems];
  const listed = linked(first.slice);
  const left = asks.length - LISTED;
  if (listed.length !== LISTED) problems.push(`${session}: its slice lists ${listed.length} links, not ${LISTED} of its ${asks.length}`);
  if (first.slice.links_left_out !== left) problems.push(`${session}: its slice says ${JSON.stringify(first.slice.links_left_out ?? null)} links were left out, not ${left}`);
  if (cursorOf(first.slice) === undefined) problems.push(`${session}: its slice gives no cursor that lists the links it left out`);
  if (!first.slice.text) problems.push(`${session}: its slice holds none of the transcript beside its links`);
  const rest: string[] = [];
  let cursor = cursorOf(first.slice);
  for (let reads = 0; cursor !== undefined; reads++) {
    if (reads >= PAGES) { problems.push(`${session}: its cursors for the links left out lead on past ${PAGES} reads`); break; }
    const more = sliceOf(read, session, cursor);
    problems.push(...more.problems);
    if (!more.slice) break;
    rest.push(...linked(more.slice));
    cursor = cursorOf(more.slice);
  }
  const all = [...listed, ...rest];
  const strangers = distinct(all.filter((handle) => !asks.includes(handle)));
  const twice = distinct(all.filter((handle, at) => all.indexOf(handle) !== at));
  const never = asks.filter((handle) => !all.includes(handle));
  if (strangers.length) problems.push(`${session}: it links ${strangers.join(', ')}, none of the ${asks.length} asks the session raised`);
  if (twice.length) problems.push(`${session}: its slice and the cursor's list ${twice.join(', ')} more than once`);
  if (rest.length !== left || never.length) problems.push(`${session}: the cursor lists ${rest.length} links, not the ${left} its slice left out${never.length ? `; nothing lists ${never.join(', ')}` : ''}`);
  return problems;
}
