import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { expect, test } from 'vitest';
import { REPO } from '../380/helpers.ts';

const { stripRust } = await import(new URL('../../../scripts/rust-source.mjs', import.meta.url).href) as {
  stripRust: (source: string, options?: { literals: [number, number][] }) => string;
};

type Sources = ReadonlyMap<string, string>;
interface Fn { path: string; name: string; from: number; to: number }
interface Call { path: string; callee: string }

const APP = 'crates/deep-app/';
const LOOK_READER = `${APP}src/chrome.rs`;
const SHELL_MARKS = 'crates/deep-shell/src/ui/marks.rs';
const SHADER_FILE = /\.(wgsl|metal|metallib|hlsl|glsl|spv)\b/;
const SHADER_TEXT = /@(vertex|fragment|compute)\b|@(group|binding|builtin|location|workgroup_size)\s*\(|\bmetal_stdlib\b|\bgl_Position\b|\bSV_(Position|Target)/;
const GPU_PROGRAM = /\b(create_shader_module\w*|ShaderModule\w*|ShaderSource|include_(wgsl|spirv)|\w*(Render|Compute|Mesh)Pipeline\w*|\w*(render|compute|mesh)_pipeline\w*|set_pipeline|dispatch_workgroups\w*|draw_(indexed|indirect)\w*|new_?[Ll]ibrary_?[Ww]ith\w*)\b/g;
const SHELL_PAINTER = /\.paint_(quad|path|shadows|image|glyph)$/;
const CANVAS_STROKE = /^deep_canvas_marks::path::\w+$/;

const appFiles = readdirSync(join(REPO, APP), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => relative(REPO, join(entry.parentPath, entry.name)));
const shipped: Sources = new Map([...appFiles, SHELL_MARKS].map((path) => [path, readFileSync(join(REPO, path), 'utf8')]));
const withFiles = (files: Record<string, string>): Sources => new Map([...shipped, ...Object.entries(files)]);
const rustOf = (sources: Sources): [string, string][] => [...sources].filter(([path]) => path.endsWith('.rs'));
const inApp = (path: string): boolean => path.startsWith(APP);
const place = (path: string, text: string, at: number): string => `${path}:${text.slice(0, at).split('\n').length}`;

function gpuCode(sources: Sources): string[] {
  const files = [...sources.keys()].filter((path) => inApp(path) && SHADER_FILE.test(path)).map((path) => `${path} is a shader file`);
  const code = rustOf(sources).filter(([path]) => inApp(path)).flatMap(([path, text]) => {
    const literals: [number, number][] = [];
    const stripped = stripRust(text, { literals });
    const isShader = (literal: string): boolean => SHADER_TEXT.test(literal) || SHADER_FILE.test(literal);
    return [
      ...literals.filter(([from, to]) => isShader(text.slice(from, to))).map(([from]) => `${place(path, text, from)} holds a shader`),
      ...[...stripped.matchAll(GPU_PROGRAM)].map((found) => `${place(path, text, found.index)} names ${found[0]}`),
    ];
  });
  return [...files, ...code];
}

function functionsOf(code: ReadonlyMap<string, string>): Fn[] {
  return [...code].flatMap(([path, text]) => [...text.matchAll(/\bfn\s+(\w+)/g)].flatMap((found) => {
    let at = found.index;
    for (let depth = 0; at < text.length; at++) {
      if ('(['.includes(text[at]!)) depth++;
      else if (')]'.includes(text[at]!)) depth--;
      else if (depth === 0 && '{;'.includes(text[at]!)) break;
    }
    if (text[at] !== '{') return [];
    const from = at;
    for (let depth = 0; at < text.length; at++) {
      if (text[at] === '{') depth++;
      else if (text[at] === '}' && --depth === 0) break;
    }
    return [{ path, name: found[1]!, from, to: at }];
  }));
}

function enclosingCalls(code: string, at: number): { callees: string[]; statement: number } {
  const callees: string[] = [];
  let depth = 0;
  let i = at - 1;
  for (; i >= 0; i--) {
    const c = code[i]!;
    if (')]}'.includes(c)) depth++;
    else if ('([{'.includes(c) && depth > 0) depth--;
    else if (c === '{' || (c === ';' && depth === 0)) break;
    else if (c === '(') callees.push(/[\w.:]*\s*$/.exec(code.slice(0, i))![0].trim());
  }
  return { callees, statement: i + 1 };
}

function callsTaking(code: string, at: number, scope: Fn): string[] {
  const { callees, statement } = enclosingCalls(code, at);
  const bound = /\blet\s+(?:mut\s+)?(\w+)\b[^;]*$/.exec(code.slice(statement, at))?.[1];
  if (!bound) return callees;
  const after = code.indexOf(';', at);
  const uses = [...code.slice(after, scope.to).matchAll(new RegExp(`\\b${bound}\\b`, 'g'))];
  return [...callees, ...uses.flatMap((use) => callsTaking(code, after + use.index, scope))];
}

function lineProblems(sources: Sources): string[] {
  const code = new Map(rustOf(sources).map(([path, text]) => [path, stripRust(text)]));
  const functions = functionsOf(code);
  const moduleOf = (path: string): string => basename(path) === 'mod.rs' ? basename(dirname(path)) : basename(path, '.rs');
  const inFull = (path: string, callee: string): string => {
    const [first, ...rest] = callee.split('::');
    const used = rest.length ? new RegExp(`\\buse ([\\w:]+::${first})\\b`).exec(code.get(path)!)?.[1] : undefined;
    return [used ?? first, ...rest].join('::');
  };
  const defined = ({ path, callee }: Call): Fn[] => {
    if (callee.includes('.')) return [];
    const [name, home] = callee.split('::').reverse();
    return functions.filter((fn) => fn.name === name && (home ? moduleOf(fn.path) === home : fn.path === path));
  };
  const reachedFrom = (calls: Call[]): Call[] => {
    const reached = [...calls];
    const entered = new Set<Fn>();
    for (const call of reached) for (const fn of defined(call)) if (!entered.has(fn)) {
      entered.add(fn);
      const body = code.get(fn.path)!.slice(fn.from, fn.to);
      reached.push(...[...body.matchAll(/[\w.:]+(?=\s*\()/g)].map(([callee]) => ({ path: fn.path, callee: inFull(fn.path, callee) })));
    }
    return reached;
  };
  const app = [...code].filter(([path]) => inApp(path));
  const ownPaths = app.flatMap(([path, text]) => [...text.matchAll(/\.paint_path\b/g)]
    .map((found) => `${place(path, text, found.index)} paints a path of its own`));
  const lines = app.filter(([path]) => path !== LOOK_READER).flatMap(([path, text]) => [...text.matchAll(/\.session_line\b/g)].map((found) => {
    const scope = functions.filter((fn) => fn.path === path && fn.from < found.index && found.index < fn.to).at(-1)!;
    const reached = reachedFrom(callsTaking(text, found.index, scope).map((callee) => ({ path, callee })));
    const own = reached.find((call) => inApp(call.path) && SHELL_PAINTER.test(call.callee));
    if (own) return `${place(path, text, found.index)} draws a session's line with ${own.callee}`;
    return reached.some((call) => CANVAS_STROKE.test(call.callee)) ? null : `${place(path, text, found.index)} draws a session's line with no stroke of the canvas's`;
  }));
  if (!lines.length) return [...ownPaths, 'no view draws a session\'s line'];
  return [...ownPaths, ...lines.filter((problem) => problem !== null)];
}

const SHADED_VIEW = `const INLINE: &str = "@fragment fn fs() -> @location(0) vec4<f32> { return vec4<f32>(1.0); }";

pub fn glowing_line(device: &wgpu::Device, layout: &wgpu::PipelineLayout) -> Drawn {
    let shader = device.create_shader_module(wgpu::include_wgsl!("turn_line.wgsl"));
    Drawn::new(INLINE, device.create_render_pipeline(&descriptor(layout, &shader)))
}
`;
const PATH_VIEW = `pub fn turn_line(points: &[Point<Pixels>], color: Hsla, window: &mut Window) {
    let mut path = PathBuilder::stroke(px(2.));
    path.add_polygon(points, false);
    window.paint_path(path.build().expect("a path"), color);
}
`;
const QUAD_VIEW = `pub fn sidebar_line(hours: Vec<f64>, chrome: &Chrome) -> Canvas<()> {
    let ink = chrome.session_line;
    canvas(|_, _, _| (), move |bounds, _, window, _| dots(bounds, &hours, ink, window))
}

fn dots(bounds: Bounds<Pixels>, hours: &[f64], ink: Hsla, window: &mut Window) {
    for (n, hour) in hours.iter().enumerate() {
        window.paint_quad(fill(dot_at(bounds, n, *hour), ink));
    }
}
`;

test('#380.3893743e the app holds no GPU code of its own, and a view that brings its own shader and pipeline is named', () => {
  expect(gpuCode(shipped)).toEqual([]);
  const view = `${APP}src/turn_line.rs`;
  expect(gpuCode(withFiles({ [view]: SHADED_VIEW, [`${APP}src/turn_line.wgsl`]: '@fragment fn fs() {}' }))).toEqual([
    `${APP}src/turn_line.wgsl is a shader file`,
    `${view}:1 holds a shader`,
    `${view}:4 holds a shader`,
    `${view}:4 names create_shader_module`,
    `${view}:4 names include_wgsl`,
    `${view}:5 names create_render_pipeline`,
  ]);
});

test('#380.3893743e every session\'s line is drawn by the canvas\'s stroke, and a view that paints its own path or its line from quads is named', () => {
  expect(lineProblems(shipped)).toEqual([]);
  expect(lineProblems(withFiles({ [`${APP}src/turn_line.rs`]: PATH_VIEW, [`${APP}src/sidebar_line.rs`]: QUAD_VIEW }))).toEqual([
    `${APP}src/turn_line.rs:4 paints a path of its own`,
    `${APP}src/sidebar_line.rs:2 draws a session's line with window.paint_quad`,
  ]);
});
