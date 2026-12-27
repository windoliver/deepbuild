import { resolve } from 'node:path';

export default async function* events(source) {
  for await (const { type, data } of source) {
    if (!['test:pass', 'test:fail'].includes(type)) continue;
    const { name, file, skip, todo, details: { type: kind, error } } = data, { cause } = error ?? {};
    const one = { name, file, whole: resolve(name) === file, suite: kind === 'suite', left: skip !== undefined || todo !== undefined, failed: type === 'test:fail', within: error?.failureType === 'subtestsFailed' };
    yield `${JSON.stringify(cause?.code === 'ERR_ASSERTION' || cause?.name === 'AssertionError' ? { ...one, asserted: String(cause.message) } : one)}\n`;
  }
}
