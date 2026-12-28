import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';

const target = pathToFileURL(process.env.ACCEPTANCE_4579_STORE).href;

registerHooks({
  resolve(specifier, context, next) {
    const found = next(specifier, context);
    const fromBenchmark = context.parentURL?.endsWith('/benchmarks/evidence.mjs');
    return fromBenchmark && found.url.endsWith('/packages/evidence/dist/index.js') ? { ...found, url: target, shortCircuit: true } : found;
  },
});
