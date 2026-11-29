export const TRUSTED: Readonly<Record<string, 'card' | 'inbox'>> = { app: 'card', cli: 'inbox' };
export const YOURS: ReadonlySet<string> = new Set(Object.keys(TRUSTED));
export const isAgent = (writer: string): boolean => writer === 'hook' || writer.startsWith('mcp:');
export const letters = (id: string): string => id.replace(/[^0-9A-Za-z]/g, '');
export const boundFor = (lines: number | null | undefined): number | null => (typeof lines === 'number' ? Math.max(2 * lines, 50) : null);
