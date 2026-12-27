import { test } from 'node:test';
import { kitPasses } from './kit.mjs';

test('#1895.17c1d596 the canvas kit passes effects', () => kitPasses('effects'));
