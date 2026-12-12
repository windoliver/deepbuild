export function map4688Opening(redrafted, byHand) {
  const before = { byHand: new Set(byHand), redrafted: { ...redrafted } };
  const redrafted4688b2 = {
    173: ['173/helpers.ts', '173/budgets.test.ts'],
    177: ['177/helpers.ts', '177/ac6-budgets.live.test.ts'],
    184: ['184/budgets.test.ts'],
    189: ['189/lab/helpers.ts', '189/lab-redraft/helpers.ts', '189/lab/ac11-rederive-budget.test.ts', '189/lab-redraft/ac11-rederive-budget.test.ts', '189/saves/ac11-budgets.test.ts'],
    194: ['194/ac11-budgets.test.ts', '194-redraft-ac11/ac11-budgets.test.ts'],
    204: ['204/budgets.test.ts'],
    205: ['205/helpers.ts', '205/ac09-timed.test.ts'],
    207: ['207/helpers.ts', '207/ac11-budgets.test.ts'],
    210: ['210/ac8-budgets.test.ts'],
    211: ['211/ac8-budgets.test.ts'],
    212: ['212-redraft-3975/ac9-merge.test.ts', '212-redraft-3975/ac9-worker-buffers.test.ts'],
    213: ['213/ac8-budgets.test.ts'],
    214: ['214/ac7-budget.test.ts'],
    220: ['220/helpers.ts', '220/budgets.test.ts'],
    222: ['222/helpers.ts', '222/budgets.test.ts', '222-redraft-ac7/budgets.test.ts'],
  };
  for (const [issue, paths] of Object.entries(redrafted4688b2)) for (const path of paths) redrafted[`tests/acceptance/${path}`] = `tests/acceptance/${issue}-redraft-4688/`;
  byHand.push(...Object.values(redrafted4688b2).flat().filter((path) => path.endsWith('.test.ts')).map((path) => `tests/acceptance/${path}`).filter((path) => !byHand.includes(path)));
  const redrafted4688b5 = [
    ['tests/acceptance/543/helpers.ts', 'tests/acceptance/543-redraft-4688/'],
    ['tests/acceptance/543/ac07-budgets.test.ts', 'tests/acceptance/543-redraft-4688/'],
    ['tests/acceptance/546-redraft-3442-pipelined/frames.test.ts', 'tests/acceptance/546-redraft-4688/'],
    ['tests/acceptance/547/ac4-keyframes.test.ts', 'tests/acceptance/547-redraft-4688/'],
    ['tests/acceptance/548/ac3-budgets.test.ts', 'tests/acceptance/548-redraft-4688/'],
    ['tests/acceptance/553/helpers.ts', 'tests/acceptance/553-redraft-4688/'],
    ['tests/acceptance/553/ac4-budgets.test.ts', 'tests/acceptance/553-redraft-4688/'],
    ['tests/acceptance/556/ac05-budgets.test.ts', 'tests/acceptance/556-redraft-4688/'],
    ['tests/acceptance/556-redraft-ac5/ac5-budgets.test.ts', 'tests/acceptance/556-redraft-4688/'],
    ['tests/acceptance/732/ac10-budgets.test.ts', 'tests/acceptance/732-redraft-4688/'],
    ['tests/acceptance/761-redraft-1830/budgets.test.ts', 'tests/acceptance/761-redraft-4688/'],
    ['tests/acceptance/829/helpers.ts', 'tests/acceptance/829-redraft-4688/'],
    ['tests/acceptance/829/ac11-budgets.test.ts', 'tests/acceptance/829-redraft-4688/'],
    ['tests/acceptance/900/ac07-budget.test.ts', 'tests/acceptance/900-redraft-4688/'],
    ['tests/acceptance/953-redraft-3442/budget.test.ts', 'tests/acceptance/953-redraft-4688/'],
    ['tests/acceptance/968-redraft-1830/budgets.test.ts', 'tests/acceptance/968-redraft-4688/'],
    ['tests/acceptance/971/helpers.ts', 'tests/acceptance/971-redraft-4688/'],
    ['tests/acceptance/971/budgets.test.ts', 'tests/acceptance/971-redraft-4688/'],
    ['tests/acceptance/980/ac09-budget.test.ts', 'tests/acceptance/980-redraft-4688/'],
    ['tests/acceptance/980-redraft-ac9/ac9-budget.test.ts', 'tests/acceptance/980-redraft-4688/'],
    ['tests/acceptance/981/ac8-budget.test.ts', 'tests/acceptance/981-redraft-4688/'],
  ];
  Object.assign(redrafted, Object.fromEntries(redrafted4688b5));
  byHand.push(...redrafted4688b5.map(([path]) => path).filter((path) => path.endsWith('.test.ts')));
  return before;
}

export function map4688Singles(redrafted, byHand) {
  redrafted['tests/acceptance/1030/budgets.test.ts'] = 'tests/acceptance/1030-redraft-4688/';
  byHand.push('tests/acceptance/1030/budgets.test.ts');
  redrafted['tests/acceptance/1181/ac09-budget.test.ts'] = 'tests/acceptance/1181-redraft-4688/';
  byHand.push('tests/acceptance/1181/ac09-budget.test.ts');
  redrafted['tests/acceptance/1184/ac6-budget.test.ts'] = 'tests/acceptance/1184-redraft-4688/';
  redrafted['tests/acceptance/1184/helpers.ts'] = 'tests/acceptance/1184-redraft-4688/';
  byHand.push('tests/acceptance/1184/ac6-budget.test.ts');
  redrafted['tests/acceptance/1250/ac7-budgets.test.ts'] = 'tests/acceptance/1250-redraft-4688/';
  redrafted['tests/acceptance/1250/helpers.ts'] = 'tests/acceptance/1250-redraft-4688/';
  byHand.push('tests/acceptance/1250/ac7-budgets.test.ts');
  redrafted['tests/acceptance/1255/ac5-budget.test.ts'] = 'tests/acceptance/1255-redraft-4688/';
  byHand.push('tests/acceptance/1255/ac5-budget.test.ts');
  redrafted['tests/acceptance/1381/ac6-budget.test.ts'] = 'tests/acceptance/1381-redraft-4688/';
  redrafted['tests/acceptance/1381/helpers.ts'] = 'tests/acceptance/1381-redraft-4688/';
  byHand.push('tests/acceptance/1381/ac6-budget.test.ts');
  redrafted['tests/acceptance/1397/budget.test.ts'] = 'tests/acceptance/1397-redraft-4688/';
  redrafted['tests/acceptance/1397/helpers.ts'] = 'tests/acceptance/1397-redraft-4688/';
  byHand.push('tests/acceptance/1397/budget.test.ts');
  redrafted['tests/acceptance/1427-redraft-1830/ac8-budget.live.test.ts'] = 'tests/acceptance/1427-redraft-4688/';
  redrafted['tests/acceptance/1431/ac5-cost.test.ts'] = 'tests/acceptance/1431-redraft-4688/';
  byHand.push('tests/acceptance/1431/ac5-cost.test.ts');
  redrafted['tests/acceptance/1477/record.test.ts'] = 'tests/acceptance/1477-redraft-4688/';
  redrafted['tests/acceptance/1477/helpers.ts'] = 'tests/acceptance/1477-redraft-4688/';
  redrafted['tests/acceptance/1482/bench.test.ts'] = 'tests/acceptance/1482-redraft-4688/';
  redrafted['tests/acceptance/1482/helpers.ts'] = 'tests/acceptance/1482-redraft-4688/';
  byHand.push('tests/acceptance/1482/bench.test.ts');
  const redrafted4688batch8 = [
    ['1992/cost.test.ts', '1992'], ['1992/helpers.ts', '1992'],
    ['2017/ac3-budgets.test.ts', '2017'], ['2017/helpers.ts', '2017'],
    ['2032/ac8-budget.test.ts', '2032'], ['2032-redraft-ac8/ac8-budget.test.ts', '2032'],
    ['2039/ac4-budget.test.ts', '2039'], ['2039/helpers.ts', '2039'],
    ['2298/budgets.test.mjs', '2298'], ['2298/timing.mjs', '2298'],
    ['2330-redraft/run.mjs', '2330'],
    ['2365/heavy/run.ts', '2365'],
    ['2386/ac6-budget.test.ts', '2386'], ['2386/helpers.ts', '2386'],
    ['2390/ac6-budget.test.ts', '2390'],
    ['2402/budget.test.ts', '2402'],
    ['2513/ac2-budget.test.ts', '2513'], ['2513/helpers.ts', '2513'],
    ['2645/big.test.ts', '2645'],
    ['2750/budgets.test.ts', '2750'], ['2750/helpers.ts', '2750'],
    ['2760/budgets.test.ts', '2760'], ['2760/helpers.ts', '2760'],
    ['2760-redraft-ac8/budget-timing.test.ts', '2760'], ['2760-redraft-ac8/helpers.ts', '2760'],
  ].map(([path, issue]) => [`tests/acceptance/${path}`, `tests/acceptance/${issue}-redraft-4688/`]);
  Object.assign(redrafted, Object.fromEntries(redrafted4688batch8));
  byHand.push(...redrafted4688batch8.map(([path]) => path).filter((path) => path.includes('.test.') && !byHand.includes(path)));
}

export function map4688RestKeepingRead(redrafted, byHand, before) {
  const redrafted4688b3 = [
    ...[['224', 'ac02-rebuild-budget'], ['225', 'ac6-budgets'], ['226', 'ac7-budgets'], ['228', 'ac5-budgets'], ['233', 'ac11-budgets'], ['267', 'ac7-budget'], ['277', 'ac5-hidden-tab'], ['293', 'ac8-budgets'], ['307', 'ac2-budget']]
      .flatMap(([n, test]) => [[`tests/acceptance/${n}/${test}.test.ts`, `tests/acceptance/${n}-redraft-4688/`], [`tests/acceptance/${n}/helpers.ts`, `tests/acceptance/${n}-redraft-4688/`]]),
    ...[['236', '2956'], ['237', '2956'], ['262', '1830'], ['268', '1830'], ['303', '2956'], ['304', '2956']]
      .map(([n, from]) => [`tests/acceptance/${n}-redraft-${from}/budgets.test.ts`, `tests/acceptance/${n}-redraft-4688/`]),
  ];
  Object.assign(redrafted, Object.fromEntries(redrafted4688b3));
  byHand.push(...redrafted4688b3.map(([path]) => path).filter((path) => path.endsWith('.test.ts') && !byHand.includes(path)));
  const redrafted4688b1 = [
    ['103-redraft-1830/budgets.test.ts', '103'], ['124-redraft-1830/ac5-budgets.live.test.ts', '124'], ['142/ac6-budgets.test.ts', '142'], ['142/helpers.ts', '142'],
    ['148-redraft-1830/budgets.test.ts', '148'], ['152/ac5-budgets.test.mjs', '152'], ['152/helpers.mjs', '152'], ['155/budgets.test.ts', '155'], ['157/budgets.test.ts', '157'],
    ['161/ac4-measured.test.ts', '161'], ['161/ac6-timed.test.ts', '161'], ['161/helpers.ts', '161'], ['162/budgets.test.ts', '162'], ['164/ac11-budgets.test.ts', '164'],
    ['166-redraft-1830/budgets.test.ts', '166'], ['169/budgets.test.ts', '169'], ['172/budgets.test.ts', '172'], ['172/images.test.ts', '172'], ['172/helpers.ts', '172'],
  ].map(([path, n]) => [`tests/acceptance/${path}`, `tests/acceptance/${n}-redraft-4688/`]);
  Object.assign(redrafted, Object.fromEntries(redrafted4688b1));
  byHand.push(...redrafted4688b1.map(([path]) => path).filter((path) => /\.test\.[cm]?[jt]s$/.test(path) && !byHand.includes(path)));
  const redrafted4688b4 = [
    ['358-redraft-2956/budget.test.mjs', '358'], ['365-redraft-1830/budgets.test.ts', '365'], ['365/budgets.test.ts', '365'],
    ['405/budgets.test.ts', '405'], ['405-redraft-ac4/budgets.test.ts', '405'], ['408/machines.test.ts', '408'], ['408-redraft-ac5/machines.test.ts', '408'],
    ['417-redraft-1830/budgets.test.ts', '417'], ['417/budgets.test.ts', '417'], ['457/ac9-budgets.test.ts', '457'], ['463/ac2-budgets.test.ts', '463'],
    ['465-redraft-1830/budgets.test.ts', '465'], ['465/budgets.test.ts', '465'], ['468/ac5-budgets.test.ts', '468'], ['509/budgets.test.ts', '509'],
    ['518/budgets.test.ts', '518'], ['522/ac9-seek-across-frames.test.ts', '522'], ['534/ac04-budgets.test.ts', '534'], ['537/ac4-budget.test.ts', '537'],
    ['538/ac8-budgets.test.ts', '538'], ['538-redraft-ac8/ac8-budgets.test.ts', '538'],
  ].map(([path, n]) => [`tests/acceptance/${path}`, `tests/acceptance/${n}-redraft-4688/`]);
  const helpers4688b4 = ['405', '405-redraft-ac4', '408', '408-redraft-ac5', '457', '463', '468', '522', '537', '538'].map((folder) => [`tests/acceptance/${folder}/helpers.ts`, `tests/acceptance/${folder.split('-')[0]}-redraft-4688/`]);
  Object.assign(redrafted, Object.fromEntries([...redrafted4688b4, ...helpers4688b4]));
  byHand.push(...redrafted4688b4.map(([path]) => path));
  const redrafted4688b9 = [
    ['3017', 'budget.test.ts', true], ['3033', 'budgets.test.ts', true], ['3218', 'budgets.test.ts'], ['3224', 'ac7-budget.test.ts', true],
    ['3225', 'ac7-budget.test.ts', true], ['3235', 'ac9-budget.test.ts'], ['3236', 'ac9-budgets.test.ts'],
    ['3237', 'budget.test.ts'], ['3256', 'ac7-budget.test.mjs'], ['3258', 'ac6-budget.test.ts'], ['3263', 'ac06-budget.test.ts'],
    ['3264', 'ac06-budget.test.ts'], ['3266', 'ac7-budget.test.ts', true], ['3443', 'ac6-goldens-and-budget.test.ts'],
  ];
  for (const [n, file, helpers] of redrafted4688b9) {
    redrafted[`tests/acceptance/${n}/${file}`] = `tests/acceptance/${n}-redraft-4688/`;
    if (helpers) redrafted[`tests/acceptance/${n}/helpers.ts`] = `tests/acceptance/${n}-redraft-4688/`;
    byHand.push(`tests/acceptance/${n}/${file}`);
  }
  const redrafted4688b10 = [
    ['tests/acceptance/3476/heavy/gain.test.ts', '3476'], ['tests/acceptance/3476/heavy/first.test.ts', '3476'],
    ['tests/acceptance/3507/ac3-timing.test.mjs', '3507'], ['tests/acceptance/3530/ac3-writes.test.ts', '3530'], ['tests/acceptance/3530/ac4-metering.test.ts', '3530'],
    ['tests/acceptance/3604/ac15-budget.test.ts', '3604'], ['tests/acceptance/3617/ac2-onepass.test.ts', '3617'], ['tests/acceptance/3821/ac3-step-time.test.ts', '3821'],
    ['tests/acceptance/3975/ac1-budget.test.ts', '3975'], ['tests/acceptance/3976/ac3-overhead.test.ts', '3976'], ['tests/acceptance/4305/ac4-budgets.test.ts', '4305'],
  ].map(([path, n]) => [path, `tests/acceptance/${n}-redraft-4688/`]);
  Object.assign(redrafted, Object.fromEntries(redrafted4688b10));
  byHand.push(...redrafted4688b10.map(([path]) => path).filter((path) => !byHand.includes(path)));
  for (const [path, n] of [['3476/heavy/run.ts', '3476'], ['3507/judge.mjs', '3507'], ['3530/judges.ts', '3530'], ['3617/helpers.ts', '3617'], ['4305/helpers.ts', '4305']]) redrafted[`tests/acceptance/${path}`] = `tests/acceptance/${n}-redraft-4688/`;
  const redrafted4688tail = [
    ['1018', ['1018-redraft-1830/budgets.test.ts']],
    ['1098', ['1098-redraft-1830-redraft-1894/budgets.test.ts']],
    ['1489', ['1489/ui-thread.test.ts']],
    ['1491', ['1491-redraft-4375/timed.test.mjs']],
    ['1500', ['1500/ac08-join-time.test.ts'], ['1500/helpers.ts']],
    ['1518', ['1518/budget.test.ts']],
    ['1567', ['1567/budgets.test.ts']],
    ['1575', ['1575-redraft-ac1/budgets.test.ts']],
    ['1634', ['1634/budgets.test.ts', '1634/no-pipeline.test.ts'], ['1634/helpers.ts']],
    ['1636', ['1636/ac8-budget.test.ts'], ['1636/helpers.ts']],
    ['1637', ['1637/budgets.test.ts'], ['1637/helpers.ts']],
    ['1700', ['1700/budgets.test.ts'], ['1700/helpers.ts']],
    ['1801', ['1801/city.test.ts'], ['1801/helpers.ts']],
    ['1815', ['1815/budget.test.ts']],
    ['1868', ['1868/canvas-cells.test.mjs', '1868/status-runs.test.mjs'], ['1868/lib.mjs']],
    ['1939', ['1939/ac2-budget.test.ts'], ['1939/helpers.ts']],
    ['1942', ['1942/budgets.test.ts']],
    ['3502', ['3502/animation.test.mjs'], ['3502/common.mjs']],
  ];
  for (const [n, tests, helpers = []] of redrafted4688tail) {
    for (const path of [...tests, ...helpers]) redrafted[`tests/acceptance/${path}`] = `tests/acceptance/${n}-redraft-4688/`;
    byHand.push(...tests.map((path) => `tests/acceptance/${path}`));
  }
  const read4688 = new Set(['29', '103', '142', '148', '194', '205', '222', '352', '408', '417', '522', '553', '953', '971', '1116', '1434', '1500', '1636', '1700', '1868', '2330', '2402', '3235', '3237', '3266', '3502', '3617', '3821', '3934']);
  for (const [path, folder] of Object.entries(redrafted)) {
    const issue = /^tests\/acceptance\/(\d+)-redraft-4688\/$/.exec(folder)?.[1];
    if (issue === undefined || read4688.has(issue)) continue;
    if (path in before.redrafted) redrafted[path] = before.redrafted[path];
    else delete redrafted[path];
    if (!before.byHand.has(path)) for (let at = byHand.indexOf(path); at >= 0; at = byHand.indexOf(path)) byHand.splice(at, 1);
  }
}
