// The deep_* tools deep mcp lists and the hub serves (#26): each one's input schema, in the subset the strict tool
// validators of the model APIs agents use take (every property required, an optional one nullable, no lengths or
// ranges), and the hub's strict check of a call's arguments against it. Their descriptions come from tools.json,
// which scripts/skill.mjs generates from the design's Building blocks table with the skill.
import { nearest } from './nearest.js';
import { activePlant, refuse, Refused } from './wire.js';
const { readFileSync } = process.getBuiltinModule('node:fs');

export { nearest };

type Obj = Record<string, unknown>;
type Schema = Obj;
// Its own guard: `deep mcp` loads this file in every agent session, and the contracts' entry would come with it.
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const str = (description?: string, pattern?: string): Schema => ({ type: 'string', ...(pattern ? { pattern } : {}), ...(description ? { description } : {}) });
const maybe = (schema: Schema): Schema => ({ ...schema, type: [schema.type as string, 'null'] });
const object = (properties: Record<string, Schema>): Schema => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const jobInput = (depth: number): Schema => object({
  name: str('The input, as the kind names it.'),
  sha256: maybe(str('The file whose bytes it is, by its SHA-256 in the evidence store; a tool that runs off the machine takes files only this way.', '^[0-9a-f]{64}$')),
  path: maybe(str('The file whose bytes it is, by absolute path, for a tool that runs on this machine; null when sha256 names it.')),
  ...(depth > 0 ? {
    job: maybe({ ...object({ kind: str('The job kind whose output it is.'), tool: str('Its tool, pinned by name@version.'), params: maybe(str('Its params as JSON text; null for its defaults.')), inputs: maybe({ type: 'array', items: jobInput(depth - 1), description: 'Its inputs, in this same form.' }) }), description: 'Another job whose output it is, run first or taken from the cache; when that job doesn\'t pass, this one is BLOCKED on it and starts nothing. Null when sha256 or path names it.' }),
    output: maybe(str('The output of job it is, as that job\'s kind names it; null without job.')),
  } : {}),
});
const HANDLE = (scheme: string) => `^${scheme}:[0-9A-Za-z]+$`;
/** One of `values`, or null: a nullable enum lists null. */
const oneOf = (values: string[], description?: string): Schema => ({ type: ['string', 'null'], enum: [...values, null], ...(description ? { description } : {}) });
const INT = { type: 'integer' };
const PAIR = maybe({ type: 'array', items: INT });
/** deep_drive's locator: one form, matching exactly one thing, except in a count assertion. */
const LOCATOR = object({
  role: maybe(str('With name, or alone.')),
  name: maybe(str('The accessible name.')),
  item: maybe(str('A canvas item, ID[#sub].')),
  id: maybe(str('The element whose id in the snapshot is this; a row\'s id is its record\'s, so it holds when the words change.')),
  handle: maybe(str('A record object\'s row, such as an ask\'s, by its handle (ask:<id>).')),
  text: maybe(str('The innermost element whose drawn text is exactly this.')),
  label: maybe(str('The form control whose accessible name, or else visible label, is this.')),
});
/** deep_show's diagnostic modes, the canvas core's closed list (crates/deep-show/src/modes.rs, MODES; #411, #427). */
const MODES = ['lighting_only', 'overdraw', 'normals', 'cascade_splits', 'shadow_atlas', 'luminance_false_color', 'lights_per_cluster', 'lod_per_item', 'receivers_casters', 'skeleton', 'lights_cameras', 'bounds', 'physics_shapes', 'uv_checker', 'deviation', 'tangents', 'probes', 'sound_sources', 'motion_paths', 'pick_hierarchy', 'atlas_cells'] as const;
/** The same fields where another locator goes: every session loads this schema, so they are described once, above. */
const LOCATOR_BARE = object(Object.fromEntries(Object.keys(LOCATOR.properties as object).map((field) => [field, maybe(str())])));

/** Each tool's input schema, by name, in the order deep mcp lists them. */
const SCHEMAS: Readonly<Record<string, Schema>> = {
  deep_ask: object({
    kind: { type: 'string', enum: ['taste', 'choice', 'unblock'], description: 'taste or choice for a question; unblock for a task only a person can do.' },
    question: str('The one question, or the task, in a sentence.'),
    options: maybe({ type: 'array', items: object({ id: str(), label: str() }), description: 'A question\'s options; null for a task.' }),
    recommended: maybe(str('The option you recommend, by its id.')),
    steps: maybe({ type: 'array', items: str(), description: 'A task\'s steps, in order; null for a question.' }),
    where: maybe(str('Where the person does the task, such as their own terminal.')),
    why: maybe(str('What the task unblocks.')),
    check: maybe(str('The check in the repo\'s spec that will prove the task done. A task without one is refused, unless thread names its check.')),
    thread: maybe({ ...object({ link: str('The Slack thread, by its link.'), expect: str('The bot reply the task expects.') }), description: 'A step in a chat app: the thread whose reply closes the task; null otherwise.' }),
    subject: maybe({
      ...object({
        point: maybe(str('A choice\'s requirement, by its handle (req:<id>).')),
        screen: maybe(str('A taste call\'s screen or journey step.')),
        element: maybe(str('A taste call\'s element, by its stable name.')),
      }),
      description: 'What the question is about, so your saved answer to it is reused whatever its wording; null when it is about none of these.',
    }),
  }),
  deep_wait: object({ ask: str('The ask, as deep_ask returned it.', HANDLE('ask')) }),
  deep_open_item: object({ text: str('What is still open, in a sentence.') }),
  deep_status: object({}),
  deep_search: object({
    query: str('Words every hit must hold.'),
    file: maybe(str('A file, by its path in the repo: only past sessions whose reads and edits touched it.')),
    cursor: maybe(str('Where to continue: the next a cut reply gave.')),
  }),
  deep_claim: object({
    task_ref: maybe(str('The task: task:<id>, or the message that asked for it; null for your session\'s newest open task, else the last message you were sent.', '^(task:[0-9A-Za-z]+|session:[0-9A-Za-z]+#[A-Za-z0-9][A-Za-z0-9._-]*)$')),
    attempt: maybe({ type: 'integer', description: 'Which attempt at the task this is; null for the one after the task\'s last claim.' }),
    commit: maybe(str('The commit the work is at, by its full SHA; null for your worktree\'s HEAD, so commit your work first.', '^[0-9a-f]{40}$')),
    scope: oneOf(['session', 'child', 'task'], 'null for session.'),
    predictions: maybe({ type: 'array', items: object({ check: str(), expects: { type: 'string', enum: ['passed', 'failed'] } }), description: 'What you expect each check to show, before it runs.' }),
  }),
  deep_evidence: object({
    path: str('A file in your working folder.'),
    kind: maybe(str('What the file is, such as screenshot.')),
    origin: maybe(str('Leave null: the file is stored with origin agent whatever this says, since origin comes from your connection.')),
  }),
  deep_run: object({ check: str('A check the repo\'s spec names; fast for those whose last clean runs fit the 10 s fast lane, all for every one it names, or several names joined by commas. A check the spec names fast or all runs alone.'), claim: maybe(str('The claim the run is for; null for your newest.', HANDLE('claim'))) }),
  deep_show: object({
    doc: maybe(str('The document, by the doc ID the hub minted for your claim, ask or prompt, or one an earlier reply\'s doc gave; null to start a new document, whose ID the reply\'s doc gives.', '^[0-9A-Za-z]{26}$')),
    document: maybe(str('A whole revision, as a JSON object or as one string holding its JSON text: the envelope and its maps keyed by ID, with no id, no layers and no item layer, since your layer comes from your connection. null with patch or file, or for a render-back.')),
    file: maybe(str('A whole revision held in a file in your working folder, by its path there: the hub reads its JSON text as the file stands at this call, in place of document. null for none.')),
    patch: maybe(str('A patch to the document, as a JSON object or as one string holding its JSON text, instead of a whole revision; null for none.')),
    dry_run: maybe({ type: 'boolean', description: 'true to check document or patch without keeping it: the reply carries its issues and the current rev, and no revision is made. null for false.' }),
    removes: maybe({ type: 'array', items: str(), description: 'Each ID the whole revision leaves out on purpose; an ID left out and not named here is refused.' }),
    t: maybe(str('The time to render at, in the time grammar, such as 0s or 4.2s; null for 0s.')),
    size: maybe({ type: 'array', items: { type: 'integer' }, description: 'The snapshot\'s width and height in px; null for the document\'s size.' }),
    include: maybe({ type: 'array', items: { type: 'string', enum: ['issues', 'audit', 'timing', 'pixels'] }, description: 'What the reply carries; pixels asks for a snapshot. null for issues.' }),
    rev: maybe({ type: 'integer', description: 'With no document or patch, render back this revision of the document; null for the current one.' }),
    camera: maybe(str('With no document or patch, render a 3D revision back through this camera@1 item, by its ID; null for its own camera.')),
    probes: maybe({ type: 'array', items: { type: 'array', items: INT }, description: 'With no document or patch, up to 64 pixels [x, y] of a 3D snapshot, x right and y down; the reply\'s hits says what lies under each, nearest first, at most 8 a pixel. Display only, never evidence. null for none.' }),
    sheet: maybe({ ...object({ views: { type: 'array', items: { type: 'string', enum: ['front', 'back', 'left', 'right', 'top', 'three_quarter'] }, description: 'The named views, each framing the whole scene.' } }), description: 'With no document or patch, a contact sheet of a 3D revision in one call: one snapshot per view, each with its view and its own visible table. Display only, never evidence. null for one frame through its camera.' }),
    mode: oneOf([...MODES], 'A diagnostic mode: the same frame at t drawn as a view in place of the look, with what it drew as numbers in drawn; with no document or patch, of the current revision. Display only, never evidence. null for none.'),
    cursor: maybe(str('mode: where the readings an earlier page cut left off, as its next gave it.')),
    item: maybe(str('mode deviation: the item measured, by its ID; mode atlas_cells: the atlas tile set whose cells it draws, by its ID.')),
    reference: maybe(str('mode deviation: the reference asset, by its SHA-256.', '^[0-9a-f]{64}$')),
    select: maybe({ type: 'array', items: str(), description: 'mode motion_paths: the items whose paths it draws, by ID.' }),
    span: maybe({ type: 'array', items: str(), description: 'mode motion_paths: [from, to] in the time grammar.' }),
    depth: maybe({ type: 'integer', description: 'mode pick_hierarchy: the deepest level drawn, the root\'s 0.' }),
    from: maybe({ type: 'integer', description: 'mode atlas_cells: the first cell drawn, by its index, as an earlier reply\'s next gave it; null for 0.' }),
  }),
  deep_query: object({
    doc: maybe(str('The document, by its doc ID; null for pixels.', '^[0-9A-Za-z]{26}$')),
    what: oneOf(['rows', 'summary', 'why', 'refs_to', 'cost', 'pixels', 'frame_cost', 'input'], 'input for where one entry of a recorded track went, replayed from the track alone: each world input it derived and whether it applied, the logic items that read it, the paths whose values it changed on its step and the next, and one reason from a closed list when it changed nothing; rows for evaluated rows by stable ID with a coverage block; summary for counts by kind, writer layer and canvas module; why for the canvas module, operator and document paths behind the value at path; refs_to for the rows that name an item, a table row, a pack entry or an asset, each with the naming field\'s path and its kind of reference, before you remove or rename it; cost for the items, assets and passes ranked by the meter\'s CPU time, GPU time, GPU memory and decoded asset MB per frame, each with its share of the total; pixels for one frame of a pixel asset as rows of palette keys, in a legend fixed by the palette, with readings beside them; frame_cost for where the time of a played frame went: its passes ranked by measured GPU time, the items the cost model charges most under them, and saves_ms beside each as the estimate, with the machine and build profile it is read on; INCONCLUSIVE naming why off the reference Mac or with the GPU shared; BLOCKED for a track by its hash, against or trace until they land. null for rows.'),
    rev: maybe({ type: 'integer', description: 'The revision read; null for the current one.' }),
    items: maybe({ type: 'array', items: str(), description: 'rows: only these items, by ID; null for every item.' }),
    paths: maybe({ type: 'array', items: str(), description: 'rows: values read at items/<id>/<field>, such as items/door/params/open or items/<id>/modifiers/<k>#out; null for none.' }),
    at: maybe({ type: 'array', items: str(), description: 'rows: the times paths are read at, in the time grammar, such as 0s or 1.5s; null for 0s. frame_cost: [step] or [flick], what a frame of the window is; null for step.' }),
    cap: maybe({ type: 'integer', description: 'rows: at most this many rows, cut depth first; null for 200.' }),
    cursor: maybe(str('Where an earlier answer cut left off, as its next gave it.')),
    expect: maybe(object({ none: object({ kind: str('The kind no row should be of.') }) })),
    path: maybe(str('why: the value, items/<id>/<field>.')),
    t: maybe(str('why and cost: the time, in the time grammar; null for 0s.')),
    target: maybe(str('refs_to: what the rows name: an item by its ID, a keyed copy\'s table row as <table>[<key>], a pack entry as name@major, or an asset by its SHA-256.')),
    by: oneOf(['cpu_ms', 'gpu_ms', 'gpu_mb', 'decoded_mb'], 'cost: the column the rows are ranked by, the costliest first. null for gpu_ms.'),
    of: maybe(str('pixels: the pixel asset, by its SHA-256 in the evidence store. frame_cost: the play, a recorded track by its SHA-256 or a time in the time grammar such as 1.5s. input: the track, by its hash as the track call gives it.')),
    entry: maybe(object({ step: { type: 'integer', description: 'The step the entry is stamped at.' }, seq: { type: 'integer', description: 'Its seq.' } })),
    window: maybe({ type: 'integer', description: 'frame_cost: how many frames the read measures; null for 120.' }),
    trace: maybe({ type: 'boolean', description: 'frame_cost: also keep the window as a trace-event JSON file, by its SHA-256; null for false.' }),
    frame: maybe({ type: 'integer', description: 'pixels: the frame, from 0: a square of a strip whose width is a whole multiple of its height, else the whole picture. null for 0.' }),
    palette: maybe(str('pixels: the palette the rows name, a pixel@1 palette\'s name or a palette asset\'s SHA-256.')),
    against: maybe({ type: 'integer', description: 'pixels: another frame of the same asset; the reply\'s changed counts the pixels that differ and the box that holds them. frame_cost: another revision, replayed on the same track under the same lease. null for none.' }),
  }),
  deep_drive: object({
    call: { type: 'string', enum: ['launch', 'act', 'open', 'notification', 'wait_for', 'see', 'probe', 'screenshot', 'record', 'expect', 'close'] },
    replica: maybe(str('The replica, as launch answered it; null only for launch.', HANDLE('replica'))),
    launch: maybe(object({
      from: oneOf(['fixture', 'record_copy', 'empty'], 'null for fixture.'),
      fixture: maybe(str('A record fixture, by its absolute path, read when from is fixture; null for the default one.')),
      panel: maybe(str('A panel package, by its absolute path, mounted in the sidebar.')),
      size: PAIR,
      scale: maybe(INT),
      theme: oneOf(['light', 'dark']),
      reduced_motion: maybe({ type: 'boolean' }),
      locale: maybe(str()),
      clock: oneOf(['virtual', 'real']),
      packs: maybe({ type: 'array', items: str('name@version') }),
      device: maybe(object({
        system_bar: maybe({ ...INT, description: 'Points of system bar over the window\'s top edge.' }),
        keyboard: maybe({ ...INT, description: 'Points of on-screen keyboard over the bottom edge while a text input has focus.' }),
      })),
    })),
    locator: maybe({ ...LOCATOR, description: 'The call\'s target: what act clicks, types into or scrolls, what expect, wait_for and see look at; null to type or press into the focused element. Every other locator in this call takes the same fields.' }),
    act: maybe(object({
      kind: { type: 'string', enum: ['click', 'double_click', 'type', 'press', 'drag', 'scroll', 'hover', 'set'] },
      text: maybe(str()),
      keys: maybe(str('Space-separated keystrokes, such as enter, tab or cmd-enter.')),
      to: maybe({ ...LOCATOR_BARE, description: 'drag only: where it drops. The thing acted on goes in locator.' }),
      to_point: { ...PAIR, description: 'drag only: where it drops, [x, y] in device pixels.' },
      dx: maybe(INT),
      dy: maybe(INT),
      control: maybe(str()),
      value: maybe(str()),
    })),
    open: maybe(object({
      address: maybe(str('A page\'s address, opened as a click, ⌘K or deep open opens it: ask/<id>, session/<id>[/<claim>], project/<id> or page/<name>[/<parameter>]; null with url.')),
      url: maybe(str('A deepbuild:// link, opened as the OS hands it to the app; null with address.')),
    })),
    notification: maybe(object({ click: { ...INT, description: 'The index of a notification this replica posted, clicked on its body.' } })),
    wait_for: maybe(object({
      state: oneOf(['visible', 'hidden', 'enabled', 'text', 'value', 'settled']),
      value: maybe(str()),
      event: maybe(str()),
      t: maybe({ type: 'integer', description: 'Flicks since launch.' }),
    })),
    timeout: maybe({ type: 'integer', description: 'Milliseconds of the replica\'s clock; null for 5000.' }),
    see: maybe(object({
      scope: oneOf(['window', 'panel', 'locator']),
      include: maybe({ type: 'array', items: { type: 'string', enum: ['roles', 'names', 'values', 'bounds', 'items'] } }),
    })),
    screenshot: maybe(object({ target: oneOf(['window', 'panel', 'locator']), highlight: maybe({ type: 'array', items: LOCATOR_BARE }), mask: maybe({ type: 'array', items: LOCATOR_BARE }) })),
    record: maybe(object({
      action: { type: 'string', enum: ['start', 'stop'] },
      fps: maybe(INT),
      marks: oneOf(['per_action']),
      mask: maybe({ type: 'array', items: LOCATOR_BARE }),
      mask_kind: oneOf(['fill', 'blur']),
    })),
    expect: maybe(object({
      name: maybe(str('The assertion\'s name, which a failure names.')),
      assert: { type: 'string', enum: ['visible', 'text', 'value', 'count', 'state'] },
      value: maybe(str()),
      count: maybe(INT),
      state: maybe(str('Such as enabled, disabled, focused or checked.')),
    })),
  }),
  deep_kinds: object({
    op: { type: 'string', enum: ['list', 'word', 'search', 'read', 'gallery', 'coverage', 'sheet', 'step_ceilings', 'field', 'closure', 'bindings', 'assets'], description: 'list the registries and their entries; word for another tool\'s word; search the entries, guides and gallery; read an example by hash or a guide; gallery for the examples and whether each is verified here, the ladder of short numbered examples among them, each with its grade, line count and hash; coverage for each kind and library export with the ladder examples that use it and the smallest of them; sheet for every available name, on one page when it fits what your client keeps of a reply and else in pages by next; step_ceilings for the fuel one logic step may use in a live frame, by step rate, budget class and host; field for one line per field of a kind or of a patch, by path; closure for one list of words a document sets, by name: its words and its closure, a registry, open, or closed with its reason, what would reopen it and what to write instead; bindings for a logic item\'s typed bindings in Rust, each read, write and emit entry a field at its region map offset, with its layout digest as regions_digest; assets to search the enabled model libraries for models, HDRIs and textures, fetching nothing but thumbnails.' },
    registry: maybe(str('list: one registry or hub slot, name@major; null for all.')),
    cursor: maybe(str('The next an earlier page gave; null for the first page.')),
    word: maybe(str('word: the word, as the other tool spells it.')),
    query: maybe(str('search: words every hit must hold; assets: the words to search the libraries for.')),
    kind: oneOf(['model', 'hdri', 'texture'], 'assets: one kind of asset; null for every kind.'),
    size_m: maybe({ type: 'array', items: { type: 'number' }, description: 'assets: [least, most] size in metres, as the library states it; null for any size.' }),
    license: maybe({ type: 'array', items: { type: 'string' }, description: 'assets: the licenses a row may have, by SPDX ID; null for any.' }),
    limit: maybe({ type: 'integer', description: 'assets: at most this many rows, up to 50; null for 50.' }),
    example: maybe(str('read: an example, by the hash a listing or a hit gave.', '^[0-9a-f]{64}$')),
    guide: maybe(str('read: a guide, by the name a hit gave.')),
    offset: maybe({ type: 'integer', description: 'read of a guide, or sheet: the next a page gave; null for its start.' }),
    path: maybe(str('field: kind@major.field for one field, kind@major for every field of that kind, or patch or patch.<op> for a patch\'s fields.')),
    list: maybe(str('closure: a field list\'s name, such as camera@1.projection, as a refusal or the listing\'s field_lists names it.')),
    doc: maybe(str('bindings: the document whose logic item they are.')),
    item: maybe(str('bindings: the logic item\'s ID.')),
    language: oneOf(['rust'], 'bindings: the pinned language they are written in.'),
  }),
  deep_job: object({
    op: { type: 'string', enum: ['list', 'run', 'fetch'], description: 'list the job kinds, each with its params schema as installed, its qualified tools, their builds and each one\'s cost: {usd} a run, 0 when free; run a kind on one pinned tool, returning its outputs by hash with a receipt; fetch to bring one row\'s asset in, with its license, by its library and id.' },
    kind: maybe(str('run: the job kind, as the list names it.')),
    tool: maybe(str('run: the tool, pinned by name@version as the list names it.')),
    params: maybe(str('run: the kind\'s params, as a JSON object or as its JSON text; null for its defaults.')),
    inputs: maybe({ type: 'array', items: jobInput(3), description: 'run: each input the kind takes, once.' }),
    library: maybe(str('fetch: the library a row came from, as its from names it.')),
    id: maybe(str('fetch: the row\'s id.')),
    pack: maybe(str('fetch: an installed pack pinned as owner/name@version, instead of library.')),
    asset: maybe(str('fetch: one path in the pinned pack\'s assets list.')),
  }),
  deep_env: object({ action:{ type: 'string', enum: ['up', 'down'], description: 'up brings your worktree\'s stack up and answers its leased ports; down takes it down.' } }),
  deep_root_plan: object({
    host: str('A host the person\'s SSH config names.'),
    script: str('The script\'s absolute path on that host, where you wrote it; the plan locks its SHA-256 as it is now, so change nothing there after.'),
    steps: {
      type: 'array',
      items: object({
        does: str('What the step does, in a sentence.'),
        changes: { type: 'array', items: str(), description: 'What it changes: packages, files by absolute path, services, firewall rules.' },
        undo: maybe(str('How to undo it; null when it can\'t be undone.')),
        package: maybe(str('For a step that installs a package file, its absolute path on the host; null otherwise.')),
      }),
      description: 'What the script does, step by step.',
    },
    sudo_rule: maybe({ type: 'boolean', description: 'true to allow this one script by a sudo rule naming its sha256 digest, so the person\'s user runs its root-only copy with sudo -n and sudo refuses it once a byte changes; the rule is a host change with its undo. null for none.' }),
  }),
  deep_propose: object({
    target: str('What the change is to, such as a wiki claim, wiki:<page>#<claim>, a rule, a check or a spec.'),
    change: str('The change, in your own words.'),
    evidence: maybe({ type: 'array', items: object({ at: str('A record handle, such as session:<id>#<message>.'), quote: str('The exact words there.') }), description: 'What the change rests on; null for none.' }),
  }),
};

/**
 * The tools of deep-actions (#363), the second server entry, which serves plug-in actions so that one bad schema
 * can't make a client drop the deep_* tools: one finds actions and returns their schemas, one calls an action by name
 * with a request ID. An action's input is published as its JSON text, as strict schemas need, and taken as an object.
 */
const ACTION_SCHEMAS: Readonly<Record<string, Schema>> = {
  find_actions: object({ query: maybe(str('Words to look for in an action\'s name or its plug-in\'s: an action holding any is listed, those holding more first; null for every action.')) }),
  call_action: object({
    action: str('The action, by the name find_actions gave, ext.<plugin>.<name>.'),
    request: str('A request ID of your own for this call: a retry with the same ID and input runs nothing twice, and the same ID with other input is refused.'),
    input: str('The action\'s input, as a JSON object or as one string holding its JSON text, held to the input schema find_actions gave.'),
  }),
};
const ACTION_DESCRIPTIONS: Readonly<Record<string, string>> = {
  find_actions: 'Finds the actions the installed plug-ins offer agents, each with its plug-in, whether it reads, changes your data or sends, and its input schema. A listed action proves nothing about what calling it will do.',
  call_action: 'Calls a plug-in action by name with a request ID. A read runs; a change needs your standing rule or an ask, and a send always asks: until you answer, it returns held with the ask, and you call again with the same request ID. A change or send returns the plug-in\'s report and what the hub recorded it changed; the report is the plug-in\'s statement, never a check result.',
};
/** A tool as an MCP server lists it: its name, description and input schema, then its title and four hints (#2898). */
type Listed = { name: string; description: string; inputSchema: Schema; annotations: Obj };

/** The tools as deep mcp actions lists them. */
export function actionToolList(): Listed[] {
  return Object.entries(ACTION_SCHEMAS).map(([name, inputSchema]) => ({ name, description: ACTION_DESCRIPTIONS[name]!, inputSchema, annotations: annotations(name) }));
}

let described: Record<string, string> | undefined;
/** Each tool's description, as scripts/skill.mjs generated it from the Building blocks table. */
function descriptions(): Record<string, string> {
  return (described ??= JSON.parse(readFileSync(new URL('../tools.json', import.meta.url), 'utf8')) as Record<string, string>);
}
let annotated: Record<string, Obj> | undefined;
/**
 * A tool's title and hints, as scripts/skill.mjs generated them: the server's word to a client, never read by the hub.
 * A tool the table misses is an error, never a listing left to the protocol's cautious defaults.
 */
function annotations(name: string): Obj {
  annotated ??= JSON.parse(readFileSync(new URL('../annotations.json', import.meta.url), 'utf8')) as Record<string, Obj>;
  const hints = annotated[name];
  if (!hints) throw Error(`packages/hub/annotations.json gives ${name} no title or hints; add it to HINTS in scripts/skill.mjs and run it`);
  return hints;
}

/** The schemas this hub publishes and holds calls to: #1415's planted hub marks deep_kinds's op optional though its handler needs one. */
function published(): Readonly<Record<string, Schema>> {
  if (activePlant() !== 'kinds-op-optional') return SCHEMAS;
  const kinds = SCHEMAS.deep_kinds!;
  const op = (kinds.properties as Record<string, Schema>).op!;
  return { ...SCHEMAS, deep_kinds: { ...kinds, properties: { ...(kinds.properties as Obj), op: { ...op, type: ['string', 'null'], enum: [...(op.enum as string[]), null] } } } };
}

type Lean = { clients: Record<string, string[]>; groups: Record<string, string[]>; guides: Record<string, string[]>; uses: Record<string, string> };
type Generated = { upFront: string[]; servers: Record<string, string>; lean: Lean };
let given: Generated | undefined;
/** Each server's instructions and the tools that load up front, as scripts/skill.mjs generated them (#2897). */
function generated(): Generated {
  return (given ??= JSON.parse(readFileSync(new URL('../instructions.json', import.meta.url), 'utf8')) as Generated);
}
/** The `instructions` a server answers initialize with: the same bytes at every start. */
export const instructionsFor = (server: 'deep' | 'deep-actions'): string => generated().servers[server]!;

/**
 * The tools as deep mcp lists them. A tool tools.json doesn't describe isn't listed: only what the table generates
 * reaches an agent. The tool a task starts with carries Claude Code's mark to load up front (#2897); every other stays
 * behind a client's search.
 */
export function toolList(): (Listed & { _meta?: Obj })[] {
  const text = descriptions();
  const upFront = new Set(generated().upFront);
  return Object.entries(published()).filter(([name]) => text[name])
    .map(([name, inputSchema]) => ({ name, description: text[name]!, inputSchema, annotations: annotations(name), ...(upFront.has(name) ? { _meta: { 'anthropic/alwaysLoad': true } } : {}) }));
}

export const leanData = (): Lean => generated().lean;
export const rereadsToolList = (client: { name?: unknown; version?: unknown } | undefined): boolean =>
  typeof client?.name === 'string' && typeof client.version === 'string' && (leanData().clients[client.name] ?? []).includes(client.version);
export const groupsOfTool = (tool: string): string[] => Object.entries(leanData().groups).filter(([, tools]) => tools.includes(tool)).map(([group]) => group);
export const groupsOfGuide = (guide: string): string[] => leanData().guides[guide] ?? [];
const withoutDescriptions = (schema: unknown, named = false): unknown => (Array.isArray(schema) ? schema.map((item) => withoutDescriptions(item))
  : isObj(schema) ? Object.fromEntries(Object.entries(schema).filter(([key]) => named || key !== 'description').map(([key, value]) => [key, withoutDescriptions(value, !named && key === 'properties')]))
  : schema);
export function startList(tools: unknown[], open: ReadonlySet<string>): unknown[] {
  const { groups, uses } = leanData();
  const waits = new Set(Object.entries(groups).filter(([group]) => !open.has(group)).flatMap(([, names]) => names));
  const grouped = new Set(Object.values(groups).flat());
  return tools.filter((tool) => !isObj(tool) || !waits.has(String(tool.name))).map((tool) => (isObj(tool) && !grouped.has(String(tool.name)) && uses[String(tool.name)]
    ? { ...tool, description: uses[String(tool.name)], inputSchema: withoutDescriptions(tool.inputSchema) }
    : tool));
}

const JSON_TEXT_FIELDS: Readonly<Record<string, readonly string[]>> = { deep_show: ['document', 'patch'], deep_job: ['params'], call_action: ['input'] };
const objectsAsText = (tool: string, args: unknown): unknown => (isObj(args) && JSON_TEXT_FIELDS[tool]
  ? { ...args, ...Object.fromEntries(JSON_TEXT_FIELDS[tool].filter((field) => isObj(args[field])).map((field) => [field, JSON.stringify(args[field])])) }
  : args);

function hinted(tool: string, args: unknown): Obj {
  const fields = Object.keys((SCHEMAS[tool] as { properties?: Obj }).properties ?? {});
  const kept = isObj(args) ? Object.fromEntries(Object.entries(args).filter(([k]) => fields.includes(k))) : {};
  return JSON.stringify(kept).length <= 1024 ? kept : {};
}

/**
 * A call's arguments held to its tool's schema, as strictly as the hub holds any request: a field it doesn't list, a
 * missing required one or a wrong type is refused at its path. A nullable field left out reads as null. A required
 * field left out is `missing_field`, carrying the tool's input schema so the agent reads every field it takes (#1415).
 */
export function checkArguments(tool: string, args: unknown): Obj {
  const schema = published()[tool] ?? ACTION_SCHEMAS[tool];
  if (!schema) {
    const near = nearest(tool, Object.keys(SCHEMAS));
    throw refuse('not_found', '/params/tool', near ? `Call ${near} in place of ${tool}.` : `Call one of the deep_* tools: ${Object.keys(SCHEMAS).join(', ')}.`, tool, false, near ? { tool: near, example_args: hinted(near, args) } : { tool: 'deep_status', example_args: {} });
  }
  if (tool === 'deep_kinds' && isObj(args) && args.op === 'fetch') {
    throw refuse('enum', '/params/arguments/op', 'Call deep_job with op fetch and the same library and id, or pack and asset: deep_kinds only looks things up, and bringing an asset in is deep_job\'s fetch.', args.op);
  }
  try {
    const checked = check(schema, objectsAsText(tool, args) ?? {}, '/params/arguments') as Obj;
    const stray = tool === 'deep_job' && checked.op !== 'fetch' ? ['library', 'id', 'pack', 'asset'].find((k) => checked[k] !== null) : undefined;
    if (stray) throw refuse('unlisted_field', `/params/arguments/${stray}`, `Leave out ${stray}: only op fetch takes it.`, stray);
    return checked;
  } catch (error) {
    if (error instanceof Refused && error.refusal.code === 'missing_field') error.refusal.schema = schema;
    throw error;
  }
}

function check(schema: Schema, value: unknown, at: string): unknown {
  const types = Array.isArray(schema.type) ? (schema.type as string[]) : [schema.type as string];
  if (value === null || value === undefined) {
    if (types.includes('null')) return null;
    const field = at.split('/').pop();
    if (value === undefined) throw refuse('missing_field', at, `Give ${field}: the call leaves it out, and the tool requires it. schema is the tool's input schema.`, '');
    throw refuse('required', at, `Give ${field}; it is required.`, value);
  }
  const type = types.find((t) => t !== 'null')!;
  const wrong = () => refuse('type', at, `Give ${at.split('/').pop()} as ${type === 'array' ? 'a list' : type === 'object' ? 'an object' : `a ${type}`}.`, value);
  switch (type) {
    case 'object': {
      if (!isObj(value)) throw wrong();
      const properties = schema.properties as Record<string, Schema>;
      for (const key of Object.keys(value)) {
        if (key in properties) continue;
        const near = nearest(key, Object.keys(properties));
        throw refuse('unlisted_field', `${at}/${key}`, near ? `Write ${near} in place of ${key}.` : `Leave out ${key}: the schema lists only ${Object.keys(properties).join(', ') || 'no fields'}.`, key);
      }
      return Object.fromEntries(Object.entries(properties).map(([key, s]) => [key, check(s, value[key], `${at}/${key}`)]));
    }
    case 'array':
      if (!Array.isArray(value)) throw wrong();
      return value.map((item, i) => check(schema.items as Schema, item, `${at}/${i}`));
    case 'integer':
      if (!Number.isSafeInteger(value)) throw wrong();
      return value;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) throw wrong();
      return value;
    case 'boolean':
      if (typeof value !== 'boolean') throw wrong();
      return value;
    case 'string': {
      if (typeof value !== 'string') throw wrong();
      const allowed = schema.enum as (string | null)[] | undefined;
      if (allowed && !allowed.includes(value)) {
        const listed = allowed.filter((v) => v !== null);
        const near = nearest(value, listed);
        throw refuse('enum', at, near ? `Give ${near} in place of ${value}.` : `Give one of ${listed.join(', ')}.`, value);
      }
      if (typeof schema.pattern === 'string' && !new RegExp(schema.pattern).test(value)) throw refuse('pattern', at, typeof schema.description === 'string' ? `Give ${at.split('/').pop()} as its schema describes it: "${schema.description}" Its pattern is ${schema.pattern}.` : `Give ${at.split('/').pop()} in the form ${schema.pattern}.`, value);
      return value;
    }
    default:
      throw wrong();
  }
}
