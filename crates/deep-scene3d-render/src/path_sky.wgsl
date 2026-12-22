const SKY_W: u32 = 1024u;
const SKY_H: u32 = 512u;
const SKY_CELLS: u32 = 524288u;
const SKY_COND: u32 = 524288u;
const SKY_MARG: u32 = 1048576u;
const SKY_TOTAL: u32 = 1049088u;
const PLANT_FLAT_SKY: u32 = 16384u;

fn sky_cell_dir(u: f32, v: f32) -> vec3<f32> {
    let phi = 2.0 * PI * u;
    let theta = PI * v;
    let st = sin(theta);
    return vec3<f32>(st * cos(phi), cos(theta), st * sin(phi));
}

@compute @workgroup_size(64)
fn sky_cells_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    let k = id.x;
    if k >= SKY_CELLS {
        return;
    }
    let x = k % SKY_W;
    let y = k / SKY_W;
    var sum = 0.0;
    for (var j = 0u; j < 4u; j++) {
        for (var i = 0u; i < 4u; i++) {
            let u = (f32(x) + (f32(i) + 0.5) / 4.0) / f32(SKY_W);
            let v = (f32(y) + (f32(j) + 0.5) / 4.0) / f32(SKY_H);
            sum += luminance(sky_radiance(sky_cell_dir(u, v))) * sin(PI * v);
        }
    }
    sky_table[k] = sum / 16.0;
}

fn search(first: u32, count: u32, wanted: f32) -> u32 {
    var lo = 0u;
    var hi = count - 1u;
    loop {
        if lo >= hi {
            break;
        }
        let mid = (lo + hi) / 2u;
        if sky_table[first + mid] <= wanted {
            lo = mid + 1u;
        } else {
            hi = mid;
        }
    }
    return lo;
}

struct SkySample {
    d: vec3<f32>,
    pdf: f32,
};

fn sky_sample(u: vec2<f32>) -> SkySample {
    let total = sky_table[SKY_TOTAL];
    var out: SkySample;
    if total <= 0.0 {
        return out;
    }
    let y = search(SKY_MARG, SKY_H, u.y * total);
    let row_lo = select(0.0, sky_table[SKY_MARG + y - 1u], y > 0u);
    let row = sky_table[SKY_MARG + y] - row_lo;
    let x = search(SKY_COND + y * SKY_W, SKY_W, u.x * row);
    let cell_lo = select(0.0, sky_table[SKY_COND + y * SKY_W + x - 1u], x > 0u);
    let cell = sky_table[y * SKY_W + x];
    let fx = clamp((u.x * row - cell_lo) / max(cell, 1e-12), 0.0, 1.0);
    let fy = clamp((u.y * total - row_lo) / max(row, 1e-12), 0.0, 1.0);
    let uu = (f32(x) + fx) / f32(SKY_W);
    let vv = (f32(y) + fy) / f32(SKY_H);
    out.d = sky_cell_dir(uu, vv);
    out.pdf = sky_pdf_cell(x, y, vv);
    return out;
}

fn sky_pdf_cell(x: u32, y: u32, v: f32) -> f32 {
    if sky_table[SKY_TOTAL] <= 0.0 {
        return 0.0;
    }
    let st = select(max(sin(PI * v), 1e-6), 1.0, planted_on(PLANT_FLAT_SKY));
    let p = sky_table[y * SKY_W + x] / sky_table[SKY_TOTAL];
    return p * f32(SKY_CELLS) / (2.0 * PI * PI * st);
}

fn sky_pdf(d: vec3<f32>) -> f32 {
    let v = acos(clamp(d.y, -1.0, 1.0)) / PI;
    var u = atan2(d.z, d.x) / (2.0 * PI);
    if u < 0.0 {
        u += 1.0;
    }
    let x = min(u32(u * f32(SKY_W)), SKY_W - 1u);
    let y = min(u32(v * f32(SKY_H)), SKY_H - 1u);
    return sky_pdf_cell(x, y, v);
}
