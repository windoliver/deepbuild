import { caller, compiled } from './logic.mjs';

const call = caller(compiled());
let opened;
process.on('message', (ask) => {
  if (opened === undefined) { opened = call(ask); return; }
  process.send(opened.ok ? call({ call: 'episodes', ...ask }) : opened);
});
