// The export's 4:2:0 conversion (issue #518), integers only so every GPU gives the same planes: a
// frame's BGRA8 words, the ones blake3 hashes, become NV12's Y plane and its interleaved CbCr
// plane by the fixed-point BT.709 limited-range formula of frame_checks' `nv12`, never through a
// float. Both planes are rows of `stride` words, the Y rows first; a row's bytes past the width
// are zero.

// The planted wrong program: a block's chroma rounded down, not to nearest.
override chroma_rounds_down: bool = false;

struct Layout {
    // Pixels in a row and rows in the frame, both even.
    width: u32,
    height: u32,
    // Words in a row of either plane.
    stride: u32,
    pad0: u32,
}

@group(0) @binding(0) var<uniform> lay: Layout;
@group(0) @binding(1) var<storage, read> frame: array<vec2u>;
@group(0) @binding(2) var<storage, read_write> planes: array<u32>;

fn rgb(pixel: u32) -> vec3i {
    return vec3i((vec3u(pixel) >> vec3u(16u, 8u, 0u)) & vec3u(255u));
}

fn luma(color: vec3i) -> u32 {
    return u32(16 + ((dot(color, vec3i(47, 157, 16)) + 128) >> 8u));
}

fn block(pair: u32, row: u32) -> vec3u {
    if pair >= lay.width / 2u {
        return vec3u(0u);
    }
    let first = row * lay.width + pair;
    let top = frame[first];
    let bottom = frame[first + lay.width / 2u];
    let a = rgb(top.x);
    let b = rgb(top.y);
    let c = rgb(bottom.x);
    let d = rgb(bottom.y);
    let sum = a + b + c + d;
    let half = select(512, 0, chroma_rounds_down);
    let cb = u32(128 + ((dot(sum, vec3i(-26, -86, 112)) + half) >> 10u));
    let cr = u32(128 + ((dot(sum, vec3i(112, -102, -10)) + half) >> 10u));
    return vec3u(luma(a) | (luma(b) << 8u), luma(c) | (luma(d) << 8u), cb | (cr << 8u));
}

@compute @workgroup_size(256)
fn convert(@builtin(global_invocation_id) gid: vec3u) {
    if gid.x >= lay.stride {
        return;
    }
    let pair = gid.x * 2u;
    let packed = block(pair, gid.y) | (block(pair + 1u, gid.y) << vec3u(16u));
    let top = gid.y * 2u * lay.stride + gid.x;
    planes[top] = packed.x;
    planes[top + lay.stride] = packed.y;
    planes[(lay.height + gid.y) * lay.stride + gid.x] = packed.z;
}
