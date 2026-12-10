import { t393, type JsonObject } from '../806/helpers.ts';
import { LINE_X, PANEL } from '../1553/helpers.ts';

export function inkLineBoard(): JsonObject {
  return t393.board('One-point line', PANEL, [t393.rect('line', 'One-point line', [LINE_X, 20, 1, PANEL[1] - 40], 'a1', 'ink')]);
}
