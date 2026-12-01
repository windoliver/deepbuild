import type { JsonObject, Pt } from '../542/helpers.ts';

export interface Place { id: number; en: string; zh: string; aliases: string[]; eras?: [string, string, string, string] }

export const PLACES: readonly Place[] = [
  { id: 1, en: 'Beijing', zh: '北京', aliases: ['Peking', 'Dadu', '北平'] },
  { id: 2, en: 'Shanghai', zh: '上海', aliases: [] },
  { id: 3, en: 'Guangzhou', zh: '广州', aliases: ['Canton'] },
  { id: 4, en: 'Shenzhen', zh: '深圳', aliases: [] },
  { id: 5, en: 'Changsha', zh: '长沙', aliases: ['Tanzhou', '潭州'] },
  { id: 6, en: 'Xi\'an', zh: '西安', aliases: ['Chang\'an', '长安'], eras: ['Chang\'an', 'Chang\'an', 'Xi\'an', 'Xi\'an'] },
  { id: 7, en: 'Nanjing', zh: '南京', aliases: ['Nanking', 'Jinling', '金陵'] },
  { id: 8, en: 'Hangzhou', zh: '杭州', aliases: ['Lin\'an', '临安'] },
  { id: 9, en: 'Nanchang', zh: '南昌', aliases: ['Hongzhou', '洪州'] },
  { id: 10, en: 'Wuhan', zh: '武汉', aliases: ['Hankou', '汉口'] },
  { id: 11, en: 'Chengdu', zh: '成都', aliases: ['Yizhou', '益州'] },
  { id: 12, en: 'Chongqing', zh: '重庆', aliases: ['Chungking', '渝州'] },
  { id: 13, en: 'Yichang', zh: '宜昌', aliases: ['Yiling', '夷陵'] },
  { id: 14, en: 'Kaifeng', zh: '开封', aliases: ['Bianliang', '汴梁'] },
  { id: 15, en: 'Luoyang', zh: '洛阳', aliases: ['Luoyi', '洛邑'] },
  { id: 16, en: 'Suzhou', zh: '苏州', aliases: ['Gusu', '姑苏'] },
  { id: 17, en: 'Tianjin', zh: '天津', aliases: ['Tientsin'] },
  { id: 18, en: 'Harbin', zh: '哈尔滨', aliases: [] },
  { id: 19, en: 'Shenyang', zh: '沈阳', aliases: ['Mukden', '奉天'] },
  { id: 20, en: 'Kunming', zh: '昆明', aliases: [] },
  { id: 21, en: 'Guilin', zh: '桂林', aliases: [] },
  { id: 22, en: 'Lhasa', zh: '拉萨', aliases: [] },
  { id: 23, en: 'Ürümqi', zh: '乌鲁木齐', aliases: ['Dihua', '迪化'] },
  { id: 24, en: 'Lanzhou', zh: '兰州', aliases: [] },
  { id: 25, en: 'Dunhuang', zh: '敦煌', aliases: ['Shazhou', '沙州'] },
  { id: 26, en: 'Quanzhou', zh: '泉州', aliases: ['Zayton'] },
  { id: 27, en: 'Xiamen', zh: '厦门', aliases: ['Amoy'] },
  { id: 28, en: 'Fuzhou', zh: '福州', aliases: ['Foochow'] },
  { id: 29, en: 'Qingdao', zh: '青岛', aliases: ['Tsingtao'] },
  { id: 30, en: 'Datong', zh: '大同', aliases: ['Pingcheng', '平城'] },
];
export const PERIODS = ['Han', 'Tang', 'Ming', 'Today'] as const;

export const QUERY = 'chang';
export const TYPED = [...QUERY].map((_, k) => QUERY.slice(0, k + 1));
export const RANKED_FOR_CHANG = [5, 6, 9, 13];
export const PICKED = RANKED_FOR_CHANG[1]!;

export const FIND = 'find';
export const PLACE = 'place';
export const FLY = 'fly';
export const PAGE: [number, number] = [1040, 420];
export const CAMERA_TARGET: Pt = [PAGE[0] / 2, PAGE[1] / 2];
export const VIEW_WIDTH = 1040;
export const RESULT_X = 28;
export const RESULT_SIZE = 14;
export const RESULT_BASELINES: [number, number] = [44, 226];
export const CARD_X = 344;
export const CARD_SIZE = 13;
export const CARD_BASELINES: [number, number] = [44, 122];

export const aliasesText = (p: Place): string => p.aliases.join('; ');
const latin = (names: string[]): string[] => names.filter((n) => !/\p{Script=Han}/u.test(n));
export const resultLabel = (p: Place): string => [p.en, ...latin(p.aliases)].join('  ·  ');
export const cardLine = (p: Place, period: number): string => `${PERIODS[period]}  ·  ${p.eras?.[period] ?? p.en}`;
export const resultBaseline = (rank: number): number => RESULT_BASELINES[0] + ((RESULT_BASELINES[1] - RESULT_BASELINES[0]) * (rank - 1)) / 7;
export const pointOnResult = (rank: number): Pt => [RESULT_X + 2 * RESULT_SIZE, resultBaseline(rank) - 0.4 * RESULT_SIZE];

function i32Column(values: number[]): JsonObject {
  const b = Buffer.alloc(4 * values.length);
  values.forEach((v, i) => b.writeInt32LE(v, 4 * i));
  return { dtype: 'i32', len: values.length, data: b.toString('base64') };
}
const strColumn = (values: string[]): JsonObject => ({ dtype: 'str', len: values.length, data: values });
const scale = (id: string, order: string, domain: [number, number], range: [number, number]): JsonObject =>
  ({ id, kind: 'scale@1', name: `Scale ${id}`, order, params: { type: 'linear', domain, range, nice: false } });
const panel = (id: string, name: string, order: string, box: [number, number, number, number]): JsonObject =>
  ({ id, kind: 'rect@1', name, role: 'decoration', order, params: { box, paint: { fill: { role: 'ground' }, stroke: { role: 'muted', width: 1 } } } });

export function resultsSet(): JsonObject {
  return {
    id: 'results', kind: 'marks@1', name: 'Places matching the find box', order: 'b1',
    params: {
      mark: 'text', n: PLACES.length, key: 'id',
      columns: {
        id: i32Column(PLACES.map((p) => p.id)),
        name_zh: strColumn(PLACES.map((p) => p.zh)),
        name_en: strColumn(PLACES.map((p) => p.en)),
        aliases: strColumn(PLACES.map(aliasesText)),
        label: strColumn(PLACES.map(resultLabel)),
      },
      transforms: [{ match: { query: FIND, in: ['name_en', 'name_zh', 'aliases'], mode: 'contains', fold: 'fold@1' } }],
      encode: { x: RESULT_X, y: { column: 'rank', scale: 'result_y' }, text: { column: 'label' }, size: RESULT_SIZE },
      paint: { fill: { role: 'ink' } },
    },
  };
}

export function cardSet(): JsonObject {
  const rows = PLACES.flatMap((p) => PERIODS.map((_, k) => ({ place: p.id, period: k + 1, line: cardLine(p, k) })));
  return {
    id: 'card_rows', kind: 'marks@1', name: 'The picked place in each period', order: 'b2',
    params: {
      mark: 'text', n: rows.length, key: 'row',
      columns: {
        row: i32Column(rows.map((_, i) => i + 1)),
        place: i32Column(rows.map((r) => r.place)),
        period: i32Column(rows.map((r) => r.period)),
        line: strColumn(rows.map((r) => r.line)),
      },
      transforms: [{ match: { query: PLACE, in: ['place'], mode: 'exact', empty: 'none' } }],
      encode: { x: CARD_X, y: { column: 'period', scale: 'card_y' }, text: { column: 'line' }, size: CARD_SIZE },
      paint: { fill: { role: 'ink' } },
    },
  };
}

export const findControls = (): JsonObject => ({
  [FIND]: { kind: 'text', class: 'document', label: 'Find a place', role: 'textbox', text: { max_bytes: 64, lines: 'one' } },
  [FLY]: { kind: 'press', class: 'viewer', label: 'Fly to the picked place', role: 'button', verb: 'camera.goto', goto: { to: PLACE, ease: 0.4 } },
  [PLACE]: { kind: 'press', class: 'document', verb: 'pick', label: 'Place', role: 'listbox', rows: ['results'] },
});

export function findPiece(id: string, sets: JsonObject[] = [resultsSet(), cardSet()], controls: JsonObject = findControls()): JsonObject {
  const items: JsonObject[] = [
    { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [CAMERA_TARGET[0], CAMERA_TARGET[1], 0], view_width: VIEW_WIDTH } },
    scale('result_y', 'a1', [1, 8], RESULT_BASELINES),
    scale('card_y', 'a2', [1, 4], CARD_BASELINES),
    panel('list', 'Results', 'a3', [16, 16, 300, 236]),
    panel('card', 'Card', 'a4', [332, 16, 188, 124]),
    ...sets,
  ];
  return {
    format: 1, id, profile: 'figure', title: `#900 ${id}`, description: `The #900 acceptance tests' document ${id}: a find box over 30 places, its results and the picked place's card.`,
    size: PAGE, seed: 900, camera: 'cam', transport: { span: '6s', frame_rate: [60, 1] }, requires: { modules: { input: '^1', data: '^1', marks2d: '^1' } },
    controls, items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
  };
}
