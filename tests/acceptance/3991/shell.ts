import type { Obj } from './helpers.ts';

export const DOC_SIZE: [number, number] = [1280, 720];
export const SHELL_ID = 'game';
export const ROWS = 100;
export const ROW_IDS = Array.from({ length: ROWS }, (_, i) => `slot_${i}`);
export const MODALS = ['inventory', 'item_inspect', 'confirm_drop'] as const;
export const LABELLED: Record<(typeof MODALS)[number], string[]> = {
  inventory: ['inventory_close'],
  item_inspect: ['inspect_close', 'drop_button'],
  confirm_drop: ['drop_toggle', 'confirm_cancel'],
};
export const HUD_CONTROLS = ['bag_button'];

type Box = [number, number, number, number];
interface Button { id: string; label: string; box: Box; control: Obj }
interface ScreenSpec { heading: string; buttons: Button[]; modal?: boolean; back?: string; more?: Obj[]; rows?: Obj }

let order = 0;
const nextOrder = (): string => `a${String(order++).padStart(4, '0')}`;
const text = (id: string, words: string, box: Box, size: number): Obj => ({
  id, kind: 'text@1', name: `Text ${id}`, order: nextOrder(),
  params: { text: words, font: 'body', size, box: { w: box[2], h: box[3] }, autosize: 'none', align: 'center', valign: 'middle', paint: { fill: { role: 'ink' } } },
  at: { pos: [box[0], box[1], 0] },
});
const rect = (id: string, name: string, box: Box): Obj => ({
  id, kind: 'rect@1', name, order: nextOrder(), params: { box, radius: 12, paint: { fill: { role: 'raised' } } },
});
const board = (title: string, items: Obj[]): Obj => ({
  format: 1, profile: 'board', title, description: `${title}, part of the #3991 acceptance tests' fixture game shell.`, seed: 3991, size: DOC_SIZE,
  items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
});
const press = (does?: unknown): Obj => ({ kind: 'press', ...(does === undefined ? {} : { does }) });
const at = (x: number, y: number, w = 300, h = 64): Box => [x, y, w, h];
const labelBox = (b: Box): Box => [b[0] + 20, b[1] + (b[3] - 32) / 2, b[2] - 40, 32];

const LIST_BOX: Box = [340, 140, 600, 432];
const INVENTORY_LIST: Obj = { id: 'inventory_list', kind: 'ui.scroll@1', name: 'Inventory list', params: { box: LIST_BOX, rows: { count: ROWS, height: 48 } } };

const plain = (heading: string): ScreenSpec => ({ heading, buttons: [] });
const SIX = (title: Button[]): Record<string, ScreenSpec> => ({
  title: { heading: 'Fixture Quest', buttons: title },
  settings: plain('Settings'),
  levels: plain('Level select'),
  pause: plain('Paused'),
  game_over: plain('Game over'),
  credits: plain('Credits'),
});

const STACK_SCREENS: Record<string, ScreenSpec> = {
  hud: { heading: 'Field', buttons: [{ id: 'bag_button', label: 'Bag', box: at(40, 40, 240), control: press({ go: 'inventory' }) }] },
  inventory: {
    heading: 'Inventory', modal: true, more: [INVENTORY_LIST],
    buttons: [{ id: 'inventory_close', label: 'Close', box: at(490, 600), control: press('back') }],
    rows: Object.fromEntries(ROW_IDS.map((id, row) => [id, { kind: 'press', item: 'inventory_list', row, does: { go: 'item_inspect' } }])),
  },
  item_inspect: {
    heading: 'Item', modal: true,
    buttons: [
      { id: 'inspect_close', label: 'Close', box: at(490, 260), control: press('back') },
      { id: 'drop_button', label: 'Drop', box: at(490, 344), control: press({ go: 'confirm_drop' }) },
    ],
  },
  confirm_drop: {
    heading: 'Drop it?', modal: true,
    buttons: [
      { id: 'drop_toggle', label: 'Drop for good', box: at(490, 300), control: { kind: 'toggle', does: { set: 'custom.dropped' } } },
      { id: 'confirm_cancel', label: 'Cancel', box: at(490, 384), control: press('back') },
    ],
  },
};

function screen(name: string, s: ScreenSpec): Obj {
  const items: Obj[] = [text(`${name}_heading`, s.heading, [240, 70, 800, 50], 36)];
  for (const m of s.more ?? []) items.push({ ...m, order: nextOrder() });
  for (const b of s.buttons) {
    items.push(rect(b.id, b.label, b.box));
    items.push(text(`${b.id}_label`, b.label, labelBox(b.box), 24));
  }
  return {
    doc: board(`${s.heading} screen`, items),
    controls: { ...(s.rows ?? {}), ...Object.fromEntries(s.buttons.map((b) => [b.id, { ...b.control, item: b.id, text: `${b.id}_label` }])) },
    ...(s.modal ? { modal: true } : {}),
    ...(s.back !== undefined ? { back: s.back } : {}),
  };
}

function shell(title: string, screens: Record<string, ScreenSpec>): Obj {
  order = 0;
  const level = board('Level 1', [rect('l1', 'Level 1 ground', [0, 0, DOC_SIZE[0], DOC_SIZE[1]])]);
  return board(title, [{
    id: SHELL_ID, kind: 'shell@1', name: title, order: nextOrder(),
    params: {
      screens: Object.fromEntries(Object.entries(screens).map(([name, s]) => [name, screen(name, s)])),
      levels: [{ doc: level, name: 'level 1', done: 'l1.done' }],
      unlocked: [0],
      transition: { kind: 'fade', steps: 6 },
      settings: { custom: { dropped: { kind: 'toggle', default: 0 } } },
    },
  }]);
}

export function stackShell(): Obj {
  return shell('Modal stack shell', {
    ...SIX([{ id: 'play_button', label: 'Play', box: at(490, 300), control: press({ go: 'hud' }) }]),
    ...STACK_SCREENS,
  });
}

export function deepShell(): Obj {
  return shell('Nine deep shell', {
    ...SIX([{ id: 'deep_button', label: 'Go deep', box: at(490, 300), control: press({ go: 'deep' }) }]),
    deep: {
      heading: 'Deeper', modal: true,
      buttons: [
        { id: 'deeper', label: 'Deeper', box: at(490, 300), control: press({ go: 'deep' }) },
        { id: 'deep_close', label: 'Close', box: at(490, 384), control: press('back') },
      ],
    },
  });
}

export function trappedShell(): Obj {
  return shell('Trapped shell', {
    ...SIX([{ id: 'play_button', label: 'Play', box: at(490, 300), control: press({ go: 'stuck' }) }]),
    stuck: { heading: 'No way out', modal: true, back: 'none', buttons: [] },
  });
}
