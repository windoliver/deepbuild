use deep_canvas::scope::axis_places;
use deep_canvas_scene3d::scene::Camera;
use deep_shell::ui::*;
use serde_json::Value;

use crate::chrome::Chrome;

const DOT: f32 = 8.0;

#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Marker {
    axis: String,
    pos: [f64; 2],
    focused: bool,
}

pub(crate) fn markers(state: &Value) -> Vec<Marker> {
    let listed = state.pointer("/axes/markers").and_then(Value::as_array);
    let marker = |m: &Value| {
        let pos = m["pos"].as_array()?;
        let at = |i: usize| pos.get(i)?.as_f64();
        Some(Marker {
            axis: m["axis"].as_str()?.to_owned(),
            pos: [at(0)?, at(1)?],
            focused: m["focused"].as_bool().unwrap_or(false),
        })
    };
    listed.into_iter().flatten().filter_map(marker).collect()
}

fn middle(markers: &[Marker]) -> [f64; 2] {
    let n = markers.len().max(1) as f64;
    [0, 1].map(|i| markers.iter().map(|m| m.pos[i]).sum::<f64>() / n)
}

pub(crate) fn seen_by(markers: &[Marker], camera: &Camera) -> Vec<Marker> {
    let basis = (camera.right, camera.up, camera.forward);
    let placed = axis_places(basis, camera.roll, middle(markers)).into_iter();
    let moved = placed.filter_map(|(axis, pos)| {
        let marker = markers.iter().find(|m| m.axis == axis)?.clone();
        Some(Marker { pos, ..marker })
    });
    moved.collect()
}

fn stroke(a: Point<Pixels>, b: Point<Pixels>, width: f32, color: Hsla, window: &mut Window) {
    let (dx, dy) = (f32::from(b.x - a.x), f32::from(b.y - a.y));
    let length = dx.hypot(dy).max(f32::EPSILON);
    let half = width / 2.;
    let n = point(px(-dy / length * half), px(dx / length * half));
    let mut path = PathBuilder::fill();
    path.move_to(a + n);
    path.line_to(b + n);
    path.line_to(b - n);
    path.line_to(a - n);
    path.close();
    if let Ok(path) = path.build() {
        window.paint_path(path, color);
    }
}

fn disc(at: Point<Pixels>, r: f32, (fill, edge, width): (Hsla, Hsla, f32), window: &mut Window) {
    let outer = r + width / 2.;
    let across = 2. * outer;
    let bounds = Bounds {
        origin: at - point(px(outer), px(outer)),
        size: size(px(across), px(across)),
    };
    window.paint_quad(quad(
        bounds,
        px(outer),
        fill,
        px(width),
        edge,
        BorderStyle::Solid,
    ));
}

fn letter(
    at: Point<Pixels>,
    half: [f32; 2],
    width: f32,
    color: Hsla,
    axis: &str,
    window: &mut Window,
) {
    let strokes: &[[[f32; 2]; 2]] = match axis {
        "x" => &[[[-1., -1.], [1., 1.]], [[-1., 1.], [1., -1.]]],
        "y" => &[
            [[-1., -1.], [0., 0.]],
            [[1., -1.], [0., 0.]],
            [[0., 0.], [0., 1.]],
        ],
        _ => &[
            [[-1., -1.], [1., -1.]],
            [[1., -1.], [-1., 1.]],
            [[-1., 1.], [1., 1.]],
        ],
    };
    let place = |q: [f32; 2]| at + point(px(q[0] * half[0]), px(q[1] * half[1]));
    for [a, b] in strokes {
        stroke(place(*a), place(*b), width, color, window);
    }
}

pub(crate) fn paint(
    markers: &[Marker],
    rect: [f32; 4],
    panel: Bounds<Pixels>,
    chrome: &Chrome,
    window: &mut Window,
) {
    if markers.is_empty() {
        return;
    }
    let k = f32::from(panel.size.width) / rect[2].max(1.);
    let on = |pos: [f64; 2]| {
        let pos = pos.map(|v| v as f32);
        panel.origin + point(px((pos[0] - rect[0]) * k), px((pos[1] - rect[1]) * k))
    };
    let at = |m: &Marker| on(m.pos);
    let centre = on(middle(markers));
    let (accent, ink, ground) = (chrome.accent, chrome.ink_primary, chrome.ground);
    for m in markers {
        let p = at(m);
        if m.axis.starts_with('+') {
            stroke(centre, p, 1.5 * k, ink, window);
            disc(p, DOT * k, (accent, ink, k), window);
            let axis = m.axis.get(1..).unwrap_or_default();
            letter(p, [2.6 * k, 3.4 * k], 1.4 * k, ground, axis, window);
        } else {
            disc(p, (DOT - 1.) * k, (ground, accent, 1.5 * k), window);
        }
        if m.focused {
            disc(
                p,
                (DOT + 3.) * k,
                (transparent_black(), ink, 1.5 * k),
                window,
            );
        }
    }
}
