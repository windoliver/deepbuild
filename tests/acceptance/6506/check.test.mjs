import assert from 'node:assert/strict';
import test from 'node:test';
import { LIMIT, check, refusedNaming, repository, taken } from './helpers.mjs';

const THE_HOUR = 'hour|3600';

test('#6506.3e56abd1 with 20 wrong programs or none, a proof step bounded at the testing hour is taken and one bounded a second past it is refused, naming the hour', LIMIT, (t) => {
  const missed = [20, 0].flatMap((listed) => {
    const box = repository(t, listed), within = check(box, 3600), past = check(box, 3601);
    return [
      ...(taken(within) ? [] : [`${listed} wrong programs, bounded at 3600 s, not taken: ${within.shown}`]),
      ...(refusedNaming(past, THE_HOUR) ? [] : [`${listed} wrong programs, bounded at 3601 s, not refused naming the hour: ${past.shown}`]),
    ];
  });
  assert.deepEqual(missed, [], 'plans not held to the testing hour');
});

test('#6506.d8ee6e84 with 39 wrong programs a proof step is taken at 4440 s and refused at 4441 s, naming the limit and the count, and with 200 it is taken at 7200 s and refused at 7201 s', LIMIT, (t) => {
  const missed = [{ listed: 39, limit: 4440, names: [4440, 39] }, { listed: 200, limit: 7200, names: [7200] }].flatMap(({ listed, limit, names }) => {
    const box = repository(t, listed), within = check(box, limit), past = check(box, limit + 1);
    return [
      ...(taken(within) ? [] : [`${listed} wrong programs, bounded at ${limit} s, not taken: ${within.shown}`]),
      ...(refusedNaming(past, ...names) ? [] : [`${listed} wrong programs, bounded at ${limit + 1} s, not refused naming ${names.join(' and ')}: ${past.shown}`]),
    ];
  });
  assert.deepEqual(missed, [], 'plans held to another limit');
});

test('#6506.10c6cd9d the same plan is taken on a checkout whose suites list 39 wrong programs and refused on one whose suites list 20, and a plan that states a count is refused, naming its key', LIMIT, (t) => {
  const many = repository(t, 39), few = repository(t, 20), onMany = check(many, 4440), onFew = check(few, 4440), stated = check(few, 4440, { more: { wrongPrograms: 39 } });
  assert.ok(taken(onMany), `the plan was not taken where the suites list 39 wrong programs: ${onMany.shown}`);
  assert.ok(refusedNaming(onFew, THE_HOUR), `the plan was not refused where the suites list 20 wrong programs: ${onFew.shown}`);
  assert.ok(refusedNaming(stated, 'wrongPrograms'), `a plan that states its own count was not refused naming the key: ${stated.shown}`);
});

test('#6506.83e35287 from 2027-02-01 a proof step bounded at 4440 s is refused with 39 wrong programs, naming the hour', LIMIT, (t) => {
  const box = repository(t, 39);
  const missed = ['2027-02-01T00:00:00Z', '2027-06-01T00:00:00Z'].flatMap((clock) => {
    const ran = check(box, 4440, { clock });
    return refusedNaming(ran, THE_HOUR) ? [] : [`at ${clock}, not refused naming the hour: ${ran.shown}`];
  });
  assert.deepEqual(missed, [], 'plans given the longer bound after its end');
});
