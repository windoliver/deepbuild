import type { JsonObject, Pt } from '../542/helpers.ts';

export const PAGE: [number, number] = [960, 600];
export const VIEW_WIDTH = 1500;
export const FIND = 'find';
export const CHOOSE = 'choose';
export const XIAN = 2;
export const XIAN_RANK = 5;

type Place = [id: number, nameEn: string, nameZh: string, aliases: string];
const PLACES: readonly Place[] = [
  [1, 'Beijing', '北京', 'Peking · 北平'],
  [2, 'Xi\'an', '西安', 'Chang\'an · 长安'],
  [3, 'Changsha', '长沙', ''],
  [4, 'Shanghai', '上海', ''],
  [5, 'Guangzhou', '广州', 'Canton'],
  [6, 'Nanjing', '南京', 'Jinling · 金陵'],
  [7, 'Changchun', '长春', ''],
  [8, 'Hangzhou', '杭州', 'Lin\'an · 临安'],
  [9, 'Nanchang', '南昌', ''],
  [10, 'Chengdu', '成都', ''],
  [11, 'Wuhan', '武汉', ''],
  [12, 'Changzhou', '常州', ''],
  [13, 'Luoyang', '洛阳', ''],
  [14, 'Kaifeng', '开封', 'Bianjing · 汴京'],
  [15, 'Suzhou', '苏州', ''],
  [16, 'Chongqing', '重庆', ''],
  [17, 'Tianjin', '天津', ''],
  [18, 'Shenyang', '沈阳', 'Mukden · 盛京'],
  [19, 'Changde', '常德', ''],
  [20, 'Kunming', '昆明', ''],
  [21, 'Harbin', '哈尔滨', ''],
  [22, 'Qingdao', '青岛', ''],
  [23, 'Xiamen', '厦门', 'Amoy'],
  [24, 'Yichang', '宜昌', ''],
  [25, 'Lanzhou', '兰州', ''],
  [26, 'Dunhuang', '敦煌', ''],
  [27, 'Lhasa', '拉萨', ''],
  [28, 'Ürümqi', '乌鲁木齐', 'Urumqi'],
  [29, 'Guilin', '桂林', ''],
  [30, 'Fuzhou', '福州', ''],
];
const PERIODS = ['Han, 206 BC – AD 220', 'Tang, 618–907', 'Ming, 1368–1644', 'Today'] as const;
const XIAN_NAMES = ['Chang\'an', 'Chang\'an', 'Xi\'an', 'Xi\'an'] as const;

const ROW_TOP = 72;
const ROW_PITCH = 40;
const ROW_HEIGHT = 32;
const ROW_LEFT = 32;
const ROW_RIGHT = 464;
const CARD: [number, number, number, number] = [496, 392, 448, 192];
const CARD_ROW_TOP = 404;
const CARD_ROW_PITCH = 44;

export const resultCentre = (rank: number): Pt => [(ROW_LEFT + ROW_RIGHT) / 2, ROW_TOP + ROW_PITCH * (rank - 1) + ROW_HEIGHT / 2];

const strings = (values: readonly string[]): JsonObject => ({ dtype: 'str', len: values.length, data: [...values] });
function numbers(dtype: 'i32' | 'f32', values: readonly number[]): JsonObject {
  const bytes = Buffer.alloc(4 * values.length);
  values.forEach((v, i) => (dtype === 'i32' ? bytes.writeInt32LE(v, 4 * i) : bytes.writeFloatLE(v, 4 * i)));
  return { dtype, len: values.length, data: bytes.toString('base64') };
}
const rankScale = (id: string, order: string, first: number): JsonObject =>
  ({ id, kind: 'scale@1', name: `Rank to ${id}`, order, params: { type: 'linear', domain: [1, 2], range: [first, first + ROW_PITCH], nice: false } });
const panel = (id: string, order: string, box: readonly number[]): JsonObject =>
  ({ id, kind: 'rect@1', name: id, role: 'part', order, params: { box: [...box], paint: { fill: { role: 'muted' } } } });

const latinAliases = (aliases: string): string[] => aliases.split(' · ').filter((a) => a !== '' && !/\p{Script=Han}/u.test(a));
const labelOf = ([, en, , aliases]: Place): string => (latinAliases(aliases).length ? `${en} (${latinAliases(aliases).join(', ')})` : en);
const cardLine = ([id, en]: Place, k: number): string => `${id === XIAN ? XIAN_NAMES[k] : en} · ${PERIODS[k]}`;

function results(): JsonObject {
  return {
    id: 'results', kind: 'marks@1', name: 'Results', order: 'a3',
    params: {
      mark: 'rect', n: PLACES.length, key: 'id',
      columns: {
        id: numbers('i32', PLACES.map((p) => p[0])),
        name_en: strings(PLACES.map((p) => p[1])),
        name_zh: strings(PLACES.map((p) => p[2])),
        aliases: strings(PLACES.map((p) => p[3])),
        label: strings(PLACES.map(labelOf)),
      },
      transforms: [{ match: { query: FIND, in: ['name_en', 'name_zh', 'aliases'], mode: 'contains', into: 'rank' } }],
      encode: { x: ROW_LEFT, x2: ROW_RIGHT, y: { column: 'rank', scale: 'row_top' }, y2: { column: 'rank', scale: 'row_bottom' } },
      paint: { fill: { role: 'ground' } },
    },
  };
}

function labels(): JsonObject {
  return {
    id: 'labels', kind: 'marks@1', name: 'Result names', order: 'a4',
    params: {
      mark: 'text', rows_of: 'results',
      encode: { x: ROW_LEFT + 12, y: { column: 'rank', scale: 'label_top' }, text: { column: 'label' }, size: 18 },
      paint: { fill: { role: 'ink' } },
    },
  };
}

function card(): JsonObject {
  const rows = PLACES.flatMap((p) => PERIODS.map((_, k) => ({ place: p[0], y: CARD_ROW_TOP + CARD_ROW_PITCH * k, text: cardLine(p, k) })));
  return {
    id: 'card', kind: 'marks@1', name: 'Card', order: 'a5',
    params: {
      mark: 'text', n: rows.length, key: 'id',
      columns: {
        id: numbers('i32', rows.map((_, i) => i + 1)),
        place: numbers('i32', rows.map((r) => r.place)),
        y: numbers('f32', rows.map((r) => r.y)),
        text: strings(rows.map((r) => r.text)),
      },
      transforms: [{ match: { query: CHOOSE, in: ['place'], mode: 'exact' } }],
      encode: { x: CARD[0] + 16, y: { column: 'y' }, text: { column: 'text' }, size: 18 },
      paint: { fill: { role: 'ink' } },
    },
  };
}

export function findDoc(): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: VIEW_WIDTH } },
    panel('results_panel', 'a1', [16, 56, 464, 344]),
    panel('card_panel', 'a2', CARD),
    results(),
    labels(),
    card(),
    rankScale('row_top', 's0', ROW_TOP),
    rankScale('row_bottom', 's1', ROW_TOP + ROW_HEIGHT),
    rankScale('label_top', 's2', ROW_TOP + 6),
  ];
  return {
    format: 1, id: 'find-a-place', profile: 'figure', title: 'Find a place', description: 'Thirty places, a find box ranking them by a typed query, and a card listing the picked place\'s periods.',
    size: PAGE, seed: 900, camera: 'cam', transport: { span: '10s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', data: '^1' } },
    controls: {
      [FIND]: { kind: 'text', class: 'document', label: 'Find a place', role: 'textbox', text: { max_bytes: 64, lines: 'one' } },
      [CHOOSE]: { kind: 'press', class: 'document', verb: 'pick', label: 'Results', role: 'listbox', rows: ['results'] },
      fly: { kind: 'press', class: 'viewer', verb: 'camera.goto', label: 'Fly to the picked place', role: 'button', goto: { to: CHOOSE, ease: 0.4 } },
    },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
  };
}
