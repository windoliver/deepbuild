const KINDS = ["text", "div", "h_flex", "v_flex", "svg", "Button", "Input", "Label", "Badge", "Canvas", "Menu", "List", "DataTable"];
const OPS = [
  "id", "size_full", "w", "h", "w_full", "h_full", "min_w", "min_h", "max_w", "max_h", "size", "p", "px", "py", "pt", "pb",
  "pl", "pr", "m", "mx", "my", "gap", "flex", "flex_1", "flex_col", "flex_row", "flex_wrap", "items_center", "items_start",
  "items_end", "justify_center", "justify_between", "justify_start", "justify_end", "absolute", "relative", "left", "top",
  "right", "bottom", "inset", "bg", "text_color", "border", "border_color", "rounded", "opacity", "text_sm", "text_xs",
  "text_lg", "text_size", "text_right", "text_center", "font_semibold", "font_bold", "overflow_hidden", "overflow_y_scroll",
  "accessibility_label", "role", "tab_stop", "tab_index", "track_focus", "on_click", "on_mouse_down", "on_mouse_up",
  "on_mouse_move", "on_key_down", "hover", "path", "secondary", "masked", "disabled", "count", "max", "dot", "color",
  "placeholder", "label", "selected", "rows", "column", "row_height", "flex_shrink_0", "input", "value", "items",
  "transition", "spring",
];
const HANDLERS = new Set(["on_click", "on_mouse_down", "on_mouse_up", "on_mouse_move", "on_key_down"]);
const BOUND = "\u0002";
const READ = "\u0003";
const FOLD = "\u0001";
const LIGHT = {
  background: "#ffffff", foreground: "#111111", primary: "#2563eb", primary_foreground: "#ffffff", muted: "#f4f4f5",
  border: "#e4e4e7", surface: "#fafafa", destructive: "#dc2626",
};

let handlers = [];
let focuses = [];
let timers = [];
let effects = [];
let now = 0;
let handles = 0;
let notified = false;
let data = {};
let slots = Object.create(null);
let root = null;
let view = null;
let values = [];
let readInRender = new Set();
let rendering = false;
let read = null;
let inputs = new Map();

class Element {
  constructor(kind) {
    this.k = kind;
    this.s = [];
    this.c = [];
  }
  child(x) {
    x = marked(x);
    if (x instanceof View) x = x.render(cx);
    if (x !== null && x !== undefined && x !== false) this.c.push(x instanceof Element ? x : String(x));
    return this;
  }
  children(list) {
    for (const x of Array.from(list)) this.child(x);
    return this;
  }
  when(test, then) {
    return test ? then(this) : this;
  }
  hover(style) {
    if (typeof style === "function") style(new Element(1));
    return this;
  }
  active(style) {
    return this.hover(style);
  }
  transition(prop, options) {
    return this.op("transition", JSON.stringify([prop, options ?? {}]));
  }
  spring(prop, options) {
    return this.op("spring", JSON.stringify([prop, options ?? {}]));
  }
  op(name, value) {
    this.s.push(OPS.indexOf(name), value);
    return this;
  }
}

OPS.forEach((name, op) => {
  if (Element.prototype[name]) return;
  Element.prototype[name] = function (...args) {
    let value = args[args.length - 1];
    if (HANDLERS.has(name)) {
      const run = args.find((arg) => typeof arg === "function");
      handlers.push(run);
      value = { handler: handlers.length - 1 };
    } else if (value instanceof FocusHandle) {
      value = value.id;
    }
    this.s.push(op, value === undefined || value === null ? true : value);
    return this;
  };
});

class FocusHandle {
  constructor() {
    this.id = ++handles;
  }
  focus() {
    focuses.push(this.id);
  }
}

class Signal {
  constructor(initial) {
    this.id = values.length;
    values.push(initial);
  }
  get value() {
    if (rendering) {
      read = this.id;
      readInRender.add(this.id);
    }
    return values[this.id];
  }
  set value(next) {
    values[this.id] = next;
  }
}

const shown = (value) => (typeof value === "string" ? value : typeof value === "number" && Number.isInteger(value) ? value.toFixed(0) : String(value));

function marked(child) {
  if (child instanceof Signal) {
    const text = shown(values[child.id]);
    return rendering && data.marks ? `${BOUND}${child.id}${BOUND}${text}` : text;
  }
  const kind = typeof child;
  if (read === null || (kind !== "string" && kind !== "number")) return child;
  const id = read;
  read = null;
  return data.marks ? `${READ}${id}${READ}${String(child)}` : child;
}

const element = (kind) => () => new Element(KINDS.indexOf(kind));

export const div = element("div");
export const h_flex = element("h_flex");
export const v_flex = element("v_flex");
export const svg = element("svg");
export const Button = { new: (id) => new Element(KINDS.indexOf("Button")).id(id) };
export const Label = { new: (text) => new Element(KINDS.indexOf("Label")).child(text) };
export const Badge = { new: () => new Element(KINDS.indexOf("Badge")) };
export const Input = {
  new: (state) => {
    const field = new Element(KINDS.indexOf("Input")).placeholder(state?.placeholder ?? "");
    return state?.id ? field.input(state.id).value(state.text) : field;
  },
};
export const List = { new: (id) => new Element(KINDS.indexOf("List")).id(id) };
export const DataTable = { new: (id) => new Element(KINDS.indexOf("DataTable")).id(id) };
Element.prototype.columns = function (names) {
  for (const name of names) this.column(String(name));
  return this;
};
Element.prototype.render_row = function () {
  throw new TypeError("render_row is refused: a List or DataTable builds its rows natively from its data columns, with no script call a row");
};
export const InputState = {
  new: (options = {}) => {
    const state = {
      id: inputs.size + 1,
      placeholder: options.placeholder ?? "",
      text: "",
      listeners: [],
      value() {
        return this.text;
      },
      on(event, run) {
        if (event === "change") this.listeners.push(run);
        return this;
      },
    };
    inputs.set(state.id, state);
    return state;
  },
};

export const CanvasScene = () => ({
  items: {},
  set(id, list) {
    this.items[String(id)] = Array.from(list, Number);
  },
});
export class Canvas {
  constructor(scene, color) {
    const drawn = new Element(KINDS.indexOf("Canvas")).items(JSON.stringify(scene?.items ?? {}));
    return color === undefined ? drawn : drawn.color(color);
  }
}

export const DockArea = {
  register_panel(name, Panel) {
    slots[String(name)] = Panel;
  },
};

export const signal = (initial) => new Signal(initial);

const fed = (name) => {
  if (data[name] === undefined || data[name] === null) throw new Error("the app hasn't read the record from the hub yet");
  return data[name];
};
export const needs_you = () => fed("needs_you");
export const sessions = () => fed("sessions");
export const quotes = () => fed("quotes");
export const rebuild_count = () => data.rebuild_count ?? 0;
export const fold = (...parts) => parts.slice(0, 3).map((part) => `${FOLD}${String(part)}`).join("");

const DRAG_PX = 3;
const MENUS = new Map();

export class Menu {
  constructor(id, { label, rows = [] }) {
    let s = MENUS.get(id);
    if (!s) {
      s = { open: false, origin: null, rowUp: null, hi: -1, shade: null };
      MENUS.set(id, s);
    }
    const close = () => {
      s.open = false;
      s.origin = null;
      s.rowUp = null;
      s.hi = -1;
    };
    const pick = (row, cx) => {
      close();
      cx.notify();
      if (row.on_pick) row.on_pick(cx);
    };
    const trigger = div()
      .id(`${id}-trigger`)
      .tab_index(0)
      .px(8)
      .py(4)
      .child(label)
      .on_mouse_down("left", (event, cx) => {
        if (s.open) {
          close();
        } else {
          s.open = true;
          s.hi = -1;
          s.rowUp = null;
          s.origin = event.position;
        }
        cx.notify();
      })
      .on_key_down((event, cx) => {
        const key = event.key;
        if (!s.open) {
          if (key === "enter" || key === "space") {
            s.open = true;
            s.hi = -1;
            cx.notify();
          }
          return;
        }
        s.shade = cx.theme().colors.border;
        if (key === "escape") close();
        else if (key === "down") s.hi = Math.min(rows.length - 1, s.hi + 1);
        else if (key === "up") s.hi = Math.max(0, s.hi - 1);
        else if (key === "enter" && s.hi >= 0 && !rows[s.hi].disabled) return pick(rows[s.hi], cx);
        else return;
        cx.notify();
      });
    const release = (event, cx) => {
      const origin = s.origin;
      s.origin = null;
      if (!s.open || !origin || !event.position) return;
      const dragged = Math.hypot(event.position.x - origin.x, event.position.y - origin.y) > DRAG_PX;
      if (!dragged && !data.menu_release_always) return;
      const row = s.rowUp;
      s.rowUp = null;
      if (row && !row.disabled) pick(row, cx);
      else {
        close();
        cx.notify();
      }
    };
    const menu = v_flex().id(id).size_full().child(trigger).on_mouse_up("left", release);
    if (s.open && s.origin) {
      menu.child(div().absolute().top(-4000).left(-4000).w(8000).h(8000).on_mouse_up("left", release));
    }
    if (s.open) {
      rows.forEach((row, at) => {
        let item = div()
          .id(`${id}-${row.id}`)
          .px(8)
          .py(4)
          .child(row.label)
          .on_mouse_up("left", () => {
            s.rowUp = row;
          });
        if (at === s.hi) item = item.bg(s.shade);
        if (!row.disabled) item = item.on_click((_event, cx) => pick(row, cx));
        menu.child(item);
      });
    }
    return menu;
  }
}

export class View {
  constructor(props) {
    this.props = props;
  }
  init() {}
  render() {
    return div();
  }
  notify() {
    notified = true;
  }
}

const task = (ms, run, every) => {
  const timer = { at: now + Math.max(0, Number(ms) || 0), every: every ? Math.max(1, Number(ms) || 0) : 0, run, cancelled: false };
  timers.push(timer);
  return {
    cancel() {
      timer.cancelled = true;
    },
  };
};

const cx = {
  focus_handle: () => new FocusHandle(),
  timer: { after: (ms, run) => task(ms, run, false), every: (ms, run) => task(ms, run, true) },
  notify() {
    notified = true;
  },
  theme: () => ({ colors: { ...LIGHT, ...(data.theme ?? {}) } }),
  stop_propagation() {},
  write_to_clipboard(text) {
    effects.push({ clipboard: String(text) });
  },
  new(Panel, props = {}) {
    const made = new Panel(props);
    made.init(props, cx);
    return made;
  },
};

globalThis.window = {
  activate_window() {
    effects.push({ activate: true });
  },
};

const mounted = (Panel, props) => {
  if (typeof Panel !== "function") throw new TypeError("a panel's main.js exports a View class as its default");
  const made = new Panel(props);
  made.init(props, cx);
  return made;
};

const told = (value) => {
  const out = { value: value ?? null, effects, notified, focuses, timers: timers.some((t) => !t.cancelled) };
  effects = [];
  focuses = [];
  notified = false;
  return out;
};

const ready = () => {
  if (view === null) view = mounted(root, {});
  return view;
};

globalThis.__panel = {
  mount(Panel) {
    if (typeof Panel !== "function") throw new TypeError("a panel's main.js exports a View class as its default");
    root = Panel;
    return Panel;
  },
  draw() {
    ready();
    handlers = [];
    rendering = true;
    read = null;
    try {
      const tree = view.render(cx);
      return tree instanceof Element ? tree : div().child(tree);
    } finally {
      rendering = false;
      read = null;
    }
  },
  press(index, event) {
    const run = handlers[index];
    if (typeof run !== "function") throw new RangeError(`no handler ${index} on the last tree`);
    notified = false;
    run(event ?? {}, cx);
    return notified;
  },
  advance(ms) {
    now += ms;
    notified = false;
    const due = timers.filter((t) => t.at <= now && !t.cancelled);
    timers = timers.filter((t) => (t.at > now || t.every) && !t.cancelled);
    for (const t of due) {
      if (t.every) t.at += t.every * Math.max(1, Math.ceil((now - t.at + 1) / t.every));
      t.run(cx);
    }
    return notified;
  },
  ask(text) {
    const asked = JSON.parse(text);
    if (asked.data) Object.assign(data, asked.data);
    if (asked.mount) {
      const { slot, props = {} } = asked.mount;
      timers = [];
      if (slot !== undefined && slot !== null) {
        if (!slots[slot]) throw new Error(`the panel registers no view for the slot ${slot}`);
        view = mounted(slots[slot], props);
      } else {
        view = mounted(root, props);
      }
    }
    if (!asked.mount) ready();
    if (asked.advance !== undefined) return JSON.stringify(told(__panel.advance(asked.advance)));
    if (asked.press !== undefined) {
      return JSON.stringify(told(__panel.press(asked.press, asked.event)));
    }
    if (asked.type) {
      const state = inputs.get(asked.type.input);
      if (!state) throw new RangeError(`no input ${asked.type.input}`);
      state.text = String(asked.type.text);
      for (const run of state.listeners) run({ value: state.text }, cx);
    }
    if (asked.write) {
      const at = asked.write.signal;
      if (!(at in values)) throw new RangeError(`no signal ${at}`);
      const changed = JSON.stringify(values[at]) !== JSON.stringify(asked.write.value);
      values[at] = asked.write.value;
      return JSON.stringify(told({ changed, text: shown(values[at]), read: readInRender.has(at) }));
    }
    if (asked.signals) {
      return JSON.stringify(told(values.map((value, at) => ({ text: shown(value), read: readInRender.has(at) }))));
    }
    return JSON.stringify(told({ slots: Object.keys(slots) }));
  },
};
