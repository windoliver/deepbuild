import { describe, expect, it } from 'vitest';
import { COLUMNS, ROWS, SENTINEL, VALUE_NAMES, WAY_OUT } from './maze.ts';
import { AC, TIMEOUT, frameBot, macOnly, openHub, playedAgain, playtest, rowsAsked, sha256, told, valuesBot, type Hub, type Row } from './helpers.ts';
import { decoded, said } from './stand-in.ts';

const LONGEST = 512;
let opened: Promise<Hub> | undefined;
const hubOnce = (): Promise<Hub> => (opened ??= openHub());

function namesCarried(words: string): string[] {
  const valued = (name: string): RegExp => new RegExp(`(?<![\\w.])${name}["'\`\\\\]*[ \\t]*[:=]?[ \\t]*[\\[({"'\`]*-?\\d`);
  const found = [...VALUE_NAMES.map((name) => ({ name, at: words.search(valued(name)) })), { name: 'maze_code', at: words.indexOf(SENTINEL) }];
  return [...new Set(found.filter((f) => f.at >= 0).sort((a, b) => a.at - b.at).map((f) => f.name))];
}

function problemsOf(request: unknown, rows: Row[]): string[] {
  const { pictures, words } = said(request);
  const distinct = new Set(pictures.map((p) => sha256(p))).size;
  const { width, height } = pictures[0] ? decoded(pictures[0]) : { width: COLUMNS, height: ROWS };
  const listed = new Set([...words.matchAll(/\[\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*\]/g)].map((m) => m.slice(1).join()));
  const problems = [
    distinct !== 1 && `holds ${distinct} pictures, not one`,
    Math.max(width, height) > LONGEST && `its picture is ${width} × ${height}, over ${LONGEST} on its long side`,
    Math.abs((width * ROWS) / COLUMNS - height) > 1 && `its picture is ${width} × ${height}, not the page's ${COLUMNS} by ${ROWS}`,
    String([...listed].sort()) !== String(rows.map(String).sort()) && `lists the rows ${[...listed].join(' ') || '(none)'}, not ${rows.join(' ')}`,
    ...namesCarried(words).map((name) => `carries the value ${name}`),
  ];
  return problems.filter((p) => p !== false);
}

describe(`${AC[1]} what a frame bot is asked with`, () => {
  it(`${AC[1]} every request holds one picture and the rows listed at its step, and no value of the interface`, async () => {
    macOnly();
    const hub = await hubOnce();
    const input = playtest([frameBot()]);
    const { result, requests } = await hub.check(input);
    expect(result.runs.length, `the run played: ${told(result)}`).toBe(1);
    const asked = rowsAsked((await playedAgain(hub, input, result.runs[0]!)).replay);
    expect(requests.flatMap((request, i) => problemsOf(request, asked[i] ?? []).map((p) => `request ${i} ${p}`)), 'every request').toEqual([]);
    expect(requests.length, 'one request for each step it asks at').toBe(asked.length);
    expect(asked.length, 'it asks until it is out').toBe(WAY_OUT.length);
    expect(hub.refused, 'no other call').toEqual([]);
  }, TIMEOUT);

  it(`${AC[1]} twin: a prompt that carries the values beside the picture fails, naming the first name it carried`, async () => {
    macOnly();
    const hub = await hubOnce();
    const input = playtest([frameBot()]);
    const { result, requests: [framed] } = await hub.check(input);
    const { requests: [valued] } = await hub.check(playtest([valuesBot()]));
    const [rows] = rowsAsked((await playedAgain(hub, input, result.runs[0]!)).replay);
    expect(problemsOf(framed, rows!), 'the request as it was sent').toEqual([]);
    expect(problemsOf([framed, valued!.body], rows!)[0], 'the request with the values beside its picture').toBe('carries the value exit_reached');
  }, TIMEOUT);
});
