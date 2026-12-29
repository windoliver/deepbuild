import { expect, test } from 'vitest';
import { AC } from './criteria.ts';
import { backendFolder, bothServersIn, isServedPage } from './helpers.ts';

const LONG = 120_000;

test(`${AC.list} resources/list from deep-hook mcp and from deep mcp, run in one folder, name the same deep:// resources`, async () => {
  const { hook, node } = await bothServersIn(backendFolder());
  const fromNode = (await node.listedUris()).filter((uri) => uri.startsWith('deep://')).sort();
  const fromHook = (await hook.listedUris()).filter((uri) => uri.startsWith('deep://')).sort();

  expect(fromNode, 'setup: deep mcp lists deep://llms.txt, a guide and an example').toEqual(expect.arrayContaining([
    'deep://llms.txt', expect.stringMatching(/^deep:\/\/guides\/./), expect.stringMatching(/^deep:\/\/examples\/./),
  ]));
  expect(fromHook, 'deep-hook mcp lists the deep:// resources deep mcp lists, no more and no fewer').toEqual(fromNode);
}, LONG);

test(`${AC.read} resources/read of deep://llms.txt, each deep://guides/<name> and each deep://examples/<family> returns the same text from deep-hook mcp and deep mcp run in one folder`, async () => {
  const folder = backendFolder();
  const { hook, node } = await bothServersIn(folder);
  const uris = (await node.listedUris()).filter(isServedPage);
  expect(uris, 'setup: deep mcp lists deep://llms.txt, a guide and an example').toEqual(expect.arrayContaining([
    'deep://llms.txt', expect.stringMatching(/^deep:\/\/guides\/./), expect.stringMatching(/^deep:\/\/examples\/./),
  ]));

  const differing: { uri: string; deepMcp: string; deepHook: string }[] = [];
  for (const uri of uris) {
    const expected = await node.read(uri);
    expect(expected.text, `setup: deep mcp reads ${uri} as text: ${expected.reply}`).toEqual(expect.any(String));
    if (uri === 'deep://llms.txt') {
      expect(expected.text, `setup: deep mcp's deep://llms.txt names this folder's check ${folder.checks[2]!}`).toContain(folder.checks[2]!);
      for (const ref of folder.packs) expect(expected.text, `setup: deep mcp's deep://llms.txt names the installed pack ${ref}`).toContain(ref);
    }
    const actual = await hook.read(uri);
    if (actual.text !== expected.text) differing.push({ uri, deepMcp: expected.text!.slice(0, 120), deepHook: actual.text?.slice(0, 120) ?? actual.reply });
  }
  expect(differing, 'each URI whose text deep-hook mcp reads differently from deep mcp').toEqual([]);
}, LONG);
