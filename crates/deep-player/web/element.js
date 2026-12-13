// <deep-player>: the web player's element (issue #172; canvas primitives: Export: web player). It reads the bundle's
// manifest from the index page, fetches every file the bundle names with no cookie or credential and checks each
// against its SHA-256, and only then starts the player (the canvas core built for wasm32) on the document and its
// recorded input track. Until every file has matched, `ready` is false and it takes no play, seek or input; a file
// that doesn't match stops it before it's ready, naming the file. Once ready it seeks to the place its link names
// (`#t=<s>`, `#marker=<ID>`, `#stage=<ID>`) as setting `currentTime` or `stage` does; a fragment never sets a
// control, writes an input entry or reaches the piece's logic, and one it can't read opens at the start with a notice
// naming it. It runs on the page's one thread and takes nothing from a host page but play, pause, the clock and the
// stages.
//
// A piece whose logic declares saves (issue #1041; canvas primitives: Logic: saves) keeps them in the browser's storage
// for the page's origin, under the piece's stable ID and the slot: each is written whole or not at all, so a write the
// browser refuses keeps the slot's last good save and says so. The piece's first save asks the browser to keep the
// origin's storage persistent, and the player says once when it isn't. The player's own controls open a slot's save,
// export it to a file and import one, which opens only as any save does.
//
// Carry records (issue #189; canvas primitives: Logic: carry records) keep to the same storage as saves do, whole or
// not at all, by their SHA-256. A piece whose logic gives one exports its newest to a file; a piece whose logic takes
// one imports a file, held to the SHA-256 its name gives and to the shape and layouts the piece takes, and is then
// made again with the record's entry at step 0, held from its start. A record it refuses is named, and nothing changes.
//
// A profile record (issue #276; canvas primitives: Logic: saves) keeps to the same storage, whole or not at all, by its
// SHA-256, with the newest and the one before it kept. It is the one record the player reopens by itself: when the piece
// starts, its newest record that reads back whole enters the track at step 0, held to the shape the piece's profile
// declares; a newer one that fails its hash is named, and one of another shape is named with its first array that
// differs, the piece then starting with zeros and the record kept. The piece's menu names the profile, with start
// fresh (this run only, the record kept), delete, export to a file and import from one.
//
// Beside its canvas it keeps the document's accessibility tree as DOM (issue #1045): the tree the app gives its
// accessibility seam, read through the core (`tree()`), never written by the piece or a host page. The document's node
// carries the title and the description; each part, label and readout is one element marked data-deep-id with its
// name and role, in reading order, and each control is a Tab stop. A readout whose text changes in a frame is
// announced once through a polite live region, as the app's `see` announces it.
//
// It says why it stopped (issue #2856): a throw from the core while a piece plays stops the play where it is, paused
// with the canvas's last frame, and one notice names the step it held and the failure's first line. The index page's
// line that the player hasn't started, with its link to the fallback page, is for a page whose script never ran:
// removing it is the element's first act.
//
// A bundle weighs the same on any host (issue #2892): a file whose format doesn't compress its own data is stored as
// gzip under the SHA-256 of its stored bytes, and the index gives what it inflates to. The player checks every file's
// stored bytes against its name first, and only then inflates each with the browser's own stream inflater, into
// exactly the size the index gives, stopping past it, and checks the result against the SHA-256 the document names it
// by. So a changed file stops the player before it inflates anything, and no file can grow past its listed size.
//
// A piece that offers it has the viewer's measure tool (issue #1217; canvas primitives: Selection, viewer_tools.measure):
// `measure` turns it on, a click on the canvas places a point where its ray meets the surface under it (A, then B, a
// third A again), Esc clears both, and Tab and Enter place points at the parts' anchors. The core holds the points and
// reads them, as the app does; the page draws the line, the points and the readout over the canvas, where nothing can
// be clicked. All of it is the viewer's session state: no entry, value or patch reaches the piece.
//
// A piece's data is what its export recorded and what its declared public sources give (issue #1042). The readings
// the export recorded come in the bundle, by hash. Each source the bundle declares is asked once the player is ready
// and then every `every` seconds, with no cookie or credential, and never while an ask of it still waits. A value it
// gives enters the input track as a reading at the first step not yet run, and the page shows it with its source
// and its age. An ask that fails or answers no number gives no value, and the last one goes on ageing.

const bundle = JSON.parse(document.getElementById('deep-bundle').textContent);
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (bytes) => hex(await crypto.subtle.digest('SHA-256', bytes));
const base64 = (bytes) => {
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(text);
};

/** #2892: a stored file's bytes inflated by the browser's gzip stream inflater into the size the index gives (`f.inflated`),
 * stopping as soon as they would pass it, and checked against the SHA-256 the document names the file by. */
async function inflate(f, stored) {
  const { bytes: size, sha256: want } = f.inflated;
  const stop = (why) => Error(`the file ${f.path} ${why}; the player doesn't start`);
  const out = new Uint8Array(size);
  let at = 0;
  const reader = new Blob([stored]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  for (;;) {
    const { done, value } = await reader.read().catch((e) => { throw stop(`doesn't inflate (${e?.message ?? e})`); });
    if (done) break;
    if (value.length > size - at) {
      reader.cancel().catch(() => {});
      throw stop(`inflates past the ${size} bytes the index gives it`);
    }
    out.set(value, at);
    at += value.length;
  }
  if (at !== size) throw stop(`inflates to ${at} bytes, not the ${size} the index gives it`);
  const got = await sha256(out);
  if (got !== want) throw stop(`inflates to bytes that don't match its SHA-256 ${want} (they hash to ${got})`);
  return out;
}

/** The origin's store of saves in the browser's storage: one row a save, `{piece, slot, seq, hash, step, ended,
 * deep_hash, bytes}`, keyed by the piece, its slot and the save's number in it; of carry records, one row a record,
 * `{hash, piece, step, layout, at, bytes}`, keyed by its SHA-256; and of profile records, one row a record, `{piece,
 * seq, hash, step, bytes}`, keyed by the piece and the record's number in it (#276). */
const openStore = () => new Promise((done, fail) => {
  const open = indexedDB.open('deep-player', 3);
  open.onupgradeneeded = () => {
    const names = open.result.objectStoreNames;
    if (!names.contains('saves')) open.result.createObjectStore('saves', { keyPath: ['piece', 'slot', 'seq'] });
    if (!names.contains('records')) open.result.createObjectStore('records', { keyPath: 'hash' });
    if (!names.contains('profiles')) open.result.createObjectStore('profiles', { keyPath: ['piece', 'seq'] });
  };
  open.onsuccess = () => done(open.result);
  open.onerror = () => fail(open.error);
});
/** One transaction on a store, the saves unless named, whole or not at all: what `work`'s request read, once it is
 * committed. */
const inStore = (db, mode, work, store = 'saves') => new Promise((done, fail) => {
  const t = db.transaction(store, mode);
  const asked = work(t.objectStore(store));
  t.oncomplete = () => done(asked?.result);
  t.onabort = () => fail(t.error);
});
/** Whether a stored save reads back whole: its bytes still have the SHA-256 that names it. */
const whole = async (row) => (await sha256(row.bytes)) === row.hash;
/** Why the player didn't open a save, in words. */
function refusal(e) {
  let r;
  try { r = JSON.parse(String(e)); } catch { return String(e); }
  if (typeof r !== 'object' || !r) return String(r);
  const save = r.save ?? r.damaged?.[0]?.hash;
  if (r.code === 'save_damaged') return `The save ${save} fails its hash, so it isn't opened.`;
  const differs = (r.differs ?? []).map((d) => (d.what === 'play' ? `the state this piece's recorded play holds at step ${d.step}` : `this piece's ${d.what}`));
  return `The save ${save} isn't opened: it doesn't match ${differs.join(', ') || 'this piece'}.`;
}
/** Why the player didn't take the carry record `hash`, in words naming it. */
function recordRefusal(e, hash) {
  let r;
  try { r = JSON.parse(String(e)); } catch { r = {}; }
  const said = (r?.differs ?? []).map((d) => (d.what === 'hash' ? 'its bytes fail the SHA-256 that names it'
    : d.what === 'array' ? `its ${d.array} isn't the ${d.piece ? `${d.piece.count} ${d.piece.type}` : 'nothing'} this piece takes`
    : d.what === 'layout' ? `its layout ${d.record} isn't one this piece takes (${(d.accepts ?? []).join(', ')})`
    : `it doesn't fit this piece's ${d.what}`));
  return `The record ${hash} isn't taken: ${said.join('; ') || String(e)}.`;
}
/** Why the player didn't reopen the profile record `hash`, in words naming it and the first array that differs. */
function profileRefusal(e, hash) {
  let r;
  try { r = JSON.parse(String(e)); } catch { r = {}; }
  return r?.notice ?? (r?.code === 'profile_damaged' ? `The profile record ${hash} fails the SHA-256 that names it, so it isn't opened.`
    : `The profile record ${hash} isn't opened: ${r?.what ?? String(e)}.`);
}

// Issue #1040: whether this browser can run the bundle, asked before anything loads. It needs WebGPU, an adapter,
// every feature the bundle's gpu_needs lists, one feature of each of its any_of sets and every limit it lists. The
// device request it answers asks for exactly those, the first feature of each set the adapter has; what it lacks it
// names, and the index page then opens the fallback page in the player's place, so the player never starts.
async function gate(needs) {
  if (!navigator.gpu) return { lacks: 'WebGPU' };
  const adapter = await navigator.gpu.requestAdapter().catch(() => null);
  if (!adapter) return { lacks: 'a WebGPU adapter' };
  const features = [];
  for (const f of needs.features) {
    if (!adapter.features.has(f)) return { lacks: f };
    features.push(f);
  }
  for (const set of needs.any_of) {
    const f = set.find((x) => adapter.features.has(x));
    if (!f) return { lacks: set.join(' or ') };
    features.push(f);
  }
  for (const [k, v] of Object.entries(needs.limits)) {
    const has = adapter.limits[k];
    if (has === undefined || (k.startsWith('min') ? v < has : v > has)) return { lacks: k };
  }
  return { request: { features, any_of: [], limits: needs.limits } };
}

class DeepPlayer extends HTMLElement {
  #started = false;
  #player = null;
  #ready = false;
  #paused = true;
  #t = 0;
  #step = 0;
  #duration = NaN;
  #stages = [];
  #markers = [];
  #stage = null;
  #frames = 0;
  #firstFrameMs = null;
  // #2892: the time the load spent inflating the bundle's stored files, in ms.
  #inflateMs = null;
  #decoded = {};
  #last = 0;
  #frame = null;
  #ending = null;
  #undrawn = false;
  #hooks = null;
  #wake = null;
  #canvas = null;
  #backend = 'none';
  #adapter = null;
  // The piece's saves: the store, the piece's stable ID that keys them in it, the slot the controls act on, each
  // slot's last save number, the writes still to do, and whether a save has asked for persistent storage.
  #db = null;
  #piece = '';
  #slot = 1;
  #seq = new Map();
  #writes = Promise.resolve();
  /** #276: the profile record the run reads, by hash, and the menu's line naming it. */
  #profile = null;
  #named = null;
  #asked = false;
  #live = null;
  #said = new Map();
  #card;
  #disclosing = 0;
  #join = null;
  #start = null;
  #socket = null;
  #waiting = null;
  #lagging = null;
  // #2856: where a failure the player can't recover from stopped the play, `{step, message}`, or null.
  #stopped = null;
  #unmapped = new Set();
  #standardSlots = new Set();
  #keysDown = new Set();
  #raised = [];
  // #1042: the piece's public sources, each with where the page shows it and the value it last gave.
  #sources = [];
  // #1217: the measure's drawing over the canvas, and where a press that may be its click went down.
  #measured = null;
  #lockUnadjusted() {
    this.#unadjusted = false;
    const plain = () => Promise.resolve(this.#canvas.requestPointerLock()).catch(() => {});
    const asked = this.#canvas.requestPointerLock({ unadjustedMovement: true });
    if (asked && typeof asked.then === 'function') asked.then(() => { this.#unadjusted = true; }, plain);
  }
  #down = null;
  #pressed = null;
  #target = null;
  #picks = Promise.resolve();
  #lock = null;
  #unadjusted = false;
  #sound = null;
  #heard = null;

  connectedCallback() {
    // #2856: the index page's line saying the player hasn't started goes first, so only a page whose script never ran
    // shows it.
    this.querySelector('[data-deep-unstarted]')?.remove();
    this.#hook();
    if (this.#started) {
      if (this.#ending) [this.#t, this.#last] = [this.#clock(performance.now()), performance.now()];
      this.#away(true);
      if (this.#undrawn && this.#paused && !this.#stopped) this.#redraw();
      this.#undrawn = false;
      this.#run();
      return;
    }
    this.#started = true;
    this.#canvas = document.createElement('canvas');
    this.#canvas.width = bundle.size[0];
    this.#canvas.height = bundle.size[1];
    this.appendChild(this.#canvas);
    this.#canvas.addEventListener('pointerdown', (e) => {
      this.#down = e.button === 0 && this.measure ? [e.clientX, e.clientY] : null;
      this.#pressed = [e.clientX, e.clientY];
      const look = e.button === 0 && !this.measure ? this.#player?.look_control?.() : null;
      if (look && typeof this.#canvas.requestPointerLock === 'function') this.#lockUnadjusted();
      this.#cancelTarget();
      if (e.isTrusted && e.isPrimary && e.button === 0 && !look && !this.measure && this.#ready && !this.#stopped) {
        const box = this.#frameBox();
        const x = (e.clientX - box.left) / box.k;
        const y = (e.clientY - box.top) / box.k;
        if (x < 0 || y < 0 || x >= this.#canvas.width || y >= this.#canvas.height) return;
        const press = this.#player.target_press?.();
        if (press) this.#target = { press, x, y, id: e.pointerId };
      }
    });
    this.#canvas.addEventListener('pointermove', (e) => {
      if (this.#pressed && e.buttons && Math.hypot(e.clientX - this.#pressed[0], e.clientY - this.#pressed[1]) >= 3) {
        this.#unfollow();
        this.#cancelTarget();
      }
    });
    this.#canvas.addEventListener('pointercancel', () => {
      this.#cancelTarget();
      this.#down = this.#pressed = null;
    });
    this.#canvas.addEventListener('wheel', () => this.#unfollow(), { passive: true });
    this.#canvas.addEventListener('keydown', (e) => { if (e.key === 'Escape') this.#unfollow(); });
    this.#canvas.addEventListener('pointerup', (e) => {
      const down = this.#down;
      const at = this.#pressed;
      this.#down = this.#pressed = null;
      if (this.#target && this.#target.id === e.pointerId && e.isTrusted && e.button === 0 && at &&
          Math.hypot(e.clientX - at[0], e.clientY - at[1]) < 3) {
        const target = this.#target;
        this.#target = null;
        this.#picks = this.#picks.then(() => this.#pickTarget(target));
      } else this.#cancelTarget();
      if (down && e.button === 0 && Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 3) this.#place(down);
    });
    this.#canvas.addEventListener('keydown', (e) => this.#actionKey(e, true));
    this.#canvas.addEventListener('keyup', (e) => this.#actionKey(e, false));
    this.#canvas.addEventListener('blur', () => this.#releaseKeys());
    this.#canvas.addEventListener('keydown', (e) => {
      if (!this.measure || e.metaKey || e.ctrlKey || e.altKey) return;
      const took = e.key === 'Escape' ? this.#player.measure_clear() : !e.shiftKey && this.#player.measure_key(e.key);
      if (!took) return;
      e.preventDefault();
      this.#draw();
    });
    this.#load().catch((e) => this.#notice(String((e && e.message) || e)));
  }

  disconnectedCallback() {
    this.#cancelTarget();
    this.#hooks?.abort();
    this.#hooks = null;
    this.#halt();
    this.#undrawn = this.#ready && !this.#paused;
    this.#away(false);
  }

  #redraw() {
    try {
      this.#draw();
    } catch (e) {
      this.#stop(e);
    }
  }

  #away(moved) {
    clearTimeout(this.#ending);
    this.#ending = null;
    if (this.#paused || this.isConnected || !this.#ready) return;
    const now = performance.now();
    if (!moved) this.#t = this.#clock(now);
    this.#last = now;
    this.#ending = setTimeout(() => this.#end(), (this.#duration - this.#clock(now)) * 1000);
  }

  #end() {
    this.#ending = null;
    this.#t = this.#duration;
    this.#paused = true;
    this.#hush();
    this.#staged();
    this.dispatchEvent(new Event('timeupdate'));
    this.dispatchEvent(new Event('ended'));
  }

  #hook() {
    this.#hooks?.abort();
    this.#hooks = new AbortController();
    const signal = this.#hooks.signal;
    document.addEventListener('pointerlockchange', () => {
      this.#lock = document.pointerLockElement === this.#canvas ? { control: this.#player?.look_control?.() ?? null } : null;
    }, { signal });
    document.addEventListener('mousemove', (e) => {
      if (!this.#lock || document.pointerLockElement !== this.#canvas) return;
      this.#player.look(e.movementX, e.movementY, this.#unadjusted);
    }, { signal });
    if (this.#wake) for (const gesture of ['pointerdown', 'keydown']) window.addEventListener(gesture, this.#wake, { capture: true, signal });
  }

  #run() {
    if (this.#paused || this.#frame || !this.isConnected) return;
    const frame = {};
    this.#frame = frame;
    frame.id = requestAnimationFrame((now) => {
      if (this.#frame !== frame) return;
      this.#frame = null;
      this.#tick(now);
    });
  }

  #halt() {
    if (this.#frame) cancelAnimationFrame(this.#frame.id);
    this.#frame = null;
  }

  async follow(id, distance = 'mid') {
    if (!this.#ready || !this.#player.follow) return false;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const on = this.#player.follow(String(id), String(distance), reduced);
    if (on && !this.#canvas.hasAttribute('tabindex')) this.#canvas.tabIndex = 0;
    this.#draw();
    return on;
  }

  #unfollow() {
    if (!this.#player?.unfollow) return;
    this.#player.unfollow();
  }

  /** The viewer's measure tool: whether it is on. Setting it turns it on in a piece that offers it, or off. */
  get measure() { return !!this.#player?.measure_on?.(); }
  set measure(on) {
    if (!this.#ready || !this.#player.measure_set) return;
    this.#player.measure_set(!!on);
    if (this.measure || this.#player.takes_keys()) this.#canvas.tabIndex = 0; else this.#canvas.removeAttribute('tabindex');
    this.#draw();
  }

  /** The frame's part of the canvas's box, in client px: the box, less the bars its fit leaves. */
  #frameBox() {
    const r = this.#canvas.getBoundingClientRect();
    const k = Math.min(r.width / this.#canvas.width, r.height / this.#canvas.height);
    const [w, h] = [this.#canvas.width * k, this.#canvas.height * k];
    return { left: r.left + (r.width - w) / 2, top: r.top + (r.height - h) / 2, k };
  }

  #cancelTarget() {
    this.#target?.press.free();
    this.#target = null;
  }

  async #pickTarget({ press, x, y }) {
    try {
      while (this.isConnected && !this.#stopped && !this.measure) {
        const picked = this.#player.target_click(press, x, y);
        if (picked === 1) this.#draw();
        if (picked !== 0) return;
        await new Promise((next) => setTimeout(next, 4));
      }
    } catch (e) {
      this.#notice(String(e?.message ?? e));
    } finally {
      press.free();
    }
  }

  /** A click at client point `at` with the tool on: a point where its ray meets what the frame shows there. */
  async #place(at) {
    const box = this.#frameBox();
    if (!this.#player.measure_press()) return;
    // The frame's object-ID target reads back once this thread yields.
    for (;;) {
      const placed = this.#player.measure_click((at[0] - box.left) / box.k, (at[1] - box.top) / box.k);
      if (placed === 1) this.#draw();
      if (placed !== 0) return;
      await new Promise((next) => setTimeout(next, 4));
    }
  }

  /** The measure over the canvas, as the core gives it for the frame drawn: its line, its points and its readout,
   * in the frame's px, where no pointer reaches them. */
  #overlay() {
    const shown = this.#player.measure_shown ? JSON.parse(this.#player.measure_shown()) : null;
    this.#measured?.remove();
    this.#measured = null;
    if (!shown) return;
    const el = (tag, attrs, text) => {
      const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
      if (text !== undefined) e.textContent = text;
      return e;
    };
    const [w, h] = [this.#canvas.width, this.#canvas.height];
    const svg = el('svg', { 'data-deep-measure': '', 'aria-hidden': 'true', viewBox: `0 0 ${w} ${h}`,
      style: `position:absolute;left:${this.#canvas.offsetLeft}px;top:${this.#canvas.offsetTop}px;width:${this.#canvas.offsetWidth}px;height:${this.#canvas.offsetHeight}px;pointer-events:none` });
    const { a, b, text, color, ground } = shown;
    if (a && b) svg.append(el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], stroke: color, 'stroke-width': 2, 'stroke-linecap': 'round' }));
    for (const p of [a, b]) if (p) svg.append(el('circle', { cx: p[0], cy: p[1], r: 4, fill: color }));
    if (a && b && text) {
      // A plate beside the line's middle, kept inside the frame.
      const [pw, ph] = [text.length * 7.3 + 16, 24];
      const x = Math.min(Math.max((a[0] + b[0]) / 2 + 12, 0), Math.max(w - pw, 0));
      const y = Math.min(Math.max((a[1] + b[1]) / 2 - ph / 2, 0), Math.max(h - ph, 0));
      svg.append(el('rect', { x: x + 0.5, y: y + 0.5, width: pw - 1, height: ph - 1, fill: ground, stroke: color }));
      svg.append(el('text', { x: x + 8, y: y + 16, fill: color, style: 'font:12px ui-monospace,SFMono-Regular,Menlo,monospace' }, text));
    }
    this.appendChild(svg);
    this.#measured = svg;
    // The readout is said once when it changes, as a readout of the piece is.
    if (this.#live && text && this.#said.get('\0measure') !== text) this.#live.textContent = text;
    this.#said.set('\0measure', text ?? '');
  }

  get ready() { return this.#ready; }
  get paused() { return this.#paused; }
  get duration() { return this.#duration; }
  get currentTime() { return this.#ending ? this.#clock(performance.now()) : this.#t; }
  set currentTime(s) { if (this.#ready) this.#seek(Number(s)); }
  get stage() { return this.#stage; }
  set stage(id) {
    const s = this.#ready && this.#stages.find((x) => x.id === String(id));
    if (s) this.#seek(s.t);
  }

  play() {
    if (!this.#ready || this.#stopped) return;
    if (this.#ending) this.#t = this.#clock(performance.now());
    if (this.#t >= this.#duration) this.#seek(0);
    this.#paused = false;
    this.#last = performance.now();
    this.#hear();
    this.#run();
    this.#away(true);
  }
  pause() {
    if (this.#ending) this.#t = this.#clock(performance.now());
    this.#paused = true;
    this.#away(true);
    this.#halt();
    this.#hush();
  }
  next() {
    const s = this.#ready && this.#stages.find((x) => x.t > this.#t);
    if (s) this.#seek(s.t);
  }
  back() {
    if (!this.#ready) return;
    // #860: on a piece that declares rewind, back is the reader's: a rewind to the stop before.
    if (this.#player.back()) {
      this.#draw();
      return;
    }
    const before = this.#stages.filter((x) => x.t < this.#t);
    this.#seek(before.length ? before[before.length - 1].t : 0);
  }

  /** What the player holds: its step, step and full-state hashes, backend, adapter and evaluated data. It reads only. */
  async probe(ask) {
    await this.#picks;
    if (!this.#player) return null;
    let p;
    try {
      p = JSON.parse(this.#player.probe());
    } catch (e) {
      // #2856: a core that failed while the piece played may answer nothing more; the player still says where it stopped.
      if (!this.#stopped) throw e;
      p = { step: this.#stopped.step };
    }
    p.stopped = this.#stopped;
    p.pointer_lock = this.#lock;
    this.#gpuRaised();
    p.raised = [...this.#raised];
    p.backend = this.#backend;
    p.adapter = this.#adapter;
    p.frames = this.#frames;
    p.first_frame_ms = this.#firstFrameMs;
    p.load = { inflate_ms: this.#inflateMs };
    if (this.#sound) p.load.audio_decode_ms = this.#sound.decodeMs;
    p.decoded = { ...this.#decoded };
    p.saves = (await this.#kept()).map(({ slot, step, deep_hash }) => ({ slot, step, deep_hash }));
    p.records = (await this.#records()).map(({ hash, step, layout }) => ({ hash, step, layout }));
    // #276: the profile record the store holds, its newest that reads back whole, and the one this run read.
    const stored = await this.#stored();
    p.profile = stored ? { hash: stored.hash, step: stored.step, read: this.#profile } : null;
    // The first player's link carries the match in its fragment, which the host serving the piece never sees.
    p.match ??= null;
    if (p.match?.fragment) p.match.link = `${location.href.split('#')[0]}#${p.match.fragment}`;
    if (this.#sound) await this.#listen(p, ask ?? {});
    return p;
  }

  async #openSound(files) {
    const sound = bundle.sound;
    if (!sound) return;
    const module = files.get(sound.module);
    const ctx = new AudioContext({ sampleRate: sound.rate });
    await ctx.audioWorklet.addModule(`./${sound.worklet}`);
    const node = new AudioWorkletNode(ctx, 'deep-mix', { numberOfInputs: 0, outputChannelCount: [2] });
    node.connect(ctx.destination);
    const asks = new Map();
    let planned;
    const plan = new Promise((done) => { planned = done; });
    node.port.onmessage = ({ data }) => (data.ask === undefined ? planned(data.planned) : asks.get(data.ask)?.(data));
    const decoder = (await WebAssembly.instantiate(module, {})).instance.exports;
    node.port.postMessage({ module });
    this.#sound = { ctx, node, asks, plan, decoder, rate: sound.rate, files: {}, asked: 0 };
    this.#wake = () => { if (!this.#paused && ctx.state !== 'running') this.#hear(); };
    if (this.#hooks) for (const gesture of ['pointerdown', 'keydown']) window.addEventListener(gesture, this.#wake, { capture: true, signal: this.#hooks.signal });
  }

  #heldSound(file) {
    const decoder = this.#sound.decoder;
    const given = decoder.deep_sound_alloc(file.length);
    new Uint8Array(decoder.memory.buffer, given, file.length).set(file);
    const packed = decoder.deep_sound_held(given, file.length);
    const [at, length] = [Number(packed >> 32n), Number(packed & 0x7fffffffn)];
    const held = new Uint8Array(decoder.memory.buffer, at, length).slice();
    decoder.deep_sound_free(at, length);
    if (packed & 0x80000000n) throw Error(new TextDecoder().decode(held));
    return held;
  }

  async #decodeSounds(files) {
    const sound = this.#sound;
    if (!sound) return;
    const decoding = performance.now();
    for (const file of bundle.sound.files) {
      let held;
      try {
        held = await this.#heldSound(files.get(file));
      } catch (e) {
        const path = bundle.files.find((f) => (f.inflated?.sha256 ?? f.sha256) === file)?.path;
        throw Error(`the sound file ${path} (${file}) doesn't decode (${e?.message ?? e}); the player doesn't start`);
      }
      const head = new DataView(held.buffer);
      const [sample_rate, channels, bits] = [head.getUint32(0, true), head.getUint32(4, true), head.getUint32(8, true)];
      sound.files[file] = { sample_rate, channels, frames: (held.length - 32) / (Math.ceil(bits / 8) * channels) };
      sound.node.port.postMessage({ source: file, held: held.buffer }, [held.buffer]);
    }
    sound.decodeMs = performance.now() - decoding;
    const plan = files.get(bundle.sound.plan);
    sound.node.port.postMessage({ plan });
    const refused = await sound.plan;
    if (refused) throw Error(`the piece's mix doesn't open (${refused}); the player doesn't start`);
  }

  #hear() {
    const sound = this.#sound;
    if (!sound) return;
    const start = () => {
      if (this.#paused) return;
      const at = Math.ceil(sound.ctx.currentTime * sound.rate) + 512;
      this.#heard = { t: this.#t, at: at / sound.rate };
      sound.node.port.postMessage({ play: { pos: Math.round(this.#t * sound.rate), at } });
    };
    if (sound.ctx.state === 'running') start();
    else sound.ctx.resume().then(start, () => {});
  }

  #hush() {
    this.#heard = null;
    this.#sound?.node.port.postMessage({ pause: true });
  }

  async #listen(p, ask) {
    const sound = this.#sound;
    const id = sound.asked++;
    const heard = await new Promise((done) => {
      sound.asks.set(id, done);
      sound.node.port.postMessage({ ask: id, pcm: ask.pcm, mix: ask.mix });
    });
    sound.asks.delete(id);
    p.audio = { underruns: heard.underruns, sample_rate: sound.rate, files: sound.files };
    if (ask.pcm) p.pcm = { ...ask.pcm, channels: sound.files[ask.pcm.file]?.channels, f32le: base64(heard.f32le) };
    if (ask.mix) p.mix = heard.f32le ? { ...ask.mix, f32le: base64(heard.f32le) } : null;
  }

  #gpuRaised() {
    for (const r of JSON.parse(this.#player.gpu_raised())) {
      const error = String(r.error).split('\n')[0];
      if (this.#raised.some((x) => x.gpu === r.gpu && x.error === error)) continue;
      if (!this.#raised.some((x) => x.gpu)) this.#notice(`The browser's GPU failed to draw this piece (${r.gpu}): ${error}`, 'gpu_error');
      this.#raised.push({ gpu: r.gpu, error });
    }
  }

  /** A notice the page shows, marked with its kind when it has one. */
  #notice(text, kind = '') {
    const n = document.createElement('p');
    n.setAttribute('data-deep-notice', kind);
    n.setAttribute('role', 'status');
    n.textContent = text;
    this.appendChild(n);
  }

  /** The piece's saves and carry records: the origin's store, each slot's last save number there, and the player's
   * own controls. */
  async #saves({ piece, slots, gives, takes, profile }) {
    this.#piece = piece;
    try {
      this.#db = await openStore();
      const rows = await this.#rows();
      for (const r of rows) this.#seq.set(r.slot, Math.max(this.#seq.get(r.slot) ?? 0, r.seq));
      this.#asked = rows.length > 0;
    } catch (e) {
      this.#db = null;
      this.#notice(`This browser gives the page no storage (${e?.name ?? e}), so this piece's saves aren't kept.`, 'saves_unavailable');
      return;
    }
    const bar = document.createElement('div');
    bar.setAttribute('data-deep-saves', '');
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Saves');
    if (slots > 1) {
      const pick = document.createElement('select');
      pick.setAttribute('aria-label', 'Slot');
      for (let n = 1; n <= slots; n += 1) pick.add(new Option(`Slot ${n}`, n));
      pick.addEventListener('change', () => { this.#slot = Number(pick.value); });
      bar.append(pick);
    }
    const chooser = (act) => {
      const file = document.createElement('input');
      file.type = 'file';
      file.hidden = true;
      file.addEventListener('change', () => { const f = file.files[0]; file.value = ''; if (f) act(f); });
      bar.append(file);
      return () => file.click();
    };
    const controls = [];
    if (slots) controls.push(['Open save', () => this.#open()], ['Export save', () => this.#export()], ['Import save', chooser((f) => this.#import(f))]);
    if (gives) controls.push(['Export record', () => this.#exportRecord()]);
    if (takes) controls.push(['Import record', chooser((f) => this.#importRecord(f))]);
    const buttons = (group, list) => {
      for (const [name, act] of list) {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = name;
        b.addEventListener('click', act);
        group.append(b);
      }
    };
    buttons(bar, controls);
    if (slots || gives || takes) this.append(bar);
    if (!profile) return;
    // #276: the piece's menu for its profile record: the record it names, start fresh, delete, export and import.
    const menu = document.createElement('div');
    menu.setAttribute('data-deep-profile', '');
    menu.setAttribute('role', 'group');
    menu.setAttribute('aria-label', 'Profile');
    this.#named = document.createElement('span');
    menu.append(this.#named);
    const file = document.createElement('input');
    file.type = 'file';
    file.hidden = true;
    file.addEventListener('change', () => { const f = file.files[0]; file.value = ''; if (f) this.#importProfile(f); });
    menu.append(file);
    buttons(menu, [['Start fresh', () => this.#fresh()], ['Delete profile', () => this.#deleteProfile()],
      ['Export profile', () => this.#exportProfile()], ['Import profile', () => file.click()]]);
    this.append(menu);
  }

  /** The piece's saves in the browser's storage, of `slot` or of every slot, newest first in each. */
  async #rows(slot) {
    const from = slot === undefined ? [this.#piece] : [this.#piece, slot];
    return (await inStore(this.#db, 'readonly', (rows) => rows.getAll(IDBKeyRange.bound(from, [...from, Infinity])))).reverse();
  }

  /** Each slot's save as the viewer's open would open it: its newest that reads back whole. */
  async #kept() {
    const kept = new Map();
    for (const row of this.#db ? await this.#rows() : []) if (!kept.has(row.slot) && await whole(row)) kept.set(row.slot, row);
    return [...kept.values()].sort((a, b) => a.slot - b.slot);
  }

  /** The saves the steps the clock just reached asked for, each queued for the store as its slot's next save, and the
   * carry records they wrote. */
  #due() {
    for (const s of JSON.parse(this.#player.saves_due())) this.#queue(s, (seq) => this.#player.save_bytes(s.at, seq));
    for (const r of JSON.parse(this.#player.records_due())) {
      const bytes = this.#player.record_bytes(r.at);
      this.#writes = this.#writes.then(() => this.#keepRecord(r, bytes));
    }
    for (const r of JSON.parse(this.#player.profiles_due())) {
      const bytes = this.#player.profile_bytes(r.at);
      this.#writes = this.#writes.then(() => this.#keepProfile(r, bytes));
    }
  }

  /** The piece's profile records in the origin's storage, newest first, whole or not. */
  async #profiles() {
    if (!this.#db) return [];
    const from = [this.#piece];
    return (await inStore(this.#db, 'readonly', (rows) => rows.getAll(IDBKeyRange.bound(from, [...from, Infinity])), 'profiles')).reverse();
  }

  /** The piece's newest profile record in the store that reads back whole, or null. */
  async #stored() {
    for (const row of await this.#profiles()) if (await whole(row)) return row;
    return null;
  }

  /** The menu's line naming the profile record the store holds, and whether this run reads it. */
  async #name() {
    if (!this.#named) return;
    const row = await this.#stored();
    this.#named.textContent = !row ? 'No profile in this browser.'
      : `Profile ${row.hash} (step ${row.step})${this.#profile === row.hash ? '' : ', not read by this run'}.`;
  }

  /** When the piece starts: its newest profile record that reads back whole enters at step 0, held to the shape the piece
   * declares. A newer one that fails its hash is named; one of another shape is named with its first array that differs,
   * and the piece starts with zeros, the record kept. */
  async #reopen() {
    this.#profile = null;
    for (const row of await this.#profiles()) {
      if (!(await whole(row))) {
        this.#notice(`The profile record ${row.hash} fails the SHA-256 that names it, so it isn't opened.`, 'profile_damaged');
        continue;
      }
      try {
        JSON.parse(this.#player.open_profile(row.hash, row.bytes));
        this.#profile = row.hash;
      } catch (e) {
        this.#notice(profileRefusal(e, row.hash), 'profile_refused');
      }
      break;
    }
    await this.#name();
  }

  /** One profile record into the store as the piece's newest, whole or not at all: written, read back against its
   * SHA-256, and only then the piece's older records but its last good one let go. A write the browser refuses leaves
   * the store as it was. */
  async #keepProfile({ hash, step }, bytes) {
    try {
      if (!this.#asked) await this.#persist();
      if ((await sha256(bytes)) !== hash) throw Error(`its bytes don't hash to ${hash}`);
      const before = await this.#profiles();
      const seq = (before[0]?.seq ?? 0) + 1;
      const key = [this.#piece, seq];
      await inStore(this.#db, 'readwrite', (rows) => rows.put({ piece: this.#piece, seq, hash, step, bytes }), 'profiles');
      const back = await inStore(this.#db, 'readonly', (rows) => rows.get(key), 'profiles');
      if (!back || !(await whole(back))) {
        await inStore(this.#db, 'readwrite', (rows) => rows.delete(key), 'profiles');
        throw Error("it didn't read back whole");
      }
      let good = null;
      for (const row of before) if (!good && await whole(row)) good = row;
      await inStore(this.#db, 'readwrite', (rows) => { for (const row of before) if (row !== good) rows.delete([row.piece, row.seq]); }, 'profiles');
      await this.#name();
    } catch (e) {
      this.#notice(`The profile record of step ${step} wasn't kept: the browser refused it (${[e?.name, e?.message].filter(Boolean).join(': ') || e}). The last good one stays.`, 'profile_failed');
    }
  }

  /** Start fresh, this run only: the piece from its start reading zeros; the stored record stays. */
  async #fresh() {
    this.#player.start_fresh();
    this.#profile = null;
    this.#paused = true;
    this.#seek(0);
    await this.#name();
  }

  /** The viewer deletes the piece's profile records from this browser. */
  async #deleteProfile() {
    await this.#writes;
    const rows = await this.#profiles();
    await inStore(this.#db, 'readwrite', (store) => { for (const row of rows) store.delete([row.piece, row.seq]); }, 'profiles');
    await this.#name();
    this.#notice('This piece\'s profile is deleted from this browser.', 'profile_deleted');
  }

  /** The piece's newest whole profile record handed to the browser as a file, named by its SHA-256. */
  async #exportProfile() {
    await this.#writes;
    for (const row of await this.#profiles()) {
      if (!(await whole(row))) continue;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([row.bytes]));
      a.download = `${row.hash}.profile`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      return;
    }
    this.#notice('This piece keeps no profile record in this browser.', 'no_profile');
  }

  /** A profile record from a file, held to the SHA-256 its name gives and to the piece's shape; taken, it is kept as the
   * piece's newest and the piece is made again with its entry at step 0, held from its start. Refused, nothing changes. */
  async #importProfile(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const hash = /^([0-9a-f]{64})\.profile$/.exec(file.name)?.[1] ?? await sha256(bytes);
    try {
      JSON.parse(this.#player.open_profile(hash, bytes));
    } catch (e) {
      this.#notice(profileRefusal(e, hash), 'profile_refused');
      return;
    }
    const r = JSON.parse(new TextDecoder().decode(bytes));
    await (this.#writes = this.#writes.then(() => this.#keepProfile({ hash, step: r.step }, bytes)));
    this.#profile = hash;
    this.#paused = true;
    this.#seek(0);
    await this.#name();
  }

  /** The carry records the origin's storage holds that read back whole, in the order they were kept. */
  async #records() {
    const rows = this.#db ? await inStore(this.#db, 'readonly', (rows) => rows.getAll(), 'records') : [];
    const out = [];
    for (const row of rows) if (await whole(row)) out.push(row);
    return out.sort((a, b) => a.at - b.at);
  }

  /** One carry record into the store, whole or not at all: written under its SHA-256 and read back against it. A write
   * the browser refuses leaves the store as it was. */
  async #keepRecord({ hash, step, layout }, bytes) {
    try {
      if (!this.#asked) await this.#persist();
      if ((await sha256(bytes)) !== hash) throw Error(`its bytes don't hash to ${hash}`);
      await inStore(this.#db, 'readwrite', (rows) => rows.put({ hash, piece: this.#piece, step, layout, at: Date.now(), bytes }), 'records');
      const back = await inStore(this.#db, 'readonly', (rows) => rows.get(hash), 'records');
      if (!back || !(await whole(back))) {
        await inStore(this.#db, 'readwrite', (rows) => rows.delete(hash), 'records');
        throw Error("it didn't read back whole");
      }
    } catch (e) {
      this.#notice(`The record ${hash} of step ${step} wasn't kept: the browser refused it (${[e?.name, e?.message].filter(Boolean).join(': ') || e}).`, 'carry_failed');
    }
  }

  /** The piece's newest carry record handed to the browser as a file, named by its SHA-256 as the app names one. */
  async #exportRecord() {
    const row = (await this.#records()).filter((r) => r.piece === this.#piece).pop();
    if (!row) {
      this.#notice('This piece has written no carry record in this browser.', 'no_record');
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([row.bytes]));
    a.download = `${row.hash}.carry`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  }

  /** A carry record from a file, held to the SHA-256 its name gives and to the shape and layouts this piece takes; taken,
   * it is kept and the piece is made again with its entry at step 0, held from its start. Refused, nothing changes. */
  async #importRecord(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const hash = /^([0-9a-f]{64})\.carry$/.exec(file.name)?.[1] ?? await sha256(bytes);
    try {
      JSON.parse(this.#player.open_record(hash, bytes));
    } catch (e) {
      this.#notice(recordRefusal(e, hash), 'carry_refused');
      return;
    }
    const r = JSON.parse(new TextDecoder().decode(bytes));
    await (this.#writes = this.#writes.then(() => this.#keepRecord({ hash, step: r.step, layout: r.from?.layout }, bytes)));
    this.#paused = true;
    this.#seek(0);
  }

  /** A save queued for the store as its slot's next number, with the bytes it has under that number. */
  #queue(save, bytes) {
    const seq = (this.#seq.get(save.slot) ?? 0) + 1;
    this.#seq.set(save.slot, seq);
    const row = { ...save, seq, bytes: bytes(seq) };
    this.#writes = this.#writes.then(() => this.#write(row));
  }

  /** One save into its slot, whole or not at all: written, read back against its SHA-256, and only then the slot's
   * older saves but its last good one let go; an ended save leaves the slot only its end, and a slot that has ended
   * takes no later save. A write the browser refuses, for quota or any other reason, leaves the slot as it was. */
  async #write({ slot, seq, step, ended, deep_hash, bytes }) {
    try {
      const before = await this.#rows(slot);
      if (before[0]?.ended) return;
      if (!this.#asked) await this.#persist();
      const key = [this.#piece, slot, seq];
      const hash = await sha256(bytes);
      await inStore(this.#db, 'readwrite', (rows) => rows.put({ piece: this.#piece, slot, seq, hash, step, ended, deep_hash, bytes }));
      const back = await inStore(this.#db, 'readonly', (rows) => rows.get(key));
      if (!back || !(await whole(back))) {
        await inStore(this.#db, 'readwrite', (rows) => rows.delete(key));
        throw Error("it didn't read back whole");
      }
      let good = null;
      for (const row of before) if (!ended && !good && await whole(row)) good = row;
      await inStore(this.#db, 'readwrite', (rows) => { for (const row of before) if (row !== good) rows.delete([row.piece, row.slot, row.seq]); });
    } catch (e) {
      this.#notice(`The save of slot ${slot} at step ${step} wasn't written: the browser refused it (${[e?.name, e?.message].filter(Boolean).join(': ') || e}). The slot keeps its last good save.`, 'save_failed');
    }
  }

  /** The piece's first save asks the browser to keep the origin's storage persistent; the player says once when it isn't. */
  async #persist() {
    this.#asked = true;
    let kept = false;
    try { kept = await navigator.storage.persist(); } catch { /* a browser with no such ask keeps nothing persistent */ }
    if (!kept) this.#notice('Saves in this browser may be cleared. Export save keeps one in a file.', 'saves_not_persistent');
  }

  /** The viewer opens the slot's save: its newest that reads back whole. One that fails its hash is named, and the
   * slot's other save opens instead. */
  async #open() {
    for (const row of await this.#rows(this.#slot)) {
      if (await whole(row)) return this.#opened(row.hash, row.bytes);
      this.#notice(`The save ${row.hash} of slot ${row.slot} fails its hash, so it isn't opened.`, 'save_damaged');
    }
    this.#notice(`Slot ${this.#slot} holds no save in this browser.`, 'no_save');
    return null;
  }

  /** A save's bytes opened as any save opens (Logic: saves): the player then holds its state at its step, paused; a
   * save it refuses is named with what differs. */
  #opened(hash, bytes) {
    let at;
    try {
      at = JSON.parse(this.#player.open_save(hash, bytes));
    } catch (e) {
      this.#notice(refusal(e), 'save_refused');
      return null;
    }
    this.#paused = true;
    this.#seek(at.step * this.#player.step());
    return at;
  }

  /** The slot's save handed to the browser as a file, named by its SHA-256 as the app names one. */
  async #export() {
    for (const row of await this.#rows(this.#slot)) {
      if (!(await whole(row))) continue;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([row.bytes]));
      a.download = `${row.hash}.save`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      return;
    }
    this.#notice(`Slot ${this.#slot} holds no save in this browser.`, 'no_save');
  }

  /** A save from a file: opened as any save opens, then kept in its slot as its newest. A file named as an exported
   * save is held to the SHA-256 in its name. */
  async #import(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const at = this.#opened(/^([0-9a-f]{64})\.save$/.exec(file.name)?.[1] ?? await sha256(bytes), bytes);
    if (!at || !this.#db) return;
    const { slot, ended } = JSON.parse(new TextDecoder().decode(bytes.subarray(0, bytes.indexOf(10))));
    this.#queue({ slot, step: at.step, ended, deep_hash: at.deep_hash }, () => bytes);
  }

  /** The document's accessibility tree, kept as DOM beside the canvas, out of sight but read by assistive clients: the
   * document's node holding one element per node in reading order, and the live region. Text is set as text. */
  #keepTree() {
    const el = (tag, attrs) => {
      const e = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined && v !== '') e.setAttribute(k, String(v));
      return e;
    };
    const unseen = 'position:absolute;width:1px;height:1px;margin:-1px;padding:0;border:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
    const [root, ...nodes] = JSON.parse(this.#player.tree());
    if (!root) return;
    const doc = el('section', { 'data-deep-id': root.id, role: 'document', 'aria-label': root.name, 'aria-description': root.description, style: unseen });
    for (const n of nodes) {
      // A control is a Tab stop by its own role; a target a button after it; a part, label or readout an image of its role.
      if (n.control) doc.append(el('div', { 'data-deep-id': n.id, role: n.role || 'group', 'aria-label': n.name, tabindex: 0 }));
      else if (n.item !== undefined) doc.append(el('button', { 'data-deep-id': n.id, type: 'button', 'aria-label': n.name }));
      else {
        // #3236: a mark set says what it holds, and one no pick control names is a Tab stop whose rows the arrows walk.
        const part = el('div', { 'data-deep-id': n.id, role: 'img', 'aria-roledescription': n.role, 'aria-label': n.name, 'aria-description': n.value, tabindex: n.walk ? 0 : null });
        if (n.walk) this.#walkable(part, n.id);
        doc.append(part);
      }
    }
    this.#live = el('div', { 'aria-live': 'polite', role: 'status', style: unseen });
    this.append(doc, this.#live);
  }

  /** A set's reading focus (#3236): viewer state, never an entry. Focus enters at its first stop; arrows move to the next
   * or the previous stop, Home and End to the first and last; each landing is said through the live region. */
  #walkable(part, id) {
    let at = -1;
    const land = (to) => {
      const stops = JSON.parse(this.#player.walk(id));
      const next = Math.max(0, Math.min(stops.length - 1, to));
      if (!stops.length || next === at) return;
      at = next;
      part.dataset.deepFocus = stops[at].id;
      if (this.#live) this.#live.textContent = stops[at].text;
    };
    part.addEventListener('focus', () => { if (at < 0) land(0); });
    part.addEventListener('blur', () => { at = -1; });
    part.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: Infinity }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      land(to === Infinity ? JSON.parse(this.#player.walk(id)).length - 1 : to);
    });
  }

  /** The readouts of the frame drawn: each whose text differs from what was last said for it is said once, through the
   * live region; a readout first shown is read with the tree. */
  #announce() {
    if (!this.#live) return;
    const said = [];
    for (const [id, text] of Object.entries(JSON.parse(this.#player.readouts()))) {
      const was = this.#said.get(id);
      if (was !== text) this.#card?.(id, text);
      if (was !== undefined && was !== text) said.push(text);
      this.#said.set(id, text);
    }
    if (said.length) this.#live.textContent = said.join('. ');
  }

  async #disclose() {
    if (!this.#player.disclosure) return;
    const seq = ++this.#disclosing;
    for (;;) {
      const got = JSON.parse(this.#player.disclosure());
      if (seq !== this.#disclosing) return;
      if (!got.pending) return this.#line(got.line);
      await new Promise((next) => setTimeout(next, 4));
    }
  }

  #line(text) {
    const doc = this.querySelector('section[role="document"]');
    let node = doc?.querySelector('[data-deep-id="disclosure"]');
    if (!doc || text === null) return node?.remove();
    if (!node) {
      node = document.createElement('div');
      node.setAttribute('data-deep-id', 'disclosure');
      node.setAttribute('role', 'img');
      doc.append(node);
    }
    node.setAttribute('aria-label', text);
  }

  async #fetch(path, sha256) {
    const r = await fetch(path, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw Error(`the file ${path} (${sha256}) didn't arrive (${r.status}); the player doesn't start`);
    const bytes = new Uint8Array(await r.arrayBuffer());
    const got = hex(await crypto.subtle.digest('SHA-256', bytes));
    if (got !== sha256) throw Error(`the file ${path} doesn't match its SHA-256 ${sha256} (it hashes to ${got}); the player doesn't start`);
    return bytes;
  }

  async #load() {
    const can = await gate(bundle.gpu_needs);
    if (can.lacks) {
      location.replace(`./${bundle.fallback.index}`);
      return;
    }
    // Every file's stored bytes are checked against its name before any is inflated (#2892).
    const stored = [];
    for (const f of bundle.files) stored.push([f, await this.#fetch(f.path, f.sha256)]);
    const files = new Map();
    const inflating = performance.now();
    for (let i = 0; i < stored.length; i++) {
      const [f, bytes] = stored[i];
      stored[i] = null;
      files.set(f.inflated ? f.inflated.sha256 : f.sha256, f.inflated ? await inflate(f, bytes) : bytes);
    }
    this.#inflateMs = performance.now() - inflating;
    const glue = await import('deep-player-glue');
    await glue.default({ module_or_path: files.get(bundle.player.wasm) });
    for (const f of bundle.fonts) glue.provide_font(f.file, files.get(f.sha256));
    const player = new glue.Player();
    const sounds = new Set(bundle.sound ? [...bundle.sound.files, bundle.sound.module, bundle.sound.plan] : []);
    for (const [sha, bytes] of files) if (!sounds.has(sha)) player.add_file(sha, bytes);
    await this.#openSound(files);
    await this.#decodeSounds(files);
    player.levels(JSON.stringify(bundle.images));
    player.load(bundle.document, bundle.track, JSON.stringify(bundle.logic));
    if (bundle.readings) player.recorded_readings(bundle.readings);
    const gpu = await glue.open_gpu(this.#canvas, JSON.stringify(can.request));
    this.#backend = gpu.backend;
    this.#adapter = gpu.adapter;
    player.attach(gpu);
    this.#player = player;
    window.addEventListener('deep-gpu-raised', () => this.#gpuRaised());
    this.#keepTree();
    this.#duration = player.duration();
    this.#step = player.step();
    this.#stages = JSON.parse(player.stages());
    this.#markers = JSON.parse(player.markers());
    const saves = JSON.parse(player.saves());
    if (saves.slots || saves.gives || saves.takes || saves.profile) await this.#saves(saves);
    if (saves.profile && this.#db) await this.#reopen();
    this.#seek(0);
    this.#decoded = JSON.parse(player.decoded());
    if (player.takes_keys()) this.#canvas.tabIndex = 0;
    this.#ready = true;
    this.#card = figureControls(this, this.#canvas, JSON.parse(new TextDecoder().decode(files.get(bundle.document))), (id, value) => {
      if (this.#stopped) return;
      this.#player.input(id, JSON.stringify(value));
      this.#draw();
    });
    if (this.#card) for (const [id, text] of this.#said) this.#card(id, text);
    this.dispatchEvent(new Event('ready'));
    this.#link();
    this.#prompt();
    this.#watch();
  }

  /** #1042: starts asking each public source the bundle declares, and keeps each one's age in words. An ended or
   * stopped play asks nothing, and neither does a copy in a match, whose readings are its players' entries. */
  #watch() {
    for (const s of bundle.sources ?? []) {
      const shows = (s.bound.length ? s.bound : [null]).map((id) => {
        const p = document.createElement('p');
        p.setAttribute('data-deep-reading', s.reading);
        if (id) p.setAttribute('data-deep-bound', id);
        p.hidden = true;
        this.appendChild(p);
        return p;
      });
      const source = { ...s, host: new URL(s.url).host, shows, given: null, refused: false };
      this.#sources.push(source);
      const ask = async () => {
        const started = Date.now();
        if (this.#t < this.#duration && !this.#stopped && !this.#socket) await this.#ask(source).catch(() => {});
        setTimeout(ask, Math.max(0, started + s.every * 1000 - Date.now()));
      };
      ask();
    }
    if (this.#sources.length) setInterval(() => this.#ages(), 1000);
  }

  /** One ask of a public source: the number, or numbers, at its path in the JSON it answers, as a reading whose as-of
   * time is its arrival. Any other answer gives no value. */
  async #ask(source) {
    const r = await fetch(source.url, { credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error' });
    if (!r.ok) return;
    let value = await r.json();
    for (const key of source.path ? source.path.split('/') : []) value = value?.[key];
    const numbers = Array.isArray(value) ? value : [value];
    if (!numbers.length || !numbers.every((n) => typeof n === 'number' && Number.isFinite(n))) return;
    const asOf = Date.now() * 1000;
    try {
      this.#player.reading(source.reading, JSON.stringify(value), asOf);
    } catch (e) {
      if (!source.refused) this.#notice(`The piece didn't take the value ${JSON.stringify(value)} from ${source.host}: ${String(e?.message ?? e).split('\n')[0]}`, 'reading');
      source.refused = true;
      return;
    }
    source.given = { value, asOf };
    this.#ages();
    try {
      this.#draw();
    } catch (e) {
      this.#stop(e);
    }
  }

  /** Each source's last value as the page shows it: the value, the host it came from and, in a `<time>` at its as-of
   * time, its age in the words a stale value's age takes on the canvas. Only the words change while it ages. */
  #ages() {
    for (const s of this.#sources) {
      if (!s.given) continue;
      const age = Math.max(0, Math.floor((Date.now() - s.given.asOf / 1000) / 1000));
      const words = age < 60 ? `${age} s old` : age < 3600 ? `${Math.floor(age / 60)} min old` : `${Math.floor(age / 3600)} h old`;
      const at = new Date(s.given.asOf / 1000).toISOString();
      for (const p of s.shows) {
        const time = p.querySelector('time');
        if (time?.dateTime === at) {
          if (time.textContent !== words) time.textContent = words;
          continue;
        }
        const now = document.createElement('time');
        now.dateTime = at;
        now.textContent = words;
        p.replaceChildren(`${JSON.stringify(s.given.value)} from ${s.host}, `, now);
        p.hidden = false;
      }
    }
  }

  /** The place the page's link names, once ready: a time, a marker or a stage; anything else opens at the start. */
  #link() {
    const fragment = decodeURIComponent(location.hash.replace(/^#/, ''));
    // A match's link names no place in the piece: its fragment is the Join's.
    if (!fragment || fragment.startsWith('match=')) return;
    const [key, value] = [fragment.slice(0, fragment.indexOf('=')), fragment.slice(fragment.indexOf('=') + 1)];
    const t = key === 't' && /^\d+(\.\d+)?$/.test(value) ? Number(value) : null;
    const at = t !== null && t <= this.#duration ? t
      : key === 'marker' ? this.#markers.find((m) => m.id === value)?.t
      : key === 'stage' ? this.#stages.find((s) => s.id === value)?.t
      : undefined;
    if (fragment.indexOf('=') < 0 || at === undefined || at === null) {
      this.#notice(`The link's fragment "${fragment}" isn't a time, a marker or a stage of this piece; it opens at the start.`);
      return;
    }
    this.#seek(at);
  }

  /** The player's own Join prompt, for a piece whose net item declares a relay: drawn by the player, never the piece.
   * It names the relay host and says who sees the copy's network address; a refused Join says why on it. */
  #prompt() {
    const p = this.#player.join_prompt ? JSON.parse(this.#player.join_prompt()) : null;
    if (!p) return;
    if (!this.#join) {
      this.#join = document.createElement('div');
      this.#join.setAttribute('role', 'group');
      this.#join.setAttribute('style', 'position:fixed;left:12px;bottom:12px;max-width:560px;padding:10px 12px;background:#1b1b20;color:#e8e8ec;border:1px solid #55555f;border-radius:6px');
      const text = document.createElement('p');
      text.setAttribute('style', 'margin:0 0 8px');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Join';
      // Only a person's click joins: an event a script dispatched carries no user activation and is left alone.
      button.addEventListener('click', (e) => { if (e.isTrusted && navigator.userActivation?.isActive !== false) this.#joinMatch(); });
      this.#join.append(text, button);
      this.appendChild(this.#join);
    }
    this.#join.setAttribute('data-deep-join', p.state);
    this.#join.firstChild.textContent = p.text;
    this.#join.lastChild.hidden = p.state !== 'open';
    this.#startPrompt();
  }

  /** #278: the player's own Start, for the first player of a room once enough copies have joined, and again after a
   * match finished: drawn by the player, never the piece, and pressed only by a person's click. */
  #startPrompt() {
    const p = this.#player.start_prompt ? JSON.parse(this.#player.start_prompt()) : null;
    if (!p) { this.#start?.remove(); this.#start = null; if (this.#join) this.#join.hidden = false; return; }
    if (!this.#start) {
      this.#start = document.createElement('div');
      this.#start.setAttribute('role', 'group');
      this.#start.setAttribute('style', 'position:fixed;left:12px;bottom:12px;max-width:560px;padding:10px 12px;background:#1b1b20;color:#e8e8ec;border:1px solid #55555f;border-radius:6px');
      const text = document.createElement('p');
      text.setAttribute('style', 'margin:0 0 8px');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Start';
      // Only a person's click starts the match: an event a script dispatched carries no user activation.
      button.addEventListener('click', (e) => {
        if (!e.isTrusted || navigator.userActivation?.isActive === false) return;
        const begin = this.#player.press_start(crypto.getRandomValues(new Uint8Array(16)));
        if (begin && this.#socket?.readyState === WebSocket.OPEN) this.#socket.send(begin);
        this.#startPrompt();
      });
      this.#start.append(text, button);
      this.appendChild(this.#start);
    }
    this.#join.hidden = true;
    this.#start.setAttribute('data-deep-start', p.state);
    this.#start.firstChild.textContent = p.text;
    this.#start.lastChild.hidden = p.state !== 'open';
  }

  /** A person clicked Join: the one connection the piece declares, the viewer's browser's own, with no credential. */
  #joinMatch() {
    if (this.#socket) return;
    const opened = JSON.parse(this.#player.join(location.href, crypto.getRandomValues(new Uint8Array(16))));
    this.#prompt();
    if (!opened.url) return;
    // #277: a piece whose rules play a changed seat asks for relay@2 by the subprotocol.
    const ws = new WebSocket(opened.url, opened.protocols ?? []);
    ws.binaryType = 'arraybuffer';
    this.#socket = ws;
    let timer = 0;
    let lagsDue = 0;
    // #277: relay@2's messages and the frames of other players' messages the copy forwards.
    const sends = () => {
      if (ws.readyState !== WebSocket.OPEN) return;
      const s = JSON.parse(this.#player.net_sends());
      for (const c of s.controls) ws.send(c);
      for (const f of s.frames) ws.send(new Uint8Array(f.match(/../g).map((h) => parseInt(h, 16))));
    };
    const tick = () => {
      const now = performance.now();
      const frame = this.#player.net_tick(now);
      if (frame.length && ws.readyState === WebSocket.OPEN) ws.send(frame);
      sends();
      this.#notify(this.#player.net_waiting(now));
      if (now >= lagsDue && this.#player.net_overlay) { lagsDue = now + 1000; this.#lags(JSON.parse(this.#player.net_overlay(now))); }
      // #278: a room's match that finished leaves the connection open, and the first player's Start shows again.
      if (this.#start === null && this.#player.start_prompt && this.#player.start_prompt() !== 'null') this.#prompt();
      if (this.#player.net_ended()) { clearInterval(timer); ws.close(); this.#notify(0); this.#lags([]); this.#prompt(); }
    };
    // #277: a page about to be hidden says its copy is absent, at once; shown again, it catches up.
    const shown = () => {
      const frame = this.#player.net_visible(document.visibilityState === 'hidden', performance.now());
      if (frame.length && ws.readyState === WebSocket.OPEN) ws.send(frame);
      sends();
    };
    ws.addEventListener('message', (e) => {
      const now = performance.now();
      if (typeof e.data === 'string') {
        const answer = JSON.parse(this.#player.net_control(e.data, now));
        if (answer.send) ws.send(answer.send);
        if (answer.close) ws.close();
        this.#prompt();
      } else {
        // What arrived may let steps run: their messages go out at once, one frame a match step at most.
        this.#player.net_receive(new Uint8Array(e.data), now);
        tick();
      }
      sends();
    });
    // #551: a person's keys while the match plays are entries of this copy's player, on each control whose keys name
    // them; a key a script dispatched is left alone.
    const keys = (e) => { if (e.isTrusted && this.#player.net_key(e.key)) e.preventDefault(); };
    ws.addEventListener('open', () => { timer = setInterval(tick, 8); window.addEventListener('keydown', keys); document.addEventListener('visibilitychange', shown); });
    ws.addEventListener('close', () => { clearInterval(timer); window.removeEventListener('keydown', keys); document.removeEventListener('visibilitychange', shown); this.#player.net_disconnected(); this.#notify(0); this.#lags([]); this.#prompt(); });
  }

  #lags(rows) {
    if (!rows.length) { this.#lagging?.remove(); this.#lagging = null; return; }
    if (!this.#lagging) {
      this.#lagging = document.createElement('p');
      this.#lagging.setAttribute('data-deep-overlay', '');
      this.#lagging.setAttribute('role', 'status');
      this.#lagging.setAttribute('style', 'position:fixed;right:12px;top:12px;margin:0;padding:6px 10px;white-space:pre;background:#1b1b20;color:#e8e8ec;border:1px solid #55555f;border-radius:6px');
      this.appendChild(this.#lagging);
    }
    this.#lagging.textContent = rows.map((r) => `Player ${r.player}  ${Math.round(r.lag)} ms`).join('\n');
  }

  /** The waiting notice, the player's own: shown once this copy has waited 0.25 s for a player's message. */
  #notify(player) {
    if (!player) { this.#waiting?.remove(); this.#waiting = null; return; }
    if (!this.#waiting) {
      this.#waiting = document.createElement('p');
      this.#waiting.setAttribute('data-deep-waiting', '');
      this.#waiting.setAttribute('role', 'status');
      this.#waiting.setAttribute('style', 'position:fixed;right:12px;bottom:12px;margin:0;padding:6px 10px;background:#1b1b20;color:#e8e8ec;border:1px solid #55555f;border-radius:6px');
      this.appendChild(this.#waiting);
    }
    this.#waiting.textContent = `Waiting for player ${player}.`;
  }

  #seek(seconds) {
    const t = Math.min(Math.max(0, Number.isFinite(seconds) ? seconds : 0), this.#duration);
    this.#t = t;
    if (!this.#paused) this.#hear();
    this.#draw();
    this.#away(true);
    this.dispatchEvent(new Event('timeupdate'));
  }

  #draw() {
    this.#player.frame(this.#t);
    if (this.#db) this.#due();
    if (this.#player.draw()) {
      this.#frames += 1;
      if (this.#firstFrameMs === null) this.#firstFrameMs = performance.now();
    }
    this.#announce();
    this.#disclose();
    this.#overlay();
    this.#staged();
  }

  #staged() {
    const now = this.#stages.filter((s) => s.t <= this.#t).pop()?.id ?? null;
    if (now !== this.#stage) {
      this.#stage = now;
      this.dispatchEvent(new Event('stagechange'));
    }
  }

  #actionKey(e, down) {
    if (!e.isTrusted || e.repeat || this.#socket || !this.#ready) return;
    if (down && (this.#paused || this.measure)) return;
    if (!down) this.#keysDown.delete(e.code);
    if (!this.#player.action_key(e.code, down)) return;
    if (down) this.#keysDown.add(e.code);
    e.preventDefault();
  }

  #releaseKeys() {
    const held = [...this.#keysDown];
    this.#keysDown.clear();
    if (this.#socket || !this.#ready) return;
    for (const code of held) this.#player.action_key(code, false);
  }

  #pads() {
    const pads = navigator.getGamepads?.() ?? [];
    for (const slot of this.#standardSlots) {
      if (pads[slot]?.mapping === 'standard') continue;
      this.#standardSlots.delete(slot);
      this.#player.pad_gone(slot);
    }
    for (const pad of pads) {
      if (!pad) continue;
      if (pad.mapping !== 'standard') {
        if (!this.#unmapped.has(pad.id)) this.#raised.push({ reading: 'control.pad_unmapped', id: pad.id });
        this.#unmapped.add(pad.id);
        continue;
      }
      const buttons = pad.buttons.slice(0, 16).map((b) => b.value);
      const axes = pad.axes.slice(0, 4);
      this.#standardSlots.add(pad.index);
      this.#player.pad(pad.index, Float64Array.from(buttons), Float64Array.from(axes));
    }
    this.#player.pads_due();
  }

  #clock(now) {
    const heard = this.#heard && this.#sound.ctx.state === 'running' && this.#heard;
    const t = heard ? heard.t + Math.max(0, this.#sound.ctx.currentTime - heard.at) : this.#t + (now - this.#last) / 1000;
    return Math.min(t, this.#duration);
  }

  #tick(now) {
    if (this.#paused) return;
    const dt = (now - this.#last) / 1000;
    this.#last = now;
    const heard = this.#heard && this.#sound.ctx.state === 'running' && this.#heard;
    const t = heard ? heard.t + Math.max(0, this.#sound.ctx.currentTime - heard.at) : this.#t + dt;
    this.#t = Math.min(t, this.#duration);
    try {
      this.#draw();
      this.#pads();
    } catch (e) {
      this.#stop(e);
      return;
    }
    this.dispatchEvent(new Event('timeupdate'));
    if (this.#t >= this.#duration) {
      this.#paused = true;
      this.#hush();
      this.dispatchEvent(new Event('ended'));
      return;
    }
    this.#run();
  }

  /** A throw from the core while the piece plays (#2856), which the player can't recover from: the play stops there,
   * paused, asking for no further frame and firing no `ended`, and the canvas keeps its last frame. One notice names
   * the step the player held and the failure's first line, and probe() reads them as `stopped`. */
  #stop(e) {
    this.#paused = true;
    this.#away(true);
    this.#hush();
    this.#stopped = { step: this.#held(), message: String(e?.message ?? e).split('\n')[0] };
    this.#notice(`The piece stopped at step ${this.#stopped.step}: ${this.#stopped.message}`, 'stopped');
  }

  /** The step the player holds: the core's own count, or, from a core that no longer answers, the step of the time
   * the player last asked it for. */
  #held() {
    try {
      return JSON.parse(this.#player.probe()).step;
    } catch {
      return Math.floor(this.#t / this.#step + 1e-9);
    }
  }
}

customElements.define('deep-player', DeepPlayer);
