import { afterAll, describe, expect, it } from 'vitest';
import { CROWD, CROWD_COUNT, LOOK, crowdDoc } from './fixtures.ts';
import { AC, TIMEOUT, arr, checked, clusteredOf, errorsOf, none, num, numbers, obj, plantedFails, removeTemps, render, show, str, strings, type JsonObject, type Planted } from './helpers.ts';

afterAll(removeTemps);

const DOC = crowdDoc();
const VIEW: JsonObject = { zoom: 1 };
const digits = (text: string): number => Number(text.replace(/,/g, ''));

interface Counted { label: string; set: string; row: string; count: number; members: string[] }
interface Counts { counts: Counted[]; alone: number }
let known: Counts | undefined;
const countsInView = (): Counts => (known ??= readCounts());
function readCounts(): Counts {
  const [clusterAnswer, binAnswer] = render('geometry', ['clusters', 'bins'].map((item) => ({ doc: DOC, item, t: 0, look: LOOK, view: VIEW })));
  const clustered = clusteredOf(clusterAnswer!, 'the clusters');
  const bins = arr(binAnswer!['bins'], 'the bins').map((v) => obj(v, 'a bin'));
  return {
    alone: clustered.singles.length,
    counts: [
      ...clustered.clusters.map((c) => ({ label: 'cluster_labels', set: 'clusters', row: c.key, count: c.count, members: c.members })),
      ...bins.map((b) => ({ label: 'bin_labels', set: 'bins', row: str(b['cell'], 'a bin\'s cell'), count: num(b['count'], 'a bin\'s count'), members: strings(b['members'], 'a bin\'s members') })),
    ],
  };
}

interface Shown { state: string; text: string; box: number[] | null }
function labelsInView(planted?: Planted): Map<string, Shown> {
  const [answer] = render('labels', [{ doc: DOC, look: LOOK, path: [VIEW] }], planted);
  const labels = obj(obj(arr(answer!['steps'], 'the steps')[0], 'the step')['labels'], 'the step\'s labels');
  return new Map(Object.entries(labels).map(([id, v]) => {
    const l = obj(v, id);
    return [id, { state: str(l['state'], `${id}: state`), text: str(l['text'], `${id}: text`), box: l['box'] === null ? null : numbers(l['box'], `${id}: box`) }];
  }));
}
function textFailures(counts: Counted[], labels: Map<string, Shown>): string[] {
  return counts.flatMap(({ label, row, count }) => {
    const id = `${label}#${row}`;
    const text = labels.get(id)?.text;
    const read = /^([\d,]+) fires$/.exec(text ?? '');
    return read && digits(read[1]!) === count ? [] : [`${id} shows ${show(text)} for ${count} rows, want the count with its unit, fires`];
  });
}
function overlaps(labels: Map<string, Shown>): string[] {
  const placed = [...labels].filter(([, l]) => l.state === 'placed').map(([id, l]) => ({ id, box: l.box! }));
  return placed.flatMap((a, i) => placed.slice(i + 1).filter((b) => {
    const [ax, ay, aw, ah] = a.box as [number, number, number, number];
    const [bx, by, bw, bh] = b.box as [number, number, number, number];
    return Math.min(ax + aw, bx + bw) - Math.max(ax, bx) > 1e-6 && Math.min(ay + ah, by + bh) - Math.max(ay, by) > 1e-6;
  }).map((b) => `${a.id} at ${show(a.box)} overlaps ${b.id} at ${show(b.box)}`));
}

describe(`${AC[7]} a view whose clusters, bins and heat each show 60,000 rows`, () => {
  it(`${AC[7]} every count has its label through labels@1 with its unit, none overlapping, and every count on screen traces to its rows`, () => {
    const { counts, alone } = countsInView();
    const crowd = counts.filter((c) => c.count === CROWD_COUNT);
    expect(crowd.map((c) => c.set), 'the 1,049 rows at one spot are a cluster and a bin of 1,049').toEqual(['clusters', 'bins']);
    const labels = labelsInView();
    none(textFailures(counts, labels), 'each cluster\'s and each bin\'s label');
    none(overlaps(labels), 'the placed labels');
    expect(crowd.map((c) => labels.get(`${c.label}#${c.row}`)!.state), 'the two labels of 1,049 have room and are placed').toEqual(['placed', 'placed']);

    const check = checked({ doc: DOC, look: LOOK, view: VIEW });
    expect(errorsOf(check), 'the view passes honest numbers and density.conserve').toEqual([]);
    const listed = new Map(check.numbers.map((n) => [`${String(n['item'])}#${String(n['row'])}`, n]));
    none(counts.flatMap((c) => {
      const id = `${c.label}#${c.row}`;
      const number = listed.get(id);
      if (!number) return [`${id}: honest numbers lists no number for it`];
      const source = obj(number['source'], `${id}: its source`);
      const traced = source['set'] === c.set && source['column'] === 'count' && show(strings(source['rows'], `${id}: its rows`).slice().sort(), 1e7) === show(c.members.slice().sort(), 1e7);
      return digits(String(number['text'])) === c.count && c.members.length === c.count && traced ? [] : [`${id}: ${show(number['text'])} traces to ${show(source, 300)}, want the ${c.count} rows of ${c.set}#${c.row}`];
    }), 'each count traced to its rows');
    const drawn = (set: string): number => new Set(counts.filter((c) => c.set === set).flatMap((c) => c.members)).size;
    expect([drawn('clusters') + alone, drawn('bins')], 'the rows the counts trace to').toEqual([CROWD, CROWD]);
  }, TIMEOUT);

  it(`${AC[7]} a planted label that rounds 1,049 to 1k without a unit fails, naming the label`, () => {
    const { counts } = countsInView();
    const crowd = counts.find((c) => c.set === 'clusters' && c.count === CROWD_COUNT);
    expect(crowd, 'the 1,049 rows at one spot are one cluster').toBeDefined();
    const names = `cluster_labels#${crowd!.row}`;
    plantedFails(textFailures(counts, labelsInView('count_label_rounds')), `${names} shows "1k"`, 'count_label_rounds');
    const errors = checked({ doc: DOC, look: LOOK, view: VIEW }, 'count_label_rounds').issues.filter((i) => i.severity === 'error');
    plantedFails(errors.flatMap((i) => i.ids), names, 'count_label_rounds');
  }, TIMEOUT);
});
