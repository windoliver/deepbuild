#[path = "../2660/alloc.rs"]
mod alloc;

#[global_allocator]
static ALLOCATOR: alloc::Counting = alloc::Counting;

use std::collections::BTreeMap;

use deep_canvas_marks::path::Mesh;
use gpui_kit::{point, px, Bounds, ContentMask, PaintedPath, Path, PathBuilder};

const TRIANGLES: usize = 1_000;

type Line = [[u32; 2]; 2];
type Lines = BTreeMap<Line, usize>;

fn a_band_of_250_quads_each_split_both_ways() -> Mesh {
    let mut mesh = Mesh::default();
    for row in 0..2 {
        for col in 0..=250 {
            mesh.vertices.push([col as f32 * 2.0, row as f32 * 3.0]);
        }
    }
    for col in 0..250u32 {
        let (a, b, c, d) = (col, col + 1, 251 + col, 252 + col);
        mesh.indices.extend([a, b, c, b, d, c]);
    }
    for col in 0..250u32 {
        let (a, b, c, d) = (col, col + 1, 251 + col, 252 + col);
        mesh.indices.extend([c, d, a, d, b, a]);
    }
    assert_eq!(mesh.indices.len(), TRIANGLES * 3);
    mesh
}

fn line_from_either_end(a: [f32; 2], b: [f32; 2]) -> Line {
    let (a, b) = (a.map(f32::to_bits), b.map(f32::to_bits));
    if a <= b {
        [a, b]
    } else {
        [b, a]
    }
}

fn how_many_of_each(lines: impl Iterator<Item = Line>) -> Lines {
    let mut counts = Lines::new();
    for line in lines {
        *counts.entry(line).or_default() += 1;
    }
    counts
}

fn three_edges_a_triangle_moved(mesh: &Mesh, offset: [f32; 2]) -> Lines {
    how_many_of_each(mesh.triangles().flat_map(|triangle| {
        let [a, b, c] = triangle.map(|p| [p[0] + offset[0], p[1] + offset[1]]);
        [
            line_from_either_end(a, b),
            line_from_either_end(b, c),
            line_from_either_end(c, a),
        ]
    }))
}

fn lines_its_tiles_list_when_painted_at_1x(path: Path) -> Lines {
    let a_window = ContentMask {
        bounds: Bounds::from_corners(point(px(0.), px(0.)), point(px(1024.), px(768.))),
    };
    let painted = PaintedPath::new(path, 1., a_window, Default::default());
    let (mut paints, mut curves, mut tiles) = (Vec::new(), Vec::new(), Vec::new());
    painted.append_to(&mut paints, &mut curves, &mut tiles);
    let mut most_in_a_tile = Lines::new();
    for tile in &tiles {
        let listed = &curves[tile.curve_start as usize..][..tile.curve_count as usize];
        let lines = listed
            .iter()
            .map(|curve| line_from_either_end([curve.p0.x, curve.p0.y], [curve.p1.x, curve.p1.y]));
        for (line, count) in how_many_of_each(lines) {
            let most = most_in_a_tile.entry(line).or_default();
            *most = (*most).max(count);
        }
    }
    most_in_a_tile
}

const CRITERION: &str = "AC5 #2660.732be9a5";

#[test]
fn ac5_a_painted_1000_triangle_mesh_allocates_its_vertices_once() {
    let mesh = a_band_of_250_quads_each_split_both_ways();
    let offset = [4.0, 6.0];
    let (path, counted) = alloc::counted(|| deep_marks_gpui::path(&mesh, offset));
    let path: Path = path.expect("a mesh with triangles paints a path");
    let edges = three_edges_a_triangle_moved(&mesh, offset);
    let corners: Vec<_> = mesh
        .triangles()
        .flatten()
        .map(|p| point(px(p[0] + offset[0]), px(p[1] + offset[1])))
        .collect();
    let (from_a_builder, built) = alloc::counted(|| {
        let mut builder = PathBuilder::fill();
        for triangle in corners.chunks(3) {
            builder.move_to(triangle[0]);
            builder.line_to(triangle[1]);
            builder.line_to(triangle[2]);
            builder.close();
        }
        builder.build()
    });
    let from_a_builder = from_a_builder.expect("a builder's path of the mesh's triangles builds");
    let lines = lines_its_tiles_list_when_painted_at_1x(path);
    eprintln!(
        "{CRITERION}: path of {} triangles: {} allocations, {} bytes; its tiles show {} lines (a builder started empty, three points a triangle: {} allocations, {} bytes)",
        TRIANGLES,
        counted.count,
        counted.bytes,
        lines.values().sum::<usize>(),
        built.count,
        built.bytes
    );
    assert!(
        lines_its_tiles_list_when_painted_at_1x(from_a_builder) == edges,
        "a builder's path of the mesh's triangles holds their edges, moved by the offset, three a triangle"
    );
    assert!(
        built.count > 1,
        "the counter counts: {} allocations",
        built.count
    );
    assert!(
        lines == edges,
        "the path's lines are the mesh's triangles' edges, moved by the offset, three a triangle: its tiles show {} lines where {} are owed; {} of its {} different lines are no edge of the mesh's, and {} of the mesh's {} edges show too few or too many times",
        lines.values().sum::<usize>(),
        edges.values().sum::<usize>(),
        lines.keys().filter(|line| !edges.contains_key(*line)).count(),
        lines.len(),
        edges.iter().filter(|(line, count)| lines.get(*line) != Some(*count)).count(),
        edges.len()
    );
    assert_eq!(
        counted.count, 1,
        "{CRITERION}: the path of a {TRIANGLES}-triangle mesh allocated {} times ({} bytes); its vertices once is owed (a builder started empty: {})",
        counted.count, counted.bytes, built.count
    );
}
