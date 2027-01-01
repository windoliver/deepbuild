const NO_GUIDE: u32 = 0xffffffffu;
const GUIDE_HEADER: u32 = 7u;
const GUIDE_LEAF: u32 = 3u;
const GUIDE_DRAW: u32 = 0x67756964u;

var<private> guide_at: u32 = NO_GUIDE;
var<private> drawn_class: u32 = 2u;

fn tagged(before: vec3<f32>) -> vec3<f32> {
    let now = vec3<f32>(vec3<bool>(drawn_class == 0u, drawn_class == 1u, drawn_class == 2u));
    if TAG_LAST {
        return now;
    }
    if before.x > 0.0 || now.x > 0.0 {
        return vec3<f32>(1.0, 0.0, 0.0);
    }
    if before.y > 0.0 || now.y > 0.0 {
        return vec3<f32>(0.0, 1.0, 0.0);
    }
    return now;
}

fn follows_guide(b: Bsdf) -> bool {
    return USES_GUIDING && !TRAINING && !b.fiber && b.trans <= 0.0 && b.stack == 0u;
}

fn guide_word(at: u32) -> f32 {
    return tables[u32(params.lamps.z) + at];
}

fn guide_corner(at: u32) -> vec3<f32> {
    return vec3<f32>(guide_word(at), guide_word(at + 1u), guide_word(at + 2u));
}

fn guide_near(p: vec3<f32>) -> u32 {
    var lo = guide_corner(0u);
    var hi = guide_corner(3u);
    var i = 0u;
    loop {
        let axis = u32(guide_word(GUIDE_HEADER + 2u * i));
        let child = u32(guide_word(GUIDE_HEADER + 2u * i + 1u));
        if axis == GUIDE_LEAF {
            return child;
        }
        let mid = (lo[axis] + hi[axis]) * 0.5;
        let above = p[axis] >= mid;
        if above {
            lo[axis] = mid;
        } else {
            hi[axis] = mid;
        }
        i = child + select(0u, 1u, above);
    }
    return 0u;
}

fn guide_quad(i: u32) -> vec2<f32> {
    let at = u32(guide_word(6u)) + 2u * i;
    return vec2<f32>(guide_word(at), guide_word(at + 1u));
}

fn guide_energies(child: u32) -> vec4<f32> {
    return vec4<f32>(guide_quad(child).y, guide_quad(child + 1u).y, guide_quad(child + 2u).y, guide_quad(child + 3u).y);
}

fn guide_pdf(root: u32, d: vec3<f32>) -> f32 {
    let turn = atan2(d.y, d.x) / TAU;
    var at = clamp(vec2<f32>((d.z + 1.0) * 0.5, select(turn, turn + 1.0, turn < 0.0)), vec2<f32>(0.0), vec2<f32>(LARGEST_BELOW_ONE));
    var i = root;
    var pdf = INV_4PI;
    loop {
        let child = u32(guide_quad(i).x);
        if child == 0u {
            break;
        }
        let e = guide_energies(child);
        let half = vec2<u32>(at >= vec2<f32>(0.5));
        let k = half.x + 2u * half.y;
        at = at * 2.0 - vec2<f32>(half);
        pdf *= 4.0 * e[k] / ((e.x + e.z) + (e.y + e.w));
        i = child + k;
    }
    return pdf;
}

fn guide_sample(root: u32, u: vec2<f32>) -> vec4<f32> {
    var left = u;
    var corner = vec2<f32>(0.0);
    var side = 1.0;
    var i = root;
    var pdf = INV_4PI;
    loop {
        let child = u32(guide_quad(i).x);
        if child == 0u {
            break;
        }
        let e = guide_energies(child);
        let columns = vec2<f32>(e.x + e.z, e.y + e.w);
        let whole = columns.x + columns.y;
        let first = columns.x / whole;
        let right = left.x >= first;
        let column = select(e.xz, e.yw, right);
        let lower = column.x / (column.x + column.y);
        let up = left.y >= lower;
        left.x = select(left.x / first, (left.x - first) / (1.0 - first), right);
        left.y = select(left.y / lower, (left.y - lower) / (1.0 - lower), up);
        left = min(left, vec2<f32>(LARGEST_BELOW_ONE));
        side *= 0.5;
        corner += side * vec2<f32>(vec2<bool>(right, up));
        pdf *= 4.0 * select(column.x, column.y, up) / whole;
        i = child + select(0u, 1u, right) + select(0u, 2u, up);
    }
    let at = corner + side * left;
    let z = at.x * 2.0 - 1.0;
    let r = sqrt(max(1.0 - z * z, 0.0));
    return vec4<f32>(r * cos(TAU * at.y), r * sin(TAU * at.y), z, pdf);
}

fn folds(wi: vec3<f32>, d: vec3<f32>, ng: vec3<f32>) -> bool {
    return (wi.z > 0.0) != (dot(ng, d) > 0.0);
}

fn mixed_pdf(own: f32, guide: f32) -> f32 {
    return params.lamps.w * own + (1.0 - params.lamps.w) * guide;
}

fn left_pdf(own: f32, wi: vec3<f32>, d: vec3<f32>, ng: vec3<f32>) -> f32 {
    if !USES_GUIDING || guide_at == NO_GUIDE || folds(wi, d, ng) {
        return own;
    }
    return mixed_pdf(own, guide_pdf(guide_at, d));
}

fn lobe_toward(b: Bsdf, wo: vec3<f32>, wi: vec3<f32>, picked: f32) -> u32 {
    var left = picked;
    var lobe = L_DIFFUSE;
    for (var k = 0u; k < LOBES; k++) {
        if b.w[k] <= 0.0 || k == L_SSS || lobe_is_delta(k, b) || (USES_COAT_NORMAL && k == L_COAT && wi.z <= 0.0) {
            continue;
        }
        let share = b.w[k] * laid_eval(k, b, wo, wi).w;
        if share > 0.0 {
            lobe = k;
            left -= share;
            if left < 0.0 {
                break;
            }
        }
    }
    return lobe;
}

fn guided_sample(b: Bsdf, frame: mat3x3<f32>, wo: vec3<f32>, ng: vec3<f32>, u_lobe: f32, u: vec4<f32>, pick: vec2<f32>) -> Sampled {
    let own = params.lamps.w;
    drawn_class = 2u;
    if pick.x < own {
        var s = bsdf_sample(b, wo, u_lobe, u);
        if s.pdf <= 0.0 {
            return s;
        }
        if s.delta || s.lobe == L_SSS {
            s.weight /= own;
            return s;
        }
        let d = frame * s.wi;
        let toward = guide_pdf(guide_at, d);
        drawn_class = select(select(2u, 1u, toward < 0.25 * s.pdf), 0u, toward <= 0.0);
        let mixed = mixed_pdf(s.pdf, toward);
        s.weight *= s.pdf / mixed;
        s.pdf = select(mixed, s.pdf, folds(s.wi, d, ng));
        return s;
    }
    var out: Sampled;
    let toward = guide_sample(guide_at, u.xy);
    let wi = to_local(frame, toward.xyz);
    let e = bsdf_eval(b, wo, wi);
    if e.w <= 0.0 || toward.w <= 0.0 {
        return out;
    }
    let mixed = mixed_pdf(e.w, toward.w);
    out.wi = wi;
    out.weight = e.xyz / select(mixed, (1.0 - own) * toward.w, GUIDED_FORGETS_MIS);
    out.pdf = select(mixed, e.w, folds(wi, toward.xyz, ng));
    out.lobe = lobe_toward(b, wo, wi, pick.y * e.w);
    return out;
}
