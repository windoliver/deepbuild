export interface Listed { test: string; file: string; line: number; tagged: boolean; names?: string[] }
export interface Lister {
  listSource(source: string, file: string, joiner: string, how?: { node?: boolean; focus?: boolean }): Promise<Listed[]>;
  focusesTests(source: string, file: string): Promise<boolean>;
}
export interface Listings { vitest: Listed[]; jest: Listed[]; node: Listed[]; nodeOnly: Listed[]; focuses: boolean }
export type Mode = keyof Listings;
export const MODES: Mode[] = ['vitest', 'jest', 'node', 'nodeOnly', 'focuses'];

export async function listingsOf(lister: Lister, source: string, file: string): Promise<Listings> {
  return {
    vitest: await lister.listSource(source, file, ' > '),
    jest: await lister.listSource(source, file, ' '),
    node: await lister.listSource(source, file, ' ', { node: true, focus: false }),
    nodeOnly: await lister.listSource(source, file, ' ', { node: true, focus: true }),
    focuses: await lister.focusesTests(source, file),
  };
}
