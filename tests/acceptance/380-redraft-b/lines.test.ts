import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { beforeAll, expect, it } from 'vitest';
import { stripRust } from '../../../scripts/rust-source.mjs';
import { REPO } from '../380/helpers.ts';

const APP = 'crates/deep-app/';
const SHELL = 'crates/deep-shell/src/';

interface Source { text: string; code: string; strings: string }
type Sources = Map<string, Source>;

function sourceOf(path: string, text: string): Source {
  if (!path.endsWith('.rs')) return { text, code: text, strings: text };
  const literals: [number, number][] = [];
  const blanked = { keepComments: false, literals };
  const code = stripRust(text, blanked);
  const strings = literals.reduce((held, [from, to]) => held.padEnd(from) + text.slice(from, to), '');
  return { text, code, strings };
}

function checkout(...dirs: string[]): Sources {
  const listed = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--deduplicate', '--', ...dirs], { cwd: REPO, encoding: 'utf8' });
  return new Map(listed.split('\n').filter(Boolean).map((path) => [path, sourceOf(path, readFileSync(join(REPO, path), 'utf8'))]));
}

function planted(sources: Sources, changes: Record<string, string>): Sources {
  return new Map([...sources, ...Object.entries(changes).map(([path, text]): [string, Source] => [path, sourceOf(path, text)])]);
}

const lineAt = (text: string, at: number): number => text.slice(0, at).split('\n').length;
const inApp = (sources: Sources): [string, Source][] => [...sources].filter(([path]) => path.startsWith(APP));
const rustInApp = (sources: Sources): [string, Source][] => inApp(sources).filter(([path]) => path.endsWith('.rs'));

const SHADER_FILE = /\.(wgsl|metal|metallib|air|glsl|vert|frag|comp|hlsl|cso|spv)$/;
const SHADER_TEXT = /@(?:vertex|fragment|compute)\b|#include\s*<metal_stdlib>|\bgl_(?:Position|FragColor|FragCoord)\b/g;
const GPU_PROGRAM = /\b(?:create_shader_module\w*|create_(?:render|compute|mesh)_pipeline|ShaderModuleDescriptor|ShaderSource|(?:Render|Compute)PipelineDescriptor|include_(?:wgsl|spirv)\w*|new(?:Library|RenderPipelineState|ComputePipelineState)With\w+|naga|navigator\.gpu|webgl2?)\b/g;

function gpuCodeOfItsOwn(sources: Sources): string[] {
  return inApp(sources).flatMap(([path, { text, code, strings }]) => {
    if (SHADER_FILE.test(path)) return [`${path}: a shader file`];
    const shaders = [...strings.matchAll(SHADER_TEXT)].map((m) => `${path}:${lineAt(text, m.index)}: shader text, ${m[0]}`);
    const programs = [...code.matchAll(GPU_PROGRAM)].map((m) => `${path}:${lineAt(text, m.index)}: a GPU program, ${m[0]}`);
    return [...shaders, ...programs];
  });
}

interface Fn { file: string; name: string; body: string }

function spanEnd(code: string, from: number, stops: string): number {
  let depth = 0;
  for (let at = from; at < code.length; at++) {
    const c = code[at]!;
    if (depth === 0 && stops.includes(c)) return at;
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c) && --depth < 0) return at;
  }
  return code.length;
}

function functionsOf(sources: Sources): Fn[] {
  return [...sources].filter(([path]) => path.endsWith('.rs')).flatMap(([file, { code }]) =>
    [...code.matchAll(/\bfn\s+(\w+)/g)].flatMap((m) => {
      const open = spanEnd(code, m.index, '{;');
      return code[open] === '{' ? [{ file, name: m[1]!, body: code.slice(open + 1, spanEnd(code, open + 1, '}')) }] : [];
    }));
}

const moduleOf = (file: string): string => (basename(file) === 'mod.rs' ? basename(dirname(file)) : basename(file, '.rs'));

function callsIn(code: string): string[] {
  return [...code.matchAll(/(?<![.\w:])((?:\w+::)*\w+)\s*\(/g)].map((m) => m[1]!);
}

function calledFrom(path: string, file: string, sources: Sources, functions: Fn[]): { fns: Fn[]; canvasPath: boolean } {
  const first = path.split('::')[0]!;
  const named = new RegExp(`\\buse\\s+(\\w+(?:::\\w+)*)::[^;]*\\b${first}\\b`).exec(sources.get(file)!.code)?.[1];
  const full = /^(?:crate|self|super|deep_\w+)$/.test(first) || !named ? path : `${named}::${path}`;
  const crate = full.split('::')[0]!;
  if (crate === 'deep_canvas_marks') return { fns: [], canvasPath: /\bpath::/.test(full) };
  if (crate.startsWith('deep_') && crate !== 'deep_shell') return { fns: [], canvasPath: false };
  const root = crate === 'deep_shell' ? SHELL : file.startsWith(SHELL) ? SHELL : APP;
  const [name, module] = full.split('::').reverse() as [string, string | undefined];
  const here = module === undefined || ['crate', 'self', 'super'].includes(module);
  return { fns: functions.filter((f) => f.name === name && f.file.startsWith(root) && (here ? f.file === file : moduleOf(f.file) === module)), canvasPath: false };
}

const LINES: { line: string; drawn: RegExp }[] = [
  { line: 'the session page\'s line (the canvas item session-line)', drawn: /[\w:]+\(\s*"session-line"\s*,/g },
  { line: 'a panel\'s Canvas', drawn: /"Canvas"\s*=>/g },
];

function ownLines(sources: Sources): string[] {
  const functions = functionsOf(sources);
  const paths = rustInApp(sources).flatMap(([path, { code }]) =>
    [...code.matchAll(/\b(?:paint_path|PathBuilder|EmptyPath|from_triangles)\b/g)].map((m) => `${path}:${lineAt(code, m.index)}: a path of its own, ${m[0]}`));
  const lines = LINES.flatMap(({ line, drawn }) => {
    const views = rustInApp(sources).flatMap(([file, { text, code }]) =>
      [...text.matchAll(drawn)].map((at) => ({ file, calls: callsIn(code.slice(at.index, spanEnd(code, at.index + at[0].length, ','))) })));
    if (views.length === 0) return [`BLOCKED: no view in ${APP} draws ${line}, so nothing shows how it is drawn`];
    return views.flatMap(({ file, calls }) => {
      const seen = new Set<Fn>();
      const todo = calls.map((path) => ({ path, file }));
      let canvasPath = false;
      for (let next = todo.pop(); next; next = todo.pop()) {
        const reached = calledFrom(next.path, next.file, sources, functions);
        canvasPath ||= reached.canvasPath;
        for (const fn of reached.fns) {
          if (seen.has(fn)) continue;
          seen.add(fn);
          todo.push(...callsIn(fn.body).map((path) => ({ path, file: fn.file })));
        }
      }
      const paints = [...seen].filter((fn) => fn.file.startsWith(APP)).flatMap((fn) =>
        [...fn.body.matchAll(/\.(paint_\w+)\s*\(/g)].map((m) => `${fn.file}: ${line} paints itself with ${m[1]} in ${fn.name}`));
      return [...paints, ...(canvasPath ? [] : [`${file}: ${line} never reaches the canvas's path primitive, deep_canvas_marks::path`])];
    });
  });
  return [...paths, ...lines];
}

let sources: Sources;
beforeAll(() => { sources = checkout(APP, SHELL); });

it('#380.3893743e the app\'s views hold no shader and no GPU program of their own, and a planted view that draws its line with one is named', () => {
  const glowing = planted(sources, {
    [`${APP}src/glow_line.wgsl`]: '@fragment fn fs() -> @location(0) vec4<f32> { return vec4<f32>(1.0); }',
    [`${APP}src/glow_line.rs`]: [
      'const LINE: &str = "@vertex fn vs() -> @builtin(position) vec4<f32> { return vec4<f32>(0.0); }";',
      'pub fn pipeline(device: &wgpu::Device) -> wgpu::RenderPipeline { device.create_render_pipeline(&described(device)) }',
    ].join('\n'),
  });
  const found = gpuCodeOfItsOwn(glowing).filter((problem) => problem.includes('glow_line'));
  expect(found).toEqual([
    `${APP}src/glow_line.wgsl: a shader file`,
    `${APP}src/glow_line.rs:1: shader text, @vertex`,
    `${APP}src/glow_line.rs:2: a GPU program, create_render_pipeline`,
  ]);
  expect(gpuCodeOfItsOwn(sources), 'GPU code in the app\'s own crate').toEqual([]);
});

it('#380.3893743e every line the app draws is the canvas\'s path primitive, and planted views that draw a line from quads or a path of their own are named', () => {
  const [page, source] = rustInApp(sources).find(([, { text }]) => text.search(LINES[0]!.drawn) >= 0) ?? [];
  expect(page, `BLOCKED: no view in ${APP} draws ${LINES[0]!.line}`).toBeDefined();
  const dotted = planted(sources, {
    [page!]: source!.text.replace(/[\w:]+(\(\s*"session-line"\s*,)/, 'crate::dotted_line::line$1'),
    [`${APP}src/dotted_line.rs`]: [
      'pub fn line(id: &str, values: Vec<f64>, color: Hsla) -> Canvas<()> {',
      '    canvas(|_, _, _| (), move |bounds, _, window, _| {',
      '        for at in spread(bounds, &values) { window.paint_quad(fill(Bounds::new(at, size(px(2.), px(2.))), color)); }',
      '    })',
      '}',
    ].join('\n'),
  });
  expect(ownLines(dotted)).toEqual([
    `${APP}src/dotted_line.rs: ${LINES[0]!.line} paints itself with paint_quad in line`,
    `${page}: ${LINES[0]!.line} never reaches the canvas's path primitive, deep_canvas_marks::path`,
  ]);
  const traced = planted(sources, {
    [`${APP}src/traced_line.rs`]: 'pub fn trace(at: &[Point<Pixels>], color: Hsla, window: &mut Window) {\n    window.paint_path(outline_of(at), color);\n}',
  });
  expect(ownLines(traced)).toEqual([`${APP}src/traced_line.rs:2: a path of its own, paint_path`]);
  expect(ownLines(sources), 'lines the app draws without the canvas').toEqual([]);
});
