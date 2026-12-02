export async function allThrough(writes: readonly unknown[]): Promise<void> {
  const refused = (await Promise.allSettled(writes)).find((w): w is PromiseRejectedResult => w.status === 'rejected');
  if (refused) throw refused.reason;
}

export const without = <T>(table: Map<string, T[]>, key: string, item: T): void => {
  const rest = (table.get(key) ?? []).filter((x) => x !== item);
  if (rest.length) table.set(key, rest);
  else table.delete(key);
};
