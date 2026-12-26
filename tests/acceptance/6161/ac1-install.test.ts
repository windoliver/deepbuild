import { expect, test } from 'vitest';
import { install, openWorld, said } from '../1922/helpers.ts';
import { BASE_TOOL_NAMES, IMPORT, importToolsListed } from './helpers.ts';

test("AC1 #6161.4a4000d6 deep install packages/jobs/import in a test hub on this Mac's Node qualifies every tool and the import kind lists each of them", async () => {
  const w = await openWorld();
  const ran = await install(w, IMPORT);
  expect(ran.code, `deep install packages/jobs/import on node ${process.version} with zlib ${process.versions.zlib}: ${said(ran).trim().slice(0, 4000)}`).toBe(0);
  const listed = await importToolsListed(w);
  expect(BASE_TOOL_NAMES.filter((name) => !listed.some((tool) => tool.startsWith(`${name}@`))), `the tools the import kind lists: ${listed.join(', ')}`).toEqual([]);
}, 900_000);
