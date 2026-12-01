import { closeSync, readSync, writeSync } from 'node:fs';
const byte = Buffer.alloc(1);
function line() {
  let text = '';
  while (readSync(0, byte, 0, 1, null)) {
    if (byte[0] === 10) return JSON.parse(text);
    text += byte.toString();
  }
  throw Error('stand-in received EOF before a complete line');
}
const answerTo = ({ world, call, ...members }, answer) => `${JSON.stringify({ ...members, ...answer })}\n`;
const first = line();
if (!first.world) throw Error('expected the canvas world');
writeSync(1, answerTo(first, { ok: true }));
const second = line();
if (!second.call) throw Error('expected the first canvas call');
closeSync(0);
writeSync(1, answerTo(second, { ok: true, reply: { answered: true } }));
process.exit(0);
