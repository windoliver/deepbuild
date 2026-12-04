const KINDS = ["text", "div", "h_flex", "v_flex", "svg", "Button", "Input", "Label", "Badge", "Canvas", "Menu", "List", "DataTable"];
const OPS = [
  "id", "size_full", "w", "h", "w_full", "h_full", "min_w", "min_h", "max_w", "max_h", "size", "p", "px", "py", "pt", "pb",
  "pl", "pr", "m", "mx", "my", "gap", "flex", "flex_1", "flex_col", "flex_row", "flex_wrap", "items_center", "items_start",
  "items_end", "justify_center", "justify_between", "justify_start", "justify_end", "absolute", "relative", "left", "top",
  "right", "bottom", "inset", "bg", "text_color", "border", "border_color", "rounded", "opacity", "text_sm", "text_xs",
  "text_lg", "text_size", "text_right", "text_center", "font_semibold", "font_bold", "overflow_hidden", "overflow_y_scroll",
  "accessibility_label", "role", "tab_stop", "tab_index", "track_focus", "on_click", "on_mouse_down", "on_mouse_up",
  "on_mouse_move", "on_key_down", "hover", "path", "secondary", "masked", "disabled", "count", "max", "dot", "color",
  "placeholder", "label", "selected", "rows", "column", "row_height",
];
const HANDLERS = new Set(["on_click", "on_mouse_down", "on_mouse_up", "on_mouse_move", "on_key_down"]);

let handlers = [];
let focuses = [];
let timers = [];
let now = 0;
let handles = 0;

class Element {
  constructor(kind) {
    this.k = kind;
    this.s = [];
    this.c = [];
  }
  child(x) {
    if (x !== null && x !== undefined && x !== false) this.c.push(x instanceof Element ? x : String(x));
    return this;
  }
  children(list) {
    for (const x of list) this.child(x);
    return this;
  }
  when(test, then) {
    return test ? then(this) : this;
  }
}

OPS.forEach((name, op) => {
  Element.prototype[name] = function (value) {
    if (HANDLERS.has(name)) {
      handlers.push(value);
      value = { handler: handlers.length - 1 };
    } else if (value instanceof FocusHandle) {
      value = value.id;
    }
    this.s.push(op, value === undefined ? true : value);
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

const element = (kind) => () => new Element(KINDS.indexOf(kind));

export const div = element("div");
export const h_flex = element("h_flex");
export const v_flex = element("v_flex");
export const svg = element("svg");
export const Button = { new: (id) => new Element(KINDS.indexOf("Button")).id(id) };
export const Label = { new: (text) => new Element(KINDS.indexOf("Label")).child(text) };
export const Badge = { new: () => new Element(KINDS.indexOf("Badge")) };
export const Input = { new: (state) => new Element(KINDS.indexOf("Input")).placeholder(state?.placeholder ?? "") };
export const List = { new: (id) => new Element(KINDS.indexOf("List")).id(id) };
export const DataTable = { new: (id) => new Element(KINDS.indexOf("DataTable")).id(id) };
Element.prototype.columns = function (names) {
  for (const name of names) this.column(String(name));
  return this;
};
Element.prototype.render_row = function () {
  throw new TypeError("render_row is refused: a List or DataTable builds its rows natively from its data columns, with no script call a row");
};
export const InputState = { new: (options = {}) => ({ placeholder: options.placeholder ?? "", value: "" }) };

export class View {
  constructor(props) {
    this.props = props;
  }
  init() {}
  render() {
    return div();
  }
  notify() {}
}

const cx = {
  focus_handle: () => new FocusHandle(),
  timer: { after: (ms, run) => timers.push({ at: now + ms, run }) },
  notify() {},
};

globalThis.__panel = {
  mount(Panel) {
    const view = new Panel({});
    view.init({}, cx);
    return view;
  },
  draw(view) {
    handlers = [];
    const tree = view.render(cx);
    return tree instanceof Element ? tree : div().child(tree);
  },
  press(index) {
    const run = handlers[index];
    if (typeof run !== "function") throw new RangeError(`no handler ${index} on the last tree`);
    run({}, cx);
  },
  advance(ms) {
    now += ms;
    const due = timers.filter((t) => t.at <= now);
    timers = timers.filter((t) => t.at > now);
    for (const t of due) t.run(cx);
  },
  focuses() {
    const out = focuses;
    focuses = [];
    return out;
  },
};
