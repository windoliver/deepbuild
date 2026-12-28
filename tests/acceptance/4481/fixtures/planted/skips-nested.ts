import * as real from '../../../../../packages/checks-command/src/listing.ts';

export async function listSource(source: string, file: string, joiner: string, how: { node?: boolean; focus?: boolean } = {}): Promise<real.Listed[]> {
  const listed = await real.listSource(source, file, joiner, how);
  const named = await real.listSource(source, file, ' ', { node: true, focus: false });
  const topLines = new Set(named.filter((l) => l.names?.length === 1).map((l) => l.line));
  return listed.filter((l) => topLines.has(l.line));
}

export const focusesTests = real.focusesTests;
