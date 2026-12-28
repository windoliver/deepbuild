// BLAKE3 of a frame (issue #501). One BGRA8 pixel, read as a little-endian u32, is one message
// word; a block is 16 words and a chunk 16 blocks. `chunk` hashes each chunk of the frame to its
// 8-word chaining value; `parent` joins 64 nodes a workgroup, six tree levels a dispatch, in pairs
// and carries an odd last node up unchanged. The last compression of the frame carries ROOT, and
// its 8 words are the digest.

// The planted wrong program: a parent compresses (right, left).
override joins_right_left: bool = false;

// `chunk`: the frame's words. `parent`: the nodes of the level it reads.
@group(0) @binding(0) var<uniform> count: u32;
@group(0) @binding(1) var<storage, read> src: array<u32>;
@group(0) @binding(2) var<storage, read_write> dst: array<u32>;

const IV0 = vec4u(0x6A09E667u, 0xBB67AE85u, 0x3C6EF372u, 0xA54FF53Au);
const IV1 = vec4u(0x510E527Fu, 0x9B05688Cu, 0x1F83D9ABu, 0x5BE0CD19u);
const CHUNK_START = 1u;
const CHUNK_END = 2u;
const PARENT = 4u;
const ROOT = 8u;
const CHUNK_WORDS = 256u;
const JOINED = 64u;

struct Rows {
    a: vec4u,
    b: vec4u,
    c: vec4u,
    d: vec4u,
}

struct Node {
    lo: vec4u,
    hi: vec4u,
}

fn rotr(x: vec4u, n: u32) -> vec4u {
    return (x >> vec4u(n)) | (x << vec4u(32u - n));
}

fn mixed(r: Rows, x: vec4u, y: vec4u) -> Rows {
    let a1 = r.a + r.b + x;
    let d1 = rotr(r.d ^ a1, 16u);
    let c1 = r.c + d1;
    let b1 = rotr(r.b ^ c1, 12u);
    let a2 = a1 + b1 + y;
    let d2 = rotr(d1 ^ a2, 8u);
    let c2 = c1 + d2;
    return Rows(a2, rotr(b1 ^ c2, 7u), c2, d2);
}

fn turned(r: Rows) -> Rows {
    return Rows(r.a, r.b.yzwx, r.c.zwxy, r.d.wxyz);
}

fn turned_back(r: Rows) -> Rows {
    return Rows(r.a, r.b.wxyz, r.c.zwxy, r.d.yzwx);
}

// The new chaining value of `cv` and one block.
fn compress(cv: Node, m0: vec4u, m1: vec4u, m2: vec4u, m3: vec4u, tail: vec4u) -> Node {
    var s = Rows(cv.lo, cv.hi, IV0, tail);
    s = mixed(s, vec4u(m0.x, m0.z, m1.x, m1.z), vec4u(m0.y, m0.w, m1.y, m1.w));
    s = turned(s);
    s = mixed(s, vec4u(m2.x, m2.z, m3.x, m3.z), vec4u(m2.y, m2.w, m3.y, m3.w));
    s = turned_back(s);
    s = mixed(s, vec4u(m0.z, m0.w, m1.w, m1.x), vec4u(m1.z, m2.z, m0.x, m3.y));
    s = turned(s);
    s = mixed(s, vec4u(m0.y, m3.x, m2.y, m3.w), vec4u(m2.w, m1.y, m3.z, m2.x));
    s = turned_back(s);
    s = mixed(s, vec4u(m0.w, m2.z, m3.y, m1.w), vec4u(m1.x, m3.x, m0.z, m3.z));
    s = turned(s);
    s = mixed(s, vec4u(m1.z, m2.y, m2.w, m2.x), vec4u(m1.y, m0.x, m3.w, m0.y));
    s = turned_back(s);
    s = mixed(s, vec4u(m2.z, m3.x, m3.z, m3.y), vec4u(m1.w, m2.y, m0.w, m3.w));
    s = turned(s);
    s = mixed(s, vec4u(m1.x, m2.w, m1.y, m0.y), vec4u(m0.x, m0.z, m2.x, m1.z));
    s = turned_back(s);
    s = mixed(s, vec4u(m3.x, m2.y, m3.w, m3.z), vec4u(m3.y, m2.w, m2.z, m2.x));
    s = turned(s);
    s = mixed(s, vec4u(m1.w, m1.y, m0.x, m1.z), vec4u(m0.z, m0.w, m0.y, m1.x));
    s = turned_back(s);
    s = mixed(s, vec4u(m2.y, m2.w, m2.x, m3.w), vec4u(m3.z, m1.y, m3.x, m0.y));
    s = turned(s);
    s = mixed(s, vec4u(m3.y, m0.x, m0.z, m1.x), vec4u(m0.w, m2.z, m1.z, m1.w));
    s = turned_back(s);
    s = mixed(s, vec4u(m2.w, m1.y, m0.y, m2.x), vec4u(m3.w, m0.x, m2.y, m1.z));
    s = turned(s);
    s = mixed(s, vec4u(m3.z, m0.z, m0.w, m1.w), vec4u(m2.z, m3.x, m1.x, m3.y));
    s = turned_back(s);
    return Node(s.a ^ s.c, s.b ^ s.d);
}

fn word(i: u32, end: u32) -> u32 {
    return select(0u, src[i], i < end);
}

fn quad(i: u32, end: u32) -> vec4u {
    return vec4u(word(i, end), word(i + 1u, end), word(i + 2u, end), word(i + 3u, end));
}

// One invocation per chunk: its chaining value into `dst`.
@compute @workgroup_size(64)
fn chunk(@builtin(global_invocation_id) id: vec3<u32>) {
    let chunks = (count + CHUNK_WORDS - 1u) / CHUNK_WORDS;
    if id.x >= chunks {
        return;
    }
    let first = id.x * CHUNK_WORDS;
    let words = min(count - first, CHUNK_WORDS);
    let end = first + words;
    let blocks = (words + 15u) / 16u;
    var cv = Node(IV0, IV1);
    for (var b = 0u; b < blocks; b++) {
        let at = first + b * 16u;
        let len = min(end - at, 16u);
        let last = b == blocks - 1u;
        let flags = select(0u, CHUNK_START, b == 0u) | select(0u, CHUNK_END, last)
            | select(0u, ROOT, last && chunks == 1u);
        cv = compress(cv, quad(at, end), quad(at + 4u, end), quad(at + 8u, end),
            quad(at + 12u, end), vec4u(id.x, 0u, len * 4u, flags));
    }
    for (var k = 0u; k < 4u; k++) {
        dst[id.x * 8u + k] = cv.lo[k];
        dst[id.x * 8u + 4u + k] = cv.hi[k];
    }
}

fn node(i: u32) -> Node {
    let at = i * 8u;
    return Node(vec4u(src[at], src[at + 1u], src[at + 2u], src[at + 3u]),
        vec4u(src[at + 4u], src[at + 5u], src[at + 6u], src[at + 7u]));
}

fn joined(left: Node, right: Node, root: bool) -> Node {
    let tail = vec4u(0u, 0u, 64u, PARENT | select(0u, ROOT, root));
    if joins_right_left {
        return compress(Node(IV0, IV1), right.lo, right.hi, left.lo, left.hi, tail);
    }
    return compress(Node(IV0, IV1), left.lo, left.hi, right.lo, right.hi, tail);
}

var<workgroup> held: array<Node, 32>;

@compute @workgroup_size(32)
fn parent(
    @builtin(workgroup_id) group: vec3<u32>,
    @builtin(local_invocation_index) i: u32,
) {
    let first = group.x * JOINED;
    let whole = count <= JOINED;
    var n = min(count - min(first, count), JOINED);
    if i < (n + 1u) / 2u {
        var cv = node(first + i * 2u);
        if i * 2u + 1u < n {
            cv = joined(cv, node(first + i * 2u + 1u), whole && n == 2u);
        }
        held[i] = cv;
    }
    n = (n + 1u) / 2u;
    for (var level = 0u; level < 5u; level++) {
        workgroupBarrier();
        var cv = Node();
        let above = (n + 1u) / 2u;
        if n > 1u && i < above {
            cv = held[i * 2u];
            if i * 2u + 1u < n {
                cv = joined(cv, held[i * 2u + 1u], whole && n == 2u);
            }
        }
        workgroupBarrier();
        if n > 1u && i < above {
            held[i] = cv;
        }
        n = above;
    }
    workgroupBarrier();
    if i < 8u {
        let cv = held[0];
        dst[group.x * 8u + i] = select(cv.hi[i & 3u], cv.lo[i & 3u], i < 4u);
    }
}
