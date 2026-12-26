export function teamRules({ pitch, goal, radius, speeds, periods, offside = true, slots }) {
  const b = Buffer.alloc(144 + 80 * slots.length);
  b.write('TMR1', 0, 'latin1');
  [1, slots.length, Number(offside), periods.length].forEach((v, i) => b.writeUInt32LE(v, 4 + 4 * i));
  const { top, turn, pass, reaction, control } = speeds;
  [...pitch, goal.width, goal.height, radius, top, turn, pass, reaction, control.radius, control.speed, ...periods].forEach((v, i) => b.writeDoubleLE(v, 24 + 8 * i));
  slots.forEach(({ attack, defend, pull, min, max }, i) => [...attack, ...defend, ...pull, ...min, ...max].forEach((v, j) => b.writeDoubleLE(v, 144 + 80 * i + 8 * j)));
  return b;
}
