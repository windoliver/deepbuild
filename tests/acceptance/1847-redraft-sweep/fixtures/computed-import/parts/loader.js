const toolkit = ["gpui", "component"].join("-");

export function later() {
  return import(toolkit);
}
