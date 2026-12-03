import { pathToFileURL } from 'node:url';

const [module, root, step, ...rest] = process.argv.slice(2);
const { People } = await import(pathToFileURL(module).href);
const people = new People(root);
const input = async () => {
  let text = '';
  for await (const chunk of process.stdin) text += chunk;
  return JSON.parse(text);
};
const wallClock = () => performance.timeOrigin + performance.now();

if (step === 'invite') {
  const secrets = [];
  for (let i = 0; i < Number(rest[0]); i++) secrets.push(await people.invite(`racer${i}`, 'github.com/acme/shop'));
  process.stdout.write(JSON.stringify(secrets));
} else if (step === 'redeem') {
  const secrets = await input();
  const [startAt, gapMs, key] = [Number(rest[0]), Number(rest[1]), rest[2]];
  const out = [];
  for (let i = 0; i < secrets.length; i++) {
    while (wallClock() < startAt + i * gapMs);
    const got = await people.redeem(secrets[i], key);
    out.push(got && typeof got.token === 'string' ? got.token : null);
  }
  process.stdout.write(JSON.stringify(out));
} else {
  throw Error(`no step ${step}`);
}
