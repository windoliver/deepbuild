import type { JsonObject } from './helpers.ts';

export const SEED = 900;
export const PAGE: [number, number] = [960, 600];
export const RECT: [number, number, number, number] = [0, 0, 480, 300];
export const QUERY = 'q';
export const PICK = 'pick';
export const GOTO = 'jump';
export const EASE_S = 0.4;
export const DEFAULT_TOP = 16;

const LICENSE: JsonObject = { id: 'CC0-1.0', terms: 'Public domain dedication.', shareable: true, credit: 'Test fixture made by the #900 acceptance tests.' };

export interface Place { name_en: string; name_zh: string; aliases: string }
export const PLACES: Place[] = [
  { name_en: "Xi'an", name_zh: '西安', aliases: "Chang'an 长安" },
  { name_en: 'Nanchang', name_zh: '南昌', aliases: '' },
  { name_en: 'Changzhou', name_zh: '常州', aliases: '' },
  { name_en: 'Beijing', name_zh: '北京', aliases: 'Peking' },
  { name_en: 'Changsha', name_zh: '长沙', aliases: '' },
  { name_en: 'Wuhan', name_zh: '武汉', aliases: 'Wuchang Hankou' },
  { name_en: 'Shanghai', name_zh: '上海', aliases: '' },
  { name_en: 'Changde', name_zh: '常德', aliases: '' },
  { name_en: 'Yichang', name_zh: '宜昌', aliases: '' },
  { name_en: 'Guangzhou', name_zh: '广州', aliases: 'Canton' },
  { name_en: 'Changchun', name_zh: '长春', aliases: '' },
  { name_en: 'Nanjing', name_zh: '南京', aliases: 'Nanking' },
  { name_en: 'Chengdu', name_zh: '成都', aliases: '' },
  { name_en: 'Chongqing', name_zh: '重庆', aliases: '' },
  { name_en: 'Hangzhou', name_zh: '杭州', aliases: '' },
  { name_en: 'Suzhou', name_zh: '苏州', aliases: '' },
  { name_en: 'Tianjin', name_zh: '天津', aliases: '' },
  { name_en: 'Shenyang', name_zh: '沈阳', aliases: 'Mukden' },
  { name_en: 'Harbin', name_zh: '哈尔滨', aliases: '' },
  { name_en: 'Qingdao', name_zh: '青岛', aliases: 'Tsingtao' },
  { name_en: 'Dalian', name_zh: '大连', aliases: '' },
  { name_en: 'Kunming', name_zh: '昆明', aliases: '' },
  { name_en: 'Lhasa', name_zh: '拉萨', aliases: '' },
  { name_en: 'Ürümqi', name_zh: '乌鲁木齐', aliases: 'Urumqi' },
  { name_en: 'Lanzhou', name_zh: '兰州', aliases: '' },
  { name_en: 'Chancheng', name_zh: '禅城', aliases: '' },
  { name_en: 'Fuzhou', name_zh: '福州', aliases: '' },
  { name_en: 'Xiamen', name_zh: '厦门', aliases: 'Amoy' },
  { name_en: 'Chaozhou', name_zh: '潮州', aliases: '' },
  { name_en: 'Zhengzhou', name_zh: '郑州', aliases: '' },
];

export const keyOfRow = (i: number): number => 1000 + ((11 * i) % 30);
export const positionOfRow = (i: number): [number, number] => [60 + 140 * (i % 6), 60 + 90 * Math.floor(i / 6)];
export const rowNamed = (name: string): number => {
  const i = PLACES.findIndex((p) => p.name_en === name);
  if (i < 0) throw Error(`no fixture place is named ${name}`);
  return i;
};
export const keyNamed = (name: string): number => keyOfRow(rowNamed(name));
export const keysNamed = (names: readonly string[]): number[] => names.map(keyNamed);
export const nameOfKey = (key: number): string => PLACES.find((_, i) => keyOfRow(i) === key)?.name_en ?? `key ${key}`;

export const XIAN_QUERIES = ['changan', "Chang'an", 'ＣＨＡＮＧ\'ＡＮ', '长安'] as const;
export const XIAN_RANKED = ["Xi'an"] as const;

export const CHANG = 'chang';
export const PREFIX_CHANG = ['Changzhou', 'Changsha', 'Changde', 'Changchun', "Xi'an"] as const;
export const CONTAINS_ONLY_CHANG = ['Nanchang', 'Yichang', 'Wuhan'] as const;
export const CONTAINS_CHANG = [...PREFIX_CHANG, ...CONTAINS_ONLY_CHANG] as const;
export const TOP3_PREFIX_CHANG = ['Changzhou', 'Changsha', 'Changde'] as const;
export const PREFIX_CHANG_BY_NAME = ['Changchun', 'Changde', 'Changsha', 'Changzhou', "Xi'an"] as const;

export const TYPED: readonly { query: string; step: number; ranked: readonly string[] }[] = [
  { query: 'c', step: 30, ranked: ['Changzhou', 'Changsha', 'Changde', 'Changchun', 'Chengdu', 'Chongqing', 'Chancheng', 'Chaozhou', "Xi'an", 'Guangzhou', 'Nanchang', 'Yichang', 'Wuhan'] },
  { query: 'ch', step: 60, ranked: ['Changzhou', 'Changsha', 'Changde', 'Changchun', 'Chengdu', 'Chongqing', 'Chancheng', 'Chaozhou', "Xi'an", 'Nanchang', 'Yichang', 'Wuhan'] },
  { query: 'cha', step: 90, ranked: ['Changzhou', 'Changsha', 'Changde', 'Changchun', 'Chancheng', 'Chaozhou', "Xi'an", 'Nanchang', 'Yichang', 'Wuhan'] },
  { query: 'chan', step: 120, ranked: ['Changzhou', 'Changsha', 'Changde', 'Changchun', 'Chancheng', "Xi'an", 'Nanchang', 'Yichang', 'Wuhan'] },
  { query: 'chang', step: 150, ranked: [...CONTAINS_CHANG] },
];

export const SECOND_RESULT = CONTAINS_CHANG[1];

export const PERIODS = [1990, 2000, 2010, 2020] as const;
export const cardKey = (row: number, period: number): number => 20_000 + 4 * row + period;
export const cardKeysOfRow = (row: number): number[] => PERIODS.map((_, j) => cardKey(row, j));

export const ECHO = 'echo';

export function i32Column(values: readonly number[]): JsonObject {
  const b = Buffer.alloc(4 * values.length);
  values.forEach((v, i) => b.writeInt32LE(v, 4 * i));
  return { dtype: 'i32', len: values.length, data: b.toString('base64') };
}
export function f32Column(values: readonly number[]): JsonObject {
  const b = Buffer.alloc(4 * values.length);
  values.forEach((v, i) => b.writeFloatLE(v, 4 * i));
  return { dtype: 'f32', len: values.length, data: b.toString('base64') };
}
export const strColumn = (values: readonly string[]): JsonObject => ({ dtype: 'str', len: values.length, data: [...values] });

export type Mode = 'exact' | 'prefix' | 'contains';
export interface MatchSpec { query?: string; mode?: Mode; top?: number; empty?: 'all' | 'none' }
export const matchOf = (m: MatchSpec, inColumns: string[]): JsonObject => ({
  match: { query: m.query ?? QUERY, in: inColumns, mode: m.mode ?? 'contains', fold: 'fold@1', top: m.top ?? DEFAULT_TOP, empty: m.empty ?? 'none', into: 'rank' },
});
export const PLACE_COLUMNS = ['name_en', 'name_zh', 'aliases'];

export interface PlaceRows { names: Place[]; positions: [number, number][]; keys: number[] }
export const fixturePlaces = (): PlaceRows => ({ names: PLACES, positions: PLACES.map((_, i) => positionOfRow(i)), keys: PLACES.map((_, i) => keyOfRow(i)) });

export function placesSet(rows: PlaceRows, m: MatchSpec): JsonObject {
  return {
    id: 'places', kind: 'marks@1', name: 'Places', order: 'a2',
    params: {
      mark: 'point', n: rows.names.length, key: 'id',
      columns: {
        id: i32Column(rows.keys),
        x: f32Column(rows.positions.map((p) => p[0])),
        y: f32Column(rows.positions.map((p) => p[1])),
        name_en: strColumn(rows.names.map((p) => p.name_en)),
        name_zh: strColumn(rows.names.map((p) => p.name_zh)),
        aliases: strColumn(rows.names.map((p) => p.aliases)),
      },
      transforms: [matchOf(m, PLACE_COLUMNS)],
      encode: { x: { column: 'x' }, y: { column: 'y' }, size: 16 },
      paint: { fill: { role: 'accent' } },
    },
  };
}

export function cardSet(): JsonObject {
  const rows: number[] = []; const place: number[] = []; const period: number[] = []; const xs: number[] = []; const ys: number[] = []; const label: string[] = [];
  PLACES.forEach((p, i) => PERIODS.forEach((year, j) => {
    rows.push(cardKey(i, j)); place.push(keyOfRow(i)); period.push(year); xs.push(40); ys.push(480 + 28 * j); label.push(`${p.name_en} ${year}`);
  }));
  return {
    id: 'card', kind: 'marks@1', name: 'Card', order: 'a3',
    params: {
      mark: 'text', n: rows.length, key: 'row',
      columns: { row: i32Column(rows), place: i32Column(place), period: i32Column(period), x: f32Column(xs), y: f32Column(ys), label: strColumn(label) },
      transforms: [{ match: { query: PICK, in: ['place'], mode: 'exact', fold: 'fold@1', top: 8, empty: 'none', into: 'rank' } }],
      encode: { x: { column: 'x' }, y: { column: 'y' }, text: { column: 'label' }, size: 16 },
      paint: { fill: { role: 'ink' } },
    },
  };
}

export function listParts(): JsonObject[] {
  return [
    { id: 'slots', kind: 'scale@1', name: 'Result slots', order: 'a4', params: { domain: [1, DEFAULT_TOP], range: [40, 40 + 26 * (DEFAULT_TOP - 1)], nice: false } },
    {
      id: 'list', kind: 'marks@1', name: 'Results', order: 'a5',
      params: { mark: 'text', rows_of: 'places', encode: { x: 820, y: { column: 'rank', scale: 'slots' }, text: { column: 'name_en' }, size: 16 }, paint: { fill: { role: 'ink' } } },
    },
    {
      id: 'labels', kind: 'marks@1', name: 'Labels', order: 'a6',
      params: { mark: 'text', rows_of: 'places', encode: { x: { column: 'x' }, y: { column: 'y' }, text: { column: 'name_en' }, size: 14 }, paint: { fill: { role: 'muted' } } },
    },
  ];
}

export const queryControl = (): JsonObject => ({ kind: 'text', class: 'document', label: 'Find a place', role: 'textbox', text: { max_bytes: 64, lines: 'one' } });
export const idleControl = (): JsonObject => ({ kind: 'text', class: 'document', label: 'Unused query', role: 'textbox', text: { max_bytes: 64, lines: 'one' } });
export const pickControl = (): JsonObject => ({ kind: 'press', class: 'document', verb: 'pick', label: 'Place', role: 'grid', rows: ['places'] });
export const gotoControl = (): JsonObject => ({ class: 'viewer', role: 'button', verb: 'camera.goto', label: 'Go to the picked place', goto: { to: PICK, ease: EASE_S } });

export interface LogicPart { sha: string; writes: JsonObject; reads: string[] }
export interface DocParts { match?: MatchSpec; rows?: PlaceRows; card?: boolean; list?: boolean; logic?: LogicPart; extraControls?: JsonObject; span?: string }

export function findDoc(id: string, o: DocParts = {}): JsonObject {
  const camera: JsonObject = { id: 'cam', kind: 'camera@1', name: 'Camera', order: 'a0', params: { projection: 'orthographic', target: [PAGE[0] / 2, PAGE[1] / 2, 0], view_width: PAGE[0] } };
  const items: JsonObject[] = [camera, placesSet(o.rows ?? fixturePlaces(), o.match ?? {})];
  if (o.card !== false) items.push(cardSet());
  if (o.list) items.push(...listParts());
  if (o.logic) items.push({ id: ECHO, kind: 'logic@1', name: 'Echo', order: 'a9', params: { program: o.logic.sha, step_rate: 60, reads: o.logic.reads, writes: o.logic.writes } });
  return {
    format: 1, id, profile: 'figure', title: `#900 ${id}`, description: `The #900 acceptance tests' document ${id}: places found by a typed query.`, size: PAGE, seed: SEED, camera: 'cam',
    transport: { span: o.span ?? '6s', frame_rate: [60, 1] },
    requires: { modules: { input: '^1', ...(o.logic ? { logic: '^1' } : {}) } },
    controls: { [QUERY]: queryControl(), [PICK]: pickControl(), [GOTO]: gotoControl(), ...(o.extraControls ?? {}) },
    items: Object.fromEntries(items.map((i) => [String(i['id']), i])),
    ...(o.logic ? { assets: { echo_program: { sha256: o.logic.sha, license: LICENSE } } } : {}),
  };
}

const SYLLABLES = ['an', 'bei', 'chang', 'du', 'feng', 'gu', 'hai', 'jing', 'kang', 'lin', 'ming', 'ning', 'ping', 'qing', 'shan', 'tai', 'wu', 'xin', 'yang', 'zhou'];
const HAN = ['安', '北', '长', '都', '丰', '古', '海', '京', '康', '林', '明', '宁', '平', '青', '山', '泰', '武', '新', '阳', '州'];
export const BUDGET_ROWS = 5000;
export const BUDGET_ENTRIES = 100;
const digits = (i: number): [number, number, number] => [i % 20, Math.floor(i / 20) % 20, Math.floor(i / 400) % 20];
export function budgetPlaces(): PlaceRows {
  const names: Place[] = []; const positions: [number, number][] = []; const keys: number[] = [];
  for (let i = 0; i < BUDGET_ROWS; i++) {
    const [a, b, c] = digits(i);
    const en = SYLLABLES[a]! + SYLLABLES[b]! + SYLLABLES[c]!;
    names.push({ name_en: en[0]!.toUpperCase() + en.slice(1), name_zh: HAN[a]! + HAN[b]! + HAN[c]!, aliases: SYLLABLES[c]! + SYLLABLES[a]! });
    positions.push([10 + 9 * (i % 100), 10 + 11 * Math.floor(i / 100)]);
    keys.push(i + 1);
  }
  return { names, positions, keys };
}
export const budgetQueries = (rows: PlaceRows): string[] => Array.from({ length: BUDGET_ENTRIES }, (_, k) => rows.names[(k * 49) % BUDGET_ROWS]!.name_en.toLowerCase());
export const budgetDoc = (id: string, rows: PlaceRows, query: string): JsonObject =>
  findDoc(id, { rows, match: { query, top: 8 }, card: false, extraControls: { idle: idleControl() } });
