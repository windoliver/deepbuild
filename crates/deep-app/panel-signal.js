import { View as KitView } from "gpui-kit";
import { signal_new, signal_get, signal_set, signal_marks } from "deepbuild";

const BOUND = "\u0002";
const READ = "\u0003";
let rendering = false;
let read = null;

class Signal {
  constructor(initial) {
    this.id = signal_new(initial);
  }

  get value() {
    if (rendering) read = this.id;
    return signal_get(this.id, rendering);
  }

  set value(next) {
    signal_set(this.id, next);
  }
}

const signal = (initial) => new Signal(initial);

const marked = (child) => {
  if (child instanceof Signal) {
    const text = String(signal_get(child.id));
    return rendering && signal_marks() ? `${BOUND}${child.id}${BOUND}${text}` : text;
  }
  const kind = typeof child;
  if (read === null || (kind !== "string" && kind !== "number")) return child;
  const id = read;
  read = null;
  return signal_marks() ? `${READ}${id}${READ}${String(child)}` : child;
};

const bind = (methods) => {
  if (methods.child.binds) return;
  const child = methods.child;
  const children = methods.children;
  methods.child = function (each) {
    return child.call(this, marked(each));
  };
  methods.children = function (list) {
    return children.call(this, Array.from(list, marked));
  };
  methods.child.binds = true;
};

class View extends KitView {
  constructor(props) {
    super(props);
    const render = this.render;
    if (typeof render !== "function") return;
    this.render = function (cx) {
      rendering = true;
      read = null;
      try {
        return render.call(this, cx);
      } finally {
        rendering = false;
        read = null;
      }
    };
  }
}

export { View, signal };
