import { describe, expect, it } from 'vitest';
import {
  CHECKED_INSET, CHECK_LIMIT, INSET_FIELDS, KIND, NON_PAIRS, SIZE_PATH, checked, formsOf, insetScene, kinds, listedKinds, none, presentedFailures, refusedAtFailures,
  runShow, show, slotsOf, useBins, useDir,
} from './helpers.ts';

const AC2 = 'AC2 #2511.fec9f44c';
const bin = useBins();
const dir = useDir();

describe(`${AC2} inset@1 in deep_kinds and at the document check`, () => {
  it(`${AC2} deep_kinds lists inset@1 with a form for each field the design gives an inset, and one of size's forms is a pair`, () => {
    expect([slotsOf('[m, m]'), slotsOf('[x, y, z]'), slotsOf('m'), slotsOf('{depth: m, bezel: m}')], 'the pair reader counts the slots of a list form and reads no pair elsewhere').toEqual([2, 3, null, null]);
    const listed = listedKinds(bin('deep-show'), dir());
    expect(listed.some((k) => k.name === 'display@1'), `deep_kinds lists the kinds of this build, display@1 among them: ${show(listed.map((k) => k.name), 600)}`).toBe(true);
    const failures: string[] = [];
    const entry = listed.find((k) => k.name === KIND);
    if (!entry) failures.push(`${KIND} is not listed by deep_kinds among the ${listed.length} kinds of kind@1`);
    else if (!entry.available) failures.push(`${KIND} is listed by deep_kinds as not available`);
    const replies = runShow(bin('deep-show'), { evidence: dir(), calls: INSET_FIELDS.map((field) => kinds('field', { path: `${KIND}.${field}` })) });
    INSET_FIELDS.forEach((field, k) => {
      const forms = formsOf(replies[k]!);
      if (typeof forms === 'string') failures.push(`${KIND}.${field}: ${forms}`);
      else if (forms.length === 0) failures.push(`${KIND}.${field}: its line gives no form: ${show(replies[k], 400)}`);
      else if (field === 'size' && !forms.some((f) => slotsOf(f) === 2)) failures.push(`${KIND}.size: none of its forms is a pair: ${show(forms, 300)}`);
    });
    none(failures, `${KIND} listed by deep_kinds with its fields' forms`);
  }, CHECK_LIMIT);

  it(`${AC2} a document giving an inset's size a non-pair is refused at check naming the field`, () => {
    const unread = { outcome: 'presented', issues: [] };
    const namingTheItem = { outcome: 'refused', issues: [{ code: 'out_of_range', severity: 'error', path: `items/${CHECKED_INSET}` }] };
    expect([refusedAtFailures(unread, SIZE_PATH, 'a check that never read the inset').length > 0, refusedAtFailures(namingTheItem, SIZE_PATH, 'a refusal naming the item').length > 0], 'the judge fails a presented revision and a refusal that names the item, not its size').toEqual([true, true]);
    const [pair, cast, ...others] = checked(bin('deep-show'), dir(), [insetScene([0.76, 0.46]), insetScene([0.76, 0.46], 'projected'), ...NON_PAIRS.map((size) => insetScene(size))]);
    const failures = presentedFailures(pair!, `the scene whose inset ${CHECKED_INSET} has size [0.76, 0.46]`);
    failures.push(...presentedFailures(cast!, 'the same scene with the inset projected, its size [0.76, 0.46]'));
    NON_PAIRS.forEach((size, k) => failures.push(...refusedAtFailures(others[k]!, SIZE_PATH, `the same scene with size ${show(size)}`)));
    none(failures, `a non-pair size refused at ${SIZE_PATH}, and the pair presented`);
  }, CHECK_LIMIT);
});
