import { relative } from 'node:path';
import { inspect } from 'node:util';

const printed = (text) => ({ name: text.match(/^\w*Error/)?.[0], message: text.split(/\n +at /)[0] });
const asserts = ({ name = '', code, message, stack = '' }) => code === 'ERR_ASSERTION' || /AssertionError|JestExtendError/.test(name) || (name !== 'TypeError' && /__VITEST_(EXTEND_ASSERTION|RESOLVES|REJECTS)__/.test(stack)) || (name === 'Error' && /^Snapshot .* mismatched/.test(message));

const STATED = /^(?:\w*Error: )?(BLOCKED|INCONCLUSIVE|INVALID)\b/;
export const statedIn = (message) => message?.trimStart().match(STATED)?.[1];

export function failureOf(...errors) {
  const chain = [];
  for (const error of errors) for (let at = error, deep = 0; at && deep < 8; at = at.cause, deep++) chain.push(typeof at.message === 'string' ? at : printed(typeof at === 'string' ? at : inspect(at)));
  const said = (some) => some.map(({ message }) => message).join('\n'), asserting = chain.filter(asserts), stated = statedIn(chain[0]?.message);
  if (stated) return { stated };
  return asserting.length ? { asserted: said(asserting) } : { threw: said(chain) };
}

export default async function* events(source) {
  const tests = [], lost = new Set(), begun = new Set(), here = (file) => relative(process.cwd(), file);
  for await (const { type, data } of source) {
    const { name, file, entryFile, skip, todo, details, message } = data, failed = type === 'test:fail';
    if (type === 'test:summary' && entryFile) begun.delete(entryFile);
    if (type === 'test:diagnostic' && /^Error: .* generated asynchronous activity after the test ended/s.test(message)) lost.add(`${here(entryFile ?? file)} threw after a test had ended`);
    if (!failed && type !== 'test:pass') continue;
    const suite = details.type === 'suite', left = skip !== undefined || todo !== undefined;
    if (entryFile) begun.add(entryFile);
    if (!entryFile) lost.add(failed ? `${here(file)} failed outside its tests` : `${here(file)} holds no test`);
    else if (left || !suite) tests.push({ name, state: left ? 'left' : failed ? 'failed' : 'passed', ...failed && !left ? failureOf(details.error) : {} });
    else if (failed && details.error?.failureType !== 'subtestsFailed') lost.add(`${name} in ${here(entryFile)} failed outside its tests`);
  }
  for (const file of begun) lost.add(`${here(file)} ended before its tests did`);
  yield JSON.stringify({ tests, lost: [...lost] });
}
