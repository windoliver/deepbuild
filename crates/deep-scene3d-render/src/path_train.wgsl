override TRAINING: bool = false;
const TRAIN_BOUNCES: u32 = 8u;
const TRAIN_SEED: u32 = 0x74726e67u;

var<private> train_slot: u32;
var<private> train_n: u32;
var<private> train_at: array<vec4<f32>, TRAIN_BOUNCES>;
var<private> train_dir: array<vec4<f32>, TRAIN_BOUNCES>;

fn train_record(p: vec3<f32>, d: vec3<f32>, l: vec3<f32>, beta: vec3<f32>) {
    if train_n < TRAIN_BOUNCES {
        train_at[train_n] = vec4<f32>(p, luminance(l));
        train_dir[train_n] = vec4<f32>(d, luminance(beta));
        train_n += 1u;
    }
}

fn train_flush(l: vec3<f32>) {
    let base = train_slot * TRAIN_BOUNCES * 2u;
    let total = luminance(finite_or_zero(l));
    for (var k = 0u; k < TRAIN_BOUNCES; k++) {
        var at = vec4<f32>(0.0);
        var dir = vec4<f32>(0.0);
        if k < train_n && train_dir[k].w > 0.0 {
            at = vec4<f32>(train_at[k].xyz, max(total - train_at[k].w, 0.0) / train_dir[k].w);
            dir = vec4<f32>(train_dir[k].xyz, 1.0);
        }
        aux[base + 2u * k] = at;
        aux[base + 2u * k + 1u] = dir;
    }
}

@compute @workgroup_size(64)
fn train_cs(@builtin(global_invocation_id) id: vec3<u32>) {
    if id.x >= batch.y {
        return;
    }
    train_slot = id.x;
    train_n = 0u;
    let path = batch.x + id.x;
    let pixel = (path / batch.z) * batch.w;
    let px = vec2<u32>(pixel % params.size.x, pixel / params.size.x);
    if px.y >= params.size.y {
        train_flush(vec3<f32>(0.0));
        return;
    }
    let pseed = mix32(pixel_seed(params.seed.xy, params.seed.z, px.x, px.y), TRAIN_SEED);
    for (var k = 0u; k < RR_SLOTS; k++) {
        rr[k] = f32(lowbias32(mix32(pseed, 0x7272u + k)) >> 8u) * (1.0 / 16777216.0);
    }
    let sample = path % batch.z;
    _ = trace_path(px, pseed, sample, sample, 3u);
}
