import { overlap } from '@deepbuild/leases';

export interface Cover { issue: number; glob: string; changed: boolean }
export const UNREAD = "its `Planned paths:` line can't be read as globs, so it counts as none";

export function sharedWith(planned: readonly string[], covers: readonly Cover[], meets = (a: string, b: string): boolean => overlap('glob', a, b)): { waits_on: string; why: string } | undefined {
  for (const path of planned) {
    const cover = covers.find((c) => meets(path, c.glob));
    if (cover) return { waits_on: `#${cover.issue}, which covers ${path}`, why: `#${cover.issue} ${cover.changed ? 'changed' : 'plans'} ${cover.glob}, and this issue plans ${path}` };
  }
  return undefined;
}
