import { stub, throttle } from '../3549/helpers.mjs';

export const BAY_PAIRS = process.platform === 'darwin' ? 1 : 3;

export const bayPair = (box, name, mode = ['hold'], wait = '0.1') => throttle(box, 'bay-pair', ['--wait', wait], stub(box, name, ...mode));
