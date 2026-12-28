import { readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import type { AdapterParts } from '@deepbuild/adapters';
import { ADAPTERS } from '@deepbuild/adapters/unchecked';
import { testParts } from './socket-adapters.js';

const folder = process.env.DEEP_HUB_TEST_FACTS;
if (folder) {
  const load = createRequire(import.meta.url);
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.parts.mjs'))) {
    const name = file.slice(0, -'.parts.mjs'.length);
    if (!Object.hasOwn(ADAPTERS, name)) testParts.set(name, (load(join(folder, file)) as { default: AdapterParts }).default);
  }
}
