export type Obj = { [key: string]: any };
type Box = [number, number, number, number];

export const DOC_SIZE: [number, number] = [1280, 720];
export const SHELL_ID = 'game';
export const TRANSITION = 6;
const ulid = (n: number): string => `01JB6031${String(n).padStart(18, '0')}`;
export const DOC = ulid(1);

export type Move = { activate: string } | { back: true };
export const MOVES: Move[] = [
  { activate: 'deep_button' }, { activate: 'deeper' }, { back: true }, { back: true }, { activate: 'credits_button' }, { back: true },
];
export const OPENER = 'deep_button';

interface Button { label: string; box: Box; control: Obj }
interface Screen { heading: string; buttons: Record<string, Button>; focus?: string[]; modal?: boolean }

const at = (x: number, y: number, w = 300, h = 64): Box => [x, y, w, h];
const press = (does: unknown): Obj => ({ kind: 'press', does });
const SCREENS: Record<string, Screen> = {
  title: {
    heading: 'Order Quest',
    buttons: {
      settings_button: { label: 'Settings', box: at(490, 220), control: press({ go: 'settings' }) },
      credits_button: { label: 'Credits', box: at(490, 304), control: press({ go: 'credits' }) },
      deep_button: { label: 'Go deep', box: at(490, 388), control: press({ go: 'deep' }) },
    },
    focus: ['settings_button', 'credits_button', 'deep_button'],
  },
  settings: { heading: 'Settings', buttons: { settings_back: { label: 'Back', box: at(490, 300), control: press('back') } } },
  levels: { heading: 'Level select', buttons: {} },
  pause: { heading: 'Paused', buttons: {} },
  game_over: { heading: 'Game over', buttons: {} },
  credits: { heading: 'Credits', buttons: {} },
  deep: {
    heading: 'Deeper', modal: true,
    buttons: {
      deeper: { label: 'Deeper', box: at(490, 300), control: press({ go: 'deep' }) },
      deep_close: { label: 'Close', box: at(490, 384), control: press('back') },
    },
    focus: ['deeper', 'deep_close'],
  },
};

const board = (title: string, items: Obj[]): Obj => ({
  format: 1, profile: 'board', title, description: `${title}, part of the #6031 acceptance tests' fixture game shell.`, seed: 6031, size: DOC_SIZE,
  items: Object.fromEntries(items.map((item, i) => [String(item['id']), { ...item, order: `a${String(i).padStart(4, '0')}` }])),
});
const text = (id: string, words: string, [x, y, w, h]: Box, size: number): Obj => ({
  id, kind: 'text@1', name: `Text ${id}`, at: { pos: [x, y, 0] },
  params: { text: words, font: 'body', size, box: { w, h }, autosize: 'none', align: 'center', valign: 'middle', paint: { fill: { role: 'ink' } } },
});
const rect = (id: string, name: string, box: Box): Obj => ({ id, kind: 'rect@1', name, params: { box, radius: 12, paint: { fill: { role: 'raised' } } } });

const screenDoc = (name: string, s: Screen): Obj => board(`${s.heading} screen`, [
  text(`${name}_heading`, s.heading, [240, 80, 800, 60], 40),
  ...Object.entries(s.buttons).flatMap(([id, { label, box: [x, y, w, h] }]) => [rect(id, label, [x, y, w, h]), text(`${id}_label`, label, [x + 20, y + (h - 32) / 2, w - 40, 32], 24)]),
]);

function shellOf(id: string, orderControls: (ids: string[]) => string[]): Obj {
  const screens = Object.fromEntries(Object.entries(SCREENS).map(([name, s]) => [name, {
    doc: screenDoc(name, s),
    controls: Object.fromEntries(orderControls(Object.keys(s.buttons)).map((cid) => [cid, { ...s.buttons[cid]!.control, item: cid, text: `${cid}_label` }])),
    ...(s.focus ? { focus: s.focus } : {}),
    ...(s.modal ? { modal: true } : {}),
  }]));
  const level = board('Level 1', [rect('l1', 'Level 1 ground', [0, 0, DOC_SIZE[0], DOC_SIZE[1]])]);
  return {
    ...board('Order Quest', [{
      id: SHELL_ID, kind: 'shell@1', name: 'Order Quest shell',
      params: { screens, levels: [{ doc: level, name: 'level 1', done: 'l1.done' }], unlocked: [0], transition: { kind: 'fade', steps: TRANSITION } },
    }]),
    id,
  };
}

export const asWrittenShell = (): Obj => shellOf(DOC, (ids) => ids);
export const reorderedShell = (): Obj => shellOf(DOC, (ids) => [...ids].reverse());

