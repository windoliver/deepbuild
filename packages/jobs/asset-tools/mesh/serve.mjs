import { Refused } from './gltf.mjs';

export async function serve(kind, run) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const { params, inputs = {} } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const given = Object.fromEntries(Object.entries(inputs).map(([n, v]) => [n, Array.isArray(v) ? v.map((x) => Buffer.from(x, 'base64')) : Buffer.from(v, 'base64')]));
  let answer;
  try {
    const wrote = await run(params, given);
    answer = { outputs: Object.fromEntries(Object.entries(wrote).map(([n, b]) => [n, Buffer.from(b).toString('base64')])) };
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    answer = { refused: `${kind}: ${e.message}` };
  }
  process.stdout.write(`${JSON.stringify(answer)}\n`);
}
