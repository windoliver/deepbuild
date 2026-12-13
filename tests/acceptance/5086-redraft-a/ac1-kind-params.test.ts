import { expect, test } from 'vitest';
import { absentName, ASSET_TOOLS, grownCopy, hubWith, installedFolder, listedKinds, registeredParams, show, shown, TIMEOUT, type Hub, type Line } from './helpers.ts';

const ID = 'deepbuild/asset-tools';
const typeAt = (schema: Line | undefined, path: string[]): unknown => path.reduce<Line | undefined>((at, key) => at?.properties?.[key], schema)?.type;
const NAMED = [['links', 'drop', 'fall'], ['tags'], ['shapes']];

async function navigateListed(hub: Hub, label: string): Promise<{ listed: Line; installed: Line }> {
  expect(hub.installed.code, `deep install of ${label} loads it: ${shown(hub.installed)}`).toBe(0);
  const folder = installedFolder(hub, ID);
  expect(folder, `the hub records the folder ${label} was installed to`).toBeTypeOf('string');
  const installed = (await registeredParams(folder!)).navigate;
  expect(installed, `the installed copy of ${label} registers navigate with a params schema`).toBeDefined();
  const kinds = await listedKinds(hub);
  const navigate = kinds.find((k) => k.kind === 'navigate');
  expect(navigate, `deep_job op list names navigate with ${label} installed: ${show(kinds.map((k) => k.kind))}`).toBeDefined();
  return { listed: navigate!.params as Line, installed: installed! };
}

test('#5086.0fba8e28 deep_job list names navigate links.drop.fall, tags and shapes with their types from the installed params schema, and a field the installed schema gains', async () => {
  const source = (await registeredParams(ASSET_TOOLS)).navigate!;
  const name = absentName(source.properties as Line);
  const field = { type: 'string', minLength: 1 };
  const grown = grownCopy('navigate', name, field);
  const [plain, more] = await Promise.all([hubWith(ASSET_TOOLS), hubWith(grown)]);

  const asIs = await navigateListed(plain, 'asset-tools');
  for (const path of NAMED) {
    const type = typeAt(asIs.installed, path);
    expect(type, `the installed navigate params schema gives ${path.join('.')} a type`).toBeTypeOf('string');
    expect(typeAt(asIs.listed, path), `deep_job list gives navigate's ${path.join('.')} the type the installed schema gives it: ${show(asIs.listed)}`).toBe(type);
  }
  expect(asIs.listed, 'deep_job list gives navigate the params schema asset-tools installed').toEqual(asIs.installed);

  const grownAt = await navigateListed(more, `asset-tools whose navigate params schema gains ${name}`);
  expect(grownAt.installed.properties?.[name], `the installed copy's navigate params schema holds the field ${name} it gained`).toEqual(field);
  expect(grownAt.listed?.properties?.[name], `deep_job list names the field ${name} the installed navigate params schema gained, with its type: ${show(Object.keys(grownAt.listed?.properties ?? {}))}`).toEqual(field);
  for (const path of NAMED) expect(typeAt(grownAt.listed, path), `deep_job list still gives navigate's ${path.join('.')} its installed type`).toBe(typeAt(grownAt.installed, path));
  expect(grownAt.listed, 'deep_job list gives navigate the params schema the grown asset-tools installed').toEqual(grownAt.installed);
}, TIMEOUT * 2);
