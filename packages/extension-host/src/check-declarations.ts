import { isPlain, texts } from './host-shared.js';
import type { Ext } from './host-types.js';

export function declareCheck(ext: Ext, type: string, declared: unknown): void {
  const reads = (declared as { readings?: unknown } | undefined)?.readings;
  if (reads !== undefined) {
    if (!texts(reads) || (reads as string[]).some((r) => !(ext.manifest.sources ?? []).some((x) => x.name === r))) throw Error(`deep.registerCheck: ${type} declares the readings it reads as sources its manifest lists`);
    ext.checkReads.set(type, [...(reads as string[])]);
  }
  const codes = (declared as { codes?: unknown } | undefined)?.codes;
  if (codes !== undefined) {
    if (!texts(codes) || (codes as string[]).some((c) => !(ext.manifest.codes ?? []).includes(c))) {
      const refusal = `deep.registerCheck: ${type} declares the codes it reports as codes its manifest lists`;
      ext.refusals.push(refusal);
      throw Error(refusal);
    }
    ext.checkCodes.set(type, [...(codes as string[])]);
  }
  const outputs = (declared as { outputs?: unknown } | undefined)?.outputs;
  if (outputs !== undefined) {
    if (!texts(outputs)) throw Error(`deep.registerCheck: ${type} declares the outputs of its job it reads by name`);
    ext.checkOutputs.set(type, [...(outputs as string[])]);
  }
  const params = (declared as { params?: unknown } | undefined)?.params;
  if (params !== undefined) {
    if (!isPlain(params)) {
      const refusal = `deep.registerCheck: ${type} declares its params as one object`;
      ext.refusals.push(refusal);
      throw Error(refusal);
    }
    ext.checkParams.set(type, structuredClone(params));
  }
}

export function outputsRead<T extends object>(spec: T, reads: string[] | undefined): T {
  const outputs = (spec as { outputs?: unknown }).outputs;
  if (!reads || !isPlain(outputs)) return spec;
  return { ...spec, outputs: Object.fromEntries(reads.filter((n) => Object.hasOwn(outputs, n)).map((n) => [n, outputs[n]])) };
}
