struct ProbeGridHead {
    lo: vec4<f32>,
    hi: vec4<f32>,
    cells: vec4<u32>,
}

struct ProbeGrids {
    count: vec4<u32>,
    heads: array<ProbeGridHead, 4>,
}

@group(1) @binding(25) var<storage, read> probe_cells: array<f32>;
@group(1) @binding(26) var<uniform> probe_grids: ProbeGrids;

const PROBE_CELL: u32 = 20u;

fn probe_cell_irradiance(at: u32, n: vec3<f32>) -> vec3<f32> {
    var out = vec3<f32>(0.0);
    for (var c = 0u; c < 3u; c++) {
        let b = at + c * 4u;
        out[c] = 3.14159265 * 0.282095 * probe_cells[b]
            + (2.0 * 3.14159265 / 3.0) * 0.488603
            * (probe_cells[b + 1u] * n.y + probe_cells[b + 2u] * n.z + probe_cells[b + 3u] * n.x);
    }
    return out;
}

fn probe_cell_sees(at: u32, o: vec3<f32>) -> bool {
    let v = at + 12u;
    if probe_cells[v + 6u] < 0.5 {
        return false;
    }
    return o.x <= probe_cells[v] && -o.x <= probe_cells[v + 1u]
        && o.y <= probe_cells[v + 2u] && -o.y <= probe_cells[v + 3u]
        && o.z <= probe_cells[v + 4u] && -o.z <= probe_cells[v + 5u];
}

fn probe_grid_irradiance(p: vec3<f32>, n: vec3<f32>) -> vec3<f32> {
    var out = vec3<f32>(0.0);
    for (var g = 0u; g < probe_grids.count.x; g++) {
        let h = probe_grids.heads[g];
        let q = p + n * h.hi.w;
        if any(q < h.lo.xyz) || any(q > h.hi.xyz) {
            continue;
        }
        let cells = vec3<f32>(h.cells.xyz);
        let span = h.hi.xyz - h.lo.xyz;
        let f = clamp((q - h.lo.xyz) / span * cells - 0.5, vec3<f32>(0.0), cells - 1.0);
        let i0 = vec3<u32>(floor(f));
        let w = f - floor(f);
        var sum = vec3<f32>(0.0);
        var weight = 0.0;
        for (var k = 0u; k < 8u; k++) {
            let d = vec3<u32>(k & 1u, (k >> 1u) & 1u, (k >> 2u) & 1u);
            let i = min(i0 + d, h.cells.xyz - 1u);
            let t = select(1.0 - w, w, d == vec3<u32>(1u));
            let tw = t.x * t.y * t.z;
            let at = (h.cells.w + (i.z * h.cells.y + i.y) * h.cells.x + i.x) * PROBE_CELL;
            let centre = h.lo.xyz + (vec3<f32>(i) + 0.5) * span / cells;
            if probe_grids.count.y == 0u && !probe_cell_sees(at, q - centre) {
                continue;
            }
            sum += tw * probe_cell_irradiance(at, n);
            weight += tw;
        }
        if weight > 1e-6 {
            out += sum / weight;
        }
    }
    return out;
}
