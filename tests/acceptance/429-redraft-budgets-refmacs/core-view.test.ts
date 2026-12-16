import { describe, expect, it } from 'vitest';
import { ID, benchmarkFixture, issuesOf, showDocument, tilde, tintOperator, useBinaries, useScratch, withOperator } from './helpers.ts';

const bins = useBinaries();
const scratch = useScratch();

describe(`${ID} a composed operator in a core view is refused`, () => {
  it(`${ID} a composed pass in a core view is refused with operator_budget_class, naming the operator's item`, () => {
    const reply = showDocument(bins.show(), scratch(), withOperator(benchmarkFixture('core_view'), 'tint', tintOperator('half')));
    const issues = issuesOf(reply);
    const said = tilde(JSON.stringify(reply).slice(0, 1500));
    expect(reply['outcome'], `the core view with a composed pass isn't presented: ${said}`).not.toBe('presented');
    expect(issues.filter((i) => i.code === 'operator_budget_class').map((i) => i.path), `the refusal names the item: ${said}`).toEqual(['items/tint']);
  }, 7_200_000);

  it(`${ID} the refusal is the class's: the same pass in a data view raises no operator_budget_class, and the core view without it raises none`, () => {
    const inDataView = issuesOf(showDocument(bins.show(), scratch(), withOperator(benchmarkFixture('data_view'), 'tint', tintOperator('half'))));
    expect(inDataView.filter((i) => i.code === 'operator_budget_class'), 'a data view runs composed passes').toEqual([]);
    const plain = showDocument(bins.show(), scratch(), benchmarkFixture('core_view'));
    expect(issuesOf(plain).filter((i) => i.code === 'operator_budget_class'), 'the core view alone has no operator to refuse').toEqual([]);
    expect(plain['outcome'], `the core view alone is presented: ${tilde(JSON.stringify(plain).slice(0, 1500))}`).toBe('presented');
  }, 7_200_000);
});
