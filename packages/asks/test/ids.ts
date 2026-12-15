import { ulid } from '@deepbuild/record/ids';

let serial = 0n;
export const id = (ms: number): string => ulid(ms, (++serial).toString(16).padStart(20, '0'));
export const seq = (ms: number): string => String(BigInt(ms) * 1_000_000n + ++serial);
