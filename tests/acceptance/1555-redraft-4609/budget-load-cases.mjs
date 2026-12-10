import assert from 'node:assert/strict';

const machine = { model: 'Mac15,7', chip: 'Apple M3 Pro', memoryBytes: 36 * 2 ** 30, power: 'ac', lowPowerMode: false, thermalState: 'nominal', macosBuild: '23H723' };
const within = [90, 92, 95, 91, 99];
const over = [110, 111, 110, 112, 111];
const lowLoad = 0.5;
const highLoad = 200;
const plentyIdle = 2000;
const loadedIdle = 640;
const namesLoadedIdle = /\b640\b|\b0\.640?\b/;
const saysCoresUnread = /cores (weren't|were not) read/;

const loadsAt = (load) => Array.from({ length: 5 }, () => ({ start: load, end: load }));
const idleAt = (idle) => Array.from({ length: 5 }, () => idle);
const judgeFive = (judgeLimit, runs, loads, idle) => judgeLimit({ limit: 100, runs, fingerprint: machine, loads, idle });

const notLoadedCase = {
  title: 'with a core or more idle, within runs still PASS and over runs still FAIL, whatever load is given beside them',
  check: (judgeLimit) => {
    assert.equal(judgeFive(judgeLimit, within, loadsAt(lowLoad), idleAt(plentyIdle)).status, 'PASS');
    assert.equal(judgeFive(judgeLimit, over, loadsAt(lowLoad), idleAt(plentyIdle)).status, 'FAIL');
    assert.equal(judgeFive(judgeLimit, within, loadsAt(lowLoad), idleAt(1000)).status, 'PASS', 'one core idle exactly is not under one core');
    assert.equal(judgeFive(judgeLimit, within, loadsAt(highLoad), idleAt(plentyIdle)).status, 'PASS', 'a load of 200 beside two cores idle decides nothing');
    assert.equal(judgeFive(judgeLimit, over, loadsAt(highLoad), idleAt(plentyIdle)).status, 'FAIL', 'a load of 200 beside two cores idle decides nothing');
  },
};

const everyRunLoadedCase = (runsName, runs) => ({
  title: `with every run under one core idle, five runs ${runsName} the limit read INCONCLUSIVE and name the run and its idle`,
  check: (judgeLimit) => {
    for (const load of [lowLoad, highLoad]) {
      const result = judgeFive(judgeLimit, runs, loadsAt(load), idleAt(loadedIdle));
      assert.equal(result.status, 'INCONCLUSIVE', `load ${load} beside ${loadedIdle} idle`);
      assert.match(result.reason, /\brun [1-5]\b/);
      assert.match(result.reason, namesLoadedIdle);
    }
  },
});

const oneRunLoadedCase = (runsName, runs, place, index) => ({
  title: `under one core idle only in the ${place} run (${runsName} the limit) is INCONCLUSIVE, naming it`,
  check: (judgeLimit) => {
    const idle = idleAt(plentyIdle);
    idle[index] = loadedIdle;
    const result = judgeFive(judgeLimit, runs, loadsAt(lowLoad), idle);
    assert.equal(result.status, 'INCONCLUSIVE');
    assert.match(result.reason, new RegExp(`\\brun ${index + 1}\\b`));
    assert.match(result.reason, namesLoadedIdle);
  },
});

const unreadCase = {
  title: "an idle that cannot be read is INCONCLUSIVE and says the cores weren't read, whichever way the runs went",
  check: (judgeLimit) => {
    for (const runs of [within, over]) {
      for (const bad of [null, NaN, undefined, -1, Infinity]) {
        const idle = idleAt(plentyIdle);
        idle[3] = bad;
        const result = judgeFive(judgeLimit, runs, loadsAt(lowLoad), idle);
        assert.equal(result.status, 'INCONCLUSIVE', `run 4 idle ${bad}`);
        assert.match(result.reason, saysCoresUnread);
      }
      const short = judgeFive(judgeLimit, runs, loadsAt(lowLoad), idleAt(plentyIdle).slice(0, 4));
      assert.equal(short.status, 'INCONCLUSIVE', 'four idle readings for five runs');
      assert.match(short.reason, saysCoresUnread);
      const none = judgeFive(judgeLimit, runs, loadsAt(lowLoad), undefined);
      assert.equal(none.status, 'INCONCLUSIVE', 'no idle at all');
      assert.match(none.reason, saysCoresUnread);
    }
  },
};

export const budgetLoadCases = [
  notLoadedCase,
  everyRunLoadedCase('over', over),
  everyRunLoadedCase('within', within),
  ...[['within', within], ['over', over]].flatMap(([runsName, runs]) =>
    [['first', 0], ['middle', 2], ['last', 4]].map(([place, index]) => oneRunLoadedCase(runsName, runs, place, index))),
  unreadCase,
];
