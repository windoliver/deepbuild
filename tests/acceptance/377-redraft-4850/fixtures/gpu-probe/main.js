import * as panel from "@deepbuild/panel";
import { View, div } from "@deepbuild/panel";

const WORDS = new RegExp("gpu|wgpu|metal|iosurface|surface|texture|drawable|framebuffer|swapchain", "i");

function membersOf(value) {
  if ((typeof value !== "object" && typeof value !== "function") || value === null) return [];
  return Object.getOwnPropertyNames(value);
}

function search(lines, where, named) {
  for (const [name, value] of named) {
    if (WORDS.test(name)) lines.push("found:" + where + ":" + name);
    for (const member of membersOf(value)) {
      if (WORDS.test(member)) lines.push("found:" + where + ":" + name + "." + member);
    }
  }
  lines.push(where + ":checked");
}

function probe(cx) {
  const lines = [];
  search(lines, "global", Object.getOwnPropertyNames(globalThis).map((name) => [name, globalThis[name]]));
  const nav = globalThis.navigator;
  lines.push(nav !== undefined && nav !== null && nav.gpu !== undefined ? "found:navigator.gpu" : "navigator.gpu:absent");
  search(lines, "module:@deepbuild/panel", Object.keys(panel).map((name) => [name, panel[name]]));
  if (typeof cx === "object" && cx !== null) search(lines, "cx", membersOf(cx).map((name) => [name, cx[name]]));
  search(lines, "element", membersOf(Object.getPrototypeOf(div())).map((name) => [name, null]));
  lines.push("probe:done");
  return lines;
}

export default class GpuProbe extends View {
  init(props, cx) {
    this.lines = probe(cx);
  }

  render() {
    let column = div().size_full().p(8);
    for (const line of this.lines) column = column.child(div().child(line));
    return column;
  }
}
