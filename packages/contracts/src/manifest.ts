// The manifest contract (#314): extension.manifest@1's schema, then the two rules the closed node types can't
// write: a medium a panel uses needs its access word, and a name a plug-in adds (an event kind, a store kind, a
// check kind, a code, a notice kind, an action or an output interface) is ext.<plugin>.<name>, where the plug-in
// is the name part of the package's owner/name id, unless the package declares that it replaces the shipped
// piece of that name (technical-design.md, What a minor may change). Each refusal is an error@1 issue at the
// JSON Pointer of the offending value, with the word or name as the value refused. The contract holds the
// manifest's shape and its own consistency only: whether a replaced piece exists, and whether this package may
// replace it, is the install's decision against what is installed (two pieces can't fill one slot; a replacing
// view passes the replaced view's kit), so a `replaces` entry here is a declaration the hub checks, not a grant.
import { issue, type ContractIssue } from './errors.js';
import { validate } from './schemas.js';
import type { Validation } from './validate.js';

const MANIFEST = 'extension.manifest@1';
/** The lists of names a plug-in adds, each under the prefix rule. */
const NAME_LISTS = ['events', 'stores', 'checks', 'codes', 'notices', 'actions'] as const;
/** What follows the prefix: one name, as a device class's does. */
const OWN_NAME = /^[a-z][a-z0-9_]*$/;

interface Panel { media?: string[] }
interface Provided { interface: string }
interface Manifest {
  id: string;
  access?: { words: string[] };
  panels?: Panel[];
  provides?: Provided[];
  replaces?: string[];
  events?: string[];
  stores?: string[];
  checks?: string[];
  codes?: string[];
  notices?: string[];
  actions?: string[];
  environments?: string[];
  state_sources?: string[];
}

/** Whether a name is the plug-in's own: ext.<plugin>.<name>, with `@major` allowed for an interface. */
function own(name: string, plugin: string, withMajor: boolean): boolean {
  const prefix = `ext.${plugin}.`;
  if (!name.startsWith(prefix)) return false;
  const rest = name.slice(prefix.length);
  const at = rest.indexOf('@');
  if (at < 0) return OWN_NAME.test(rest);
  return withMajor && OWN_NAME.test(rest.slice(0, at)) && /^[1-9][0-9]*$/.test(rest.slice(at + 1));
}

/** Hook context templates (#350): a manifest's `templates`, each a hook.template@1 whose text names only its fields. */
const TEMPLATE = 'hook.template@1';
function checkTemplates(templates: unknown): ContractIssue[] {
  if (!Array.isArray(templates)) return [issue('type', '/templates', templates)];
  const names = new Set<string>();
  return templates.flatMap((t, i): ContractIssue[] => {
    const held = validate(TEMPLATE, t);
    if (!held.ok) return held.issues.map((x) => ({ ...x, path: `/templates/${i}${x.path}` }));
    const { name, text, fields } = t as { name: string; text: string; fields: Record<string, unknown> };
    const found: ContractIssue[] = [];
    if (names.has(name)) found.push(issue('enum', `/templates/${i}/name`, name));
    names.add(name);
    for (const [, field] of text.matchAll(/\{([^{}]*)\}/g)) if (!Object.hasOwn(fields, field!)) found.push(issue('required', `/templates/${i}/fields`, field));
    return found;
  });
}

/** The environments a package registers through `deep.registerEnvironment` (#331): a list of names. */
const ENVIRONMENT_NAME = /^[a-z][a-z0-9_.-]*$/;
function checkEnvironments(environments: unknown, field = 'environments'): ContractIssue[] {
  if (!Array.isArray(environments)) return [issue('type', `/${field}`, environments)];
  return environments.flatMap((name, i): ContractIssue[] => (typeof name === 'string' && ENVIRONMENT_NAME.test(name) ? [] : [issue('pattern', `/${field}/${i}`, name)]));
}

/**
 * The secrets a package names and the sources it registers (#364): each secret its name and what it's for, each
 * source its ext.<plugin>.<name> and its variant, as `deep.registerSource` fills it, and for a stream the reading
 * type each of its events is held to. A `model` source (#1048) is one the package asks through `deep.source.ask`.
 */
const SECRET_NAME = /^[a-z][a-z0-9_]*$/;
const VARIANTS = ['stream', 'polled', 'mcp', 'library', 'model'];
/** A library source's host (#1731), which the install shows and grants: a name or address, and a port. */
const LIBRARY_HOST = /^[a-z0-9.-]+(:\d{1,5})?$/;
const READINGS = ['work.item@1', 'work.item@2', 'push.record@1'];
function checkSecrets(secrets: unknown): ContractIssue[] {
  if (!Array.isArray(secrets)) return [issue('type', '/secrets', secrets)];
  return secrets.flatMap((s, i): ContractIssue[] => {
    const { name, for: what, ...rest } = (typeof s === 'object' && s !== null ? s : {}) as Record<string, unknown>;
    if (typeof s !== 'object' || s === null || Object.keys(rest).length) return [issue('type', `/secrets/${i}`, s)];
    return [
      ...(typeof name === 'string' && SECRET_NAME.test(name) ? [] : [issue('pattern', `/secrets/${i}/name`, name)]),
      ...(typeof what === 'string' && what ? [] : [issue('required', `/secrets/${i}/for`, what)]),
    ];
  });
}
/**
 * The job kinds a package registers through `deep.registerJob` and the tools it adds through `deep.registerJobTool`
 * (#1922): a kind's name, one slot each under the one-slot rule, and each tool's kind and pinned name@version; a tool
 * that runs off the machine names the one host its calls go to (#1924), as a library source does.
 */
const JOB_KIND = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;
const JOB_TOOL = /^[a-z0-9][a-z0-9_-]*@\d+\.\d+\.\d+$/;
/** The one host a job tool that calls a provider reaches (#1923), with its port. */
const JOB_PROVIDER = /^[a-z0-9.-]+:\d{1,5}$/;
function checkJobs(jobs: unknown, tools: unknown, secrets: unknown): ContractIssue[] {
  const found: ContractIssue[] = [];
  if (jobs !== undefined) {
    if (!Array.isArray(jobs)) found.push(issue('type', '/jobs', jobs));
    else jobs.forEach((kind, i) => { if (typeof kind !== 'string' || !JOB_KIND.test(kind)) found.push(issue('pattern', `/jobs/${i}`, kind)); });
  }
  if (tools !== undefined) {
    if (!Array.isArray(tools)) found.push(issue('type', '/job_tools', tools));
    else tools.forEach((t, i) => {
      const { kind, tool, host, provider, secret, ...rest } = (typeof t === 'object' && t !== null ? t : {}) as Record<string, unknown>;
      if (typeof t !== 'object' || t === null || Object.keys(rest).length) return void found.push(issue('type', `/job_tools/${i}`, t));
      if (typeof kind !== 'string' || !JOB_KIND.test(kind)) found.push(issue('pattern', `/job_tools/${i}/kind`, kind));
      if (typeof tool !== 'string' || !JOB_TOOL.test(tool)) found.push(issue('pattern', `/job_tools/${i}/tool`, tool));
      if (host !== undefined && (typeof host !== 'string' || !host)) found.push(issue('type', `/job_tools/${i}/host`, host));
      if (provider !== undefined && (typeof provider !== 'string' || !JOB_PROVIDER.test(provider))) found.push(issue('pattern', `/job_tools/${i}/provider`, provider));
      if (secret !== undefined && (provider === undefined || !(Array.isArray(secrets) && secrets.some((s: unknown) => (s as { name?: unknown } | null)?.name === secret)))) found.push(issue('required', `/job_tools/${i}/secret`, secret));
    });
  }
  return found;
}
const MODEL_NAME = /^[a-z][a-z0-9-]*$/;
const IMAGE_FIELDS = ['provider', 'model', 'license', 'sizes', 'timeout', 'max_bytes', 'concurrent', 'usd'];
const LICENSE = /^(LicenseRef-[A-Za-z0-9.-]+|[A-Za-z0-9][A-Za-z0-9.+-]*)$/;
const SHIPPED = ['export', 'report', 'post'];
const licensed = (l: unknown): boolean => {
  if (typeof l === 'string') return LICENSE.test(l);
  const { name, allows, ...rest } = (typeof l === 'object' && l !== null ? l : {}) as Record<string, unknown>;
  return typeof name === 'string' && LICENSE.test(name) && Array.isArray(allows) && allows.every((a) => SHIPPED.includes(a as string)) && Object.keys(rest).length === 0;
};
const PIXELS = 8192;
const whole = (n: unknown, least: number, most: number): boolean => Number.isSafeInteger(n) && (n as number) >= least && (n as number) <= most;
function checkImageRow(row: Record<string, unknown>, at: string): ContractIssue[] {
  const { model, license, sizes, timeout, max_bytes, concurrent, usd } = row;
  const sized = Array.isArray(sizes) && sizes.length > 0 && sizes.every((s) => Array.isArray(s) && s.length === 2 && s.every((n) => whole(n, 1, PIXELS)));
  return [
    ...(typeof model === 'string' && model.length > 0 ? [] : [issue('required', `${at}/model`, model)]),
    ...(licensed(license) ? [] : [issue('pattern', `${at}/license`, license)]),
    ...(sized ? [] : [issue('type', `${at}/sizes`, sizes)]),
    ...(typeof timeout === 'number' && timeout > 0 && timeout <= 3600 ? [] : [issue('range', `${at}/timeout`, timeout)]),
    ...(whole(max_bytes, 1, 0xffffffff) ? [] : [issue('range', `${at}/max_bytes`, max_bytes)]),
    ...(concurrent === undefined || whole(concurrent, 1, 255) ? [] : [issue('range', `${at}/concurrent`, concurrent)]),
    ...(usd === undefined || (typeof usd === 'number' && usd >= 0 && Number.isFinite(usd)) ? [] : [issue('range', `${at}/usd`, usd)]),
  ];
}
function checkModels(models: unknown, secrets: unknown): ContractIssue[] {
  if (!Array.isArray(models)) return [issue('type', '/models', models)];
  const named = new Set(Array.isArray(secrets) ? secrets.map((s: unknown) => (s as { name?: unknown } | null)?.name) : []);
  const seen = new Set<unknown>();
  return models.flatMap((m, i): ContractIssue[] => {
    const { name, secret, ...rest } = (typeof m === 'object' && m !== null ? m : {}) as Record<string, unknown>;
    const image = rest.provider === 'images@1';
    if (typeof m !== 'object' || m === null || Object.keys(rest).some((k) => !image || !IMAGE_FIELDS.includes(k))) return [issue('type', `/models/${i}`, m)];
    const twice = seen.has(name);
    seen.add(name);
    return [
      ...(typeof name === 'string' && MODEL_NAME.test(name) ? [] : [issue('pattern', `/models/${i}/name`, name)]),
      ...(twice ? [issue('enum', `/models/${i}/name`, name)] : []),
      ...(secret === undefined || named.has(secret) ? [] : [issue('required', `/models/${i}/secret`, secret)]),
      ...(image ? checkImageRow(rest, `/models/${i}`) : []),
    ];
  });
}
const DEVICE_CLASS = /^(ext\.[a-z0-9][a-z0-9_-]*\.)?[a-z][a-z0-9_]*@[1-9][0-9]*$/;
function checkDevices(devices: unknown, words: readonly string[]): ContractIssue[] {
  if (!Array.isArray(devices)) return [issue('type', '/devices', devices)];
  return devices.flatMap((d, i): ContractIssue[] => {
    if (typeof d !== 'string' || !DEVICE_CLASS.test(d)) return [issue('pattern', `/devices/${i}`, d)];
    return words.includes(`device:${d}`) ? [] : [issue('required', '/access/words', `device:${d}`)];
  });
}
function checkSources(sources: unknown, plugin: string): ContractIssue[] {
  if (!Array.isArray(sources)) return [issue('type', '/sources', sources)];
  return sources.flatMap((s, i): ContractIssue[] => {
    const { name, variant, reading, host, ...rest } = (typeof s === 'object' && s !== null ? s : {}) as Record<string, unknown>;
    if (typeof s !== 'object' || s === null || Object.keys(rest).length) return [issue('type', `/sources/${i}`, s)];
    return [
      // A library source (#1731) names its one host, and only a library source names one here.
      ...(variant === 'library' ? (typeof host === 'string' && LIBRARY_HOST.test(host) ? [] : [issue('required', `/sources/${i}/host`, host)]) : host === undefined ? [] : [issue('type', `/sources/${i}/host`, host)]),
      ...(typeof name === 'string' && own(name, plugin, false) ? [] : [issue('pattern', `/sources/${i}/name`, name)]),
      ...(VARIANTS.includes(variant as string) ? [] : [issue('enum', `/sources/${i}/variant`, variant)]),
      ...(reading === undefined || (variant === 'stream' && READINGS.includes(reading as string)) ? [] : [issue('enum', `/sources/${i}/reading`, reading)]),
    ];
  });
}

/**
 * The manifest contract as one Validation: the schema's refusals, or else the rules the schema can't hold. `release`:
 * the package is inside DeepBuild's signed release, written by no agent, so its check kinds and codes may be
 * first-party names, such as the playtest plug-in's `playtest` (#184), rather than `ext.<plugin>.<name>`.
 */
export function checkManifest(value: unknown, release = false): Validation {
  // Read beside extension.manifest@1, whose frozen shape doesn't list them: `templates` is hook.template@1's,
  // `environments` the environment slot's (#331), `state_sources` the state-source slot's (#67), `conflicts` and `kernel` are extension.edges@1's and `signature` is
  // package.signature@1's (#351), `leases` is an array here, each item held to lease.kind@1 and to the names
  // other packages declared once the host declares it in the lease table (#44), and `host` is extension.host@1's (#104).
  // `stability`, `requires` and `calls` are extension.contract@1's (#139), and so is a `provides` row's `adapter`, the
  // interface a row's reading is adapted from. `secrets` and `sources` are the secret and source blocks' (#364). A
  // `provides` row's `schema` and `digests`, a `uses` row's `schema`, `from` and `optional`, and the package IDs in
  // `replaces` are extension.compose@1's (#103). Each sits at the manifest's root, or in its row, so its issues' paths
  // are the manifest's. `jobs` and `job_tools` are the job kinds' and their tools' (#1922).
  const object = typeof value === 'object' && value !== null && !Array.isArray(value);
  const { templates, environments, state_sources, secrets, sources, conflicts, kernel, signature, leases, host, stability, requires, calls, jobs, job_tools, models, devices, ...rest } = object ? value as Record<string, unknown> : {};
  const adapters: { at: number; adapter: unknown }[] = [];
  /** Each row's fields beside it, out of the row, by the row's position. */
  const besideRows = (rows: unknown, fields: string[]): unknown[] | undefined => {
    if (!Array.isArray(rows)) return undefined;
    const taken = rows.map((row: unknown) => {
      if (typeof row !== 'object' || row === null || Array.isArray(row)) return {};
      return Object.fromEntries(fields.filter((f) => f in row).map((f) => [f, (row as Record<string, unknown>)[f]]));
    });
    return taken.some((t) => Object.keys(t).length) ? taken : undefined;
  };
  const provided = besideRows(rest.provides, ['schema', 'digests']);
  const used = besideRows(rest.uses, ['schema', 'from', 'optional']);
  const strip = (rows: unknown, fields: string[]): unknown => (Array.isArray(rows) ? rows.map((row: unknown) => (
    typeof row === 'object' && row !== null && !Array.isArray(row) ? Object.fromEntries(Object.entries(row).filter(([k]) => !fields.includes(k))) : row)) : rows);
  rest.provides = strip(rest.provides, ['schema', 'digests']);
  rest.uses = strip(rest.uses, ['schema', 'from', 'optional']);
  if (rest.provides === undefined) delete rest.provides;
  if (rest.uses === undefined) delete rest.uses;
  const pieces = Array.isArray(rest.replaces) ? rest.replaces.filter((r) => typeof r === 'string' && r.includes('/')) : [];
  if (pieces.length) rest.replaces = (rest.replaces as unknown[]).filter((r) => !pieces.includes(r));
  if (Array.isArray(rest.provides)) {
    rest.provides = rest.provides.map((row: unknown, at) => {
      if (typeof row !== 'object' || row === null || Array.isArray(row) || !('adapter' in row)) return row;
      const { adapter, ...kept } = row as Record<string, unknown>;
      adapters.push({ at, adapter });
      return kept;
    });
  }
  const held = validate(MANIFEST, object ? rest : value);
  if (!held.ok) return held;
  const beside = (schema: string, fields: Record<string, unknown>): ContractIssue[] => {
    const present = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
    if (!Object.keys(present).length) return [];
    const result = validate(schema, present);
    return result.ok ? [] : result.issues;
  };
  const m = value as Manifest;
  const issues: ContractIssue[] = [
    ...(templates === undefined ? [] : checkTemplates(templates)),
    ...(environments === undefined ? [] : checkEnvironments(environments)),
    ...checkJobs(jobs, job_tools, secrets),
    ...(models === undefined ? [] : checkModels(models, secrets)),
    ...(devices === undefined ? [] : checkDevices(devices, (value as Manifest).access?.words ?? [])),
    ...(state_sources === undefined ? [] : checkEnvironments(state_sources, 'state_sources')),
    ...(secrets === undefined ? [] : checkSecrets(secrets)),
    ...(sources === undefined ? [] : checkSources(sources, (value as Manifest).id.slice((value as Manifest).id.indexOf('/') + 1))),
    ...(leases === undefined || Array.isArray(leases) ? [] : [issue('type', '/leases', leases)]),
    ...beside('extension.edges@1', { conflicts, kernel }),
    ...beside('package.signature@1', { signature }),
    ...beside('extension.host@1', { host }),
    ...beside('extension.contract@1', { stability, requires, calls }),
    ...beside('extension.compose@1', { provides: provided, uses: used, pieces: pieces.length ? pieces : undefined }),
    ...adapters.flatMap(({ at, adapter }): ContractIssue[] => {
      const from = (adapter as { from?: unknown } | null)?.from;
      const ok = typeof adapter === 'object' && adapter !== null && Object.keys(adapter).length === 1 && typeof from === 'string' && /^[a-z][a-z0-9_.-]*@[1-9][0-9]*$/.test(from);
      return ok ? [] : [issue('type', `/provides/${at}/adapter`, adapter)];
    }),
  ];
  const words = new Set(m.access?.words ?? []);
  (m.panels ?? []).forEach((panel, i) => {
    (panel.media ?? []).forEach((medium, j) => { if (!words.has(medium)) issues.push(issue('required', `/panels/${i}/media/${j}`, medium)); });
  });
  const plugin = m.id.slice(m.id.indexOf('/') + 1);
  const replaces = new Set(m.replaces ?? []);
  // A check named after a job kind the package registers, `<kind>_<name>` or `<kind>.<name>`, is that kind's output
  // check (#1922): the kind's one slot keeps the name the package's own.
  const kinds = Array.isArray(jobs) ? jobs.filter((k): k is string => typeof k === 'string') : [];
  const kindCheck = (name: string): boolean => kinds.some((k) => name.length > k.length + 1 && name.startsWith(k) && '_.'.includes(name[k.length]!) && OWN_NAME.test(name.slice(k.length + 1)));
  const outputCheck = (name: string): boolean => kinds.length > 0 && /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/.test(name);
  for (const list of NAME_LISTS) {
    const firstParty = (name: string): boolean => release && (list === 'checks' || list === 'codes') && /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$/.test(name);
    (m[list] ?? []).forEach((name, i) => { if (!replaces.has(name) && !own(name, plugin, false) && !(list === 'checks' && (kindCheck(name) || outputCheck(name))) && !firstParty(name)) issues.push(issue('pattern', `/${list}/${i}`, name)); });
  }
  (m.provides ?? []).forEach((provided, i) => {
    if (!replaces.has(provided.interface) && !own(provided.interface, plugin, true)) issues.push(issue('pattern', `/provides/${i}/interface`, provided.interface));
  });
  return issues.length ? { ok: false, issues } : { ok: true };
}
