export type P2 = [number, number];
export interface Slot { home: { attack: P2; defend: P2 }; pull: P2; band: { min: P2; max: P2 } }
export interface Rules {
  pitch: P2; goal: { width: number; height: number }; ball: { radius: number }; per_side: number; offside: boolean; periods: number[]; slots: Slot[];
  speeds: { top: number; turn: number; pass: number; reaction: number; control: { radius: number; speed: number } };
}

const slot = (attack: P2, defend: P2, pull: P2, min: P2, max: P2): Slot => ({ home: { attack, defend }, pull, band: { min, max } });
export const FOUR_THREE_THREE: Slot[] = [
  slot([-40, 0], [-50, 0], [0.1, 0.1], [-52, -10], [-36, 10]),
  slot([-10, -24], [-34, -18], [0.45, 0.3], [-45, -33], [25, 2]),
  slot([-18, -8], [-38, -7], [0.4, 0.25], [-46, -22], [8, 12]),
  slot([-18, 8], [-38, 7], [0.4, 0.25], [-46, -12], [8, 22]),
  slot([-10, 24], [-34, 18], [0.45, 0.3], [-45, -2], [25, 33]),
  slot([2, 0], [-26, 0], [0.5, 0.4], [-40, -20], [22, 20]),
  slot([14, -12], [-20, -12], [0.5, 0.4], [-36, -30], [38, 10]),
  slot([14, 12], [-20, 12], [0.5, 0.4], [-36, -10], [38, 30]),
  slot([30, -26], [-4, -22], [0.55, 0.45], [-30, -38], [60, -4]),
  slot([34, 0], [4, 0], [0.5, 0.35], [-20, -16], [50, 16]),
  slot([30, 26], [-4, 22], [0.55, 0.45], [-30, 4], [60, 38]),
];
export const rulesOf = (perSide = 11): Rules => ({
  pitch: [105, 68], goal: { width: 7.32, height: 2.44 }, ball: { radius: 0.11 }, per_side: perSide, offside: true, periods: [90, 90], slots: FOUR_THREE_THREE.slice(0, perSide),
  speeds: { top: 8, turn: 360, pass: 18, reaction: 0.25, control: { radius: 1, speed: 6 } },
});

const HEAD = 144, SLOT = 80;
export function rulesBytes(r: Rules): Buffer {
  const b = Buffer.alloc(HEAD + SLOT * r.per_side);
  b.write('TMR1', 0, 'latin1');
  [1, r.per_side, Number(r.offside), r.periods.length].forEach((v, i) => b.writeUInt32LE(v, 4 + 4 * i));
  const { top, turn, pass, reaction, control } = r.speeds;
  [...r.pitch, r.goal.width, r.goal.height, r.ball.radius, top, turn, pass, reaction, control.radius, control.speed, ...r.periods].forEach((v, i) => b.writeDoubleLE(v, 24 + 8 * i));
  r.slots.forEach((s, i) => [...s.home.attack, ...s.home.defend, ...s.pull, ...s.band.min, ...s.band.max].forEach((v, j) => b.writeDoubleLE(v, HEAD + SLOT * i + 8 * j)));
  return b;
}
export function readRules(b: Buffer): Rules {
  const f = (at: number): number => b.readDoubleLE(at);
  const pair = (at: number): P2 => [f(at), f(at + 8)];
  const perSide = b.readUInt32LE(8);
  return {
    pitch: pair(24), goal: { width: f(40), height: f(48) }, ball: { radius: f(56) }, per_side: perSide, offside: b.readUInt32LE(12) === 1,
    periods: Array.from({ length: b.readUInt32LE(16) }, (_, i) => f(112 + 8 * i)),
    slots: Array.from({ length: perSide }, (_, i) => HEAD + SLOT * i).map((at) => ({ home: { attack: pair(at), defend: pair(at + 16) }, pull: pair(at + 32), band: { min: pair(at + 48), max: pair(at + 64) } })),
    speeds: { top: f(64), turn: f(72), pass: f(80), reaction: f(88), control: { radius: f(96), speed: f(104) } },
  };
}
