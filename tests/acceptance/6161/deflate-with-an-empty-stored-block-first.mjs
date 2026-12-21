import { createRequire, syncBuiltinESMExports } from 'node:module';

const zlib = createRequire(import.meta.url)('node:zlib');
const emptyStoredBlock = Buffer.from([0x00, 0x00, 0x00, 0xff, 0xff]);
const { deflateSync, deflateRawSync } = zlib;

zlib.deflateSync = (data, options) => {
  const stream = deflateSync(data, options);
  return Buffer.concat([stream.subarray(0, 2), emptyStoredBlock, stream.subarray(2)]);
};
zlib.deflateRawSync = (data, options) => Buffer.concat([emptyStoredBlock, deflateRawSync(data, options)]);
syncBuiltinESMExports();
