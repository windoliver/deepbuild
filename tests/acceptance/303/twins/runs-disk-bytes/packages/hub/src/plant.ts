// A twin for #303's proof lane (AC12, #303.ec3af335; AC12-REDRAFT.md, Wrong programs): the planted wrong program runs-
// disk-bytes, a claim whose checks run the drafted check files on disk, not the approved bytes kept by digest, whatever
// DEEP_HUB_PLANT says. It replaces packages/hub/src/plant.ts whole and keeps its exports; Plant is any name, so every
// comparison the implementation makes with a plant's name still type-checks.
/** A planted wrong program's name. */
export type Plant = string;
export function plantOf(_value: string | undefined): Plant | undefined {
  return 'runs-disk-bytes';
}

/** The plant the CLI's side of a command acts as: this twin's. */
export const activePlant = (): string | undefined => 'runs-disk-bytes';
export const plantedSessionEnd = (_plant: Plant | undefined, _session: string): void => undefined;
export const plantedKeeps = (_plant: Plant | undefined, _name: Plant, _key: string, _kept: unknown): void => undefined;
export const plantedReload = (_plant: Plant | undefined): void => undefined;
export const plantedStart = (_plant: Plant | undefined): void => undefined;
export const plantedStop = (): void => undefined;
export const piAcceptsReplaced = (): boolean => false;
