import { createRequire } from 'node:module';

const load = createRequire(import.meta.url);
let validator;

function outsideFiles(bytes) {
  const b = Buffer.from(bytes);
  if (b.length < 20 || b.readUInt32LE(0) !== 0x46546c67) return [];
  let json;
  try {
    json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8'));
  } catch {
    return [];
  }
  const found = [];
  for (const kind of ['buffers', 'images']) {
    for (const [i, entry] of (Array.isArray(json?.[kind]) ? json[kind] : []).entries()) {
      if (typeof entry?.uri === 'string' && !/^data:/i.test(entry.uri)) found.push(`the .glb names the outside file ${entry.uri} at /${kind}/${i}/uri`);
    }
  }
  return found;
}

export async function validate(glb) {
  const bytes = new Uint8Array(glb);
  validator ??= load('./vendor/gltf-validator/gltf_validator.dart.js');
  let report;
  try {
    report = await validator.validateBytes(bytes, {
      uri: 'asset.glb',
      format: 'glb',
      maxIssues: 0,
      writeTimestamp: false,
      externalResourceFunction: (uri) => Promise.reject(new Error(`the .glb names the outside file ${uri}`)),
    });
  } catch (error) {
    return { blocked: `the Khronos glTF Validator couldn't read the asset: ${error?.message ?? error}` };
  }
  const messages = Array.isArray(report.issues?.messages) ? report.issues.messages : [];
  const errors = messages.filter((m) => m.severity === 0).map((m) => `${m.code} at ${m.pointer ?? `byte ${m.offset ?? 0}`}: ${m.message}`);
  return {
    found: [...outsideFiles(bytes), ...errors],
    readings: { errors: report.issues?.numErrors ?? errors.length, warnings: report.issues?.numWarnings ?? 0 },
  };
}
