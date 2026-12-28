use crate::layout::*;
use crate::maths::*;
use crate::World;

#[inline(always)]
pub fn segment(w: World, p: u32, x: f64, mut i: u32) -> u32 {
    let last = l32(w.path(p) + P_POINT + 4) - 2;
    while i < last && lf(w.point(p, i + 1) + Q_S) <= x {
        i += 1;
    }
    i
}

#[inline(always)]
pub fn aside(v: u32, at: f64) -> f64 {
    let t = clamp(at / lf(v + V_SIDE_OVER), 0.0, 1.0);
    1.0 - t * t * (3.0 - 2.0 * t)
}

#[inline(always)]
fn back_from(w: World, v: u32, p: u32, i: u32, back: f64) -> (f64, f64, f64, f64) {
    let mut left = back;
    let mut q = p;
    let mut j = i;
    let mut hops = (p >= w.lanes) as u32;
    let mut a = w.point(q, j);
    while left > 0.0 {
        let mut end = lf(a + Q_S);
        if j == 0 {
            let before = if q >= w.lanes {
                li(w.path(q) + P_FROM)
            } else if hops < TRAIL {
                hops += 1;
                li(v + V_TRAIL + 4 * (hops - 1))
            } else {
                -1
            };
            if before < 0 {
                break;
            }
            q = before as u32;
            j = l32(w.path(q) + P_POINT + 4) - 1;
            a = w.point(q, j);
            end = lf(w.path(q) + P_LENGTH);
        }
        j -= 1;
        a -= POINT;
        left -= end - lf(a + Q_S);
    }
    let (dx, dy) = (lf(a + Q_DX), lf(a + Q_DY));
    (lf(a + Q_X) - dx * left, lf(a + Q_Y) - dy * left, dx, dy)
}

#[inline(always)]
pub fn pose(w: World, n: i32, v: u32, p: u32, x: f64) -> (f64, f64, f64) {
    let length = lf(v + V_LENGTH);
    let i = segment(w, p, x, l32(v + V_SEGMENT));
    s32(v + V_SEGMENT, i);
    let a = w.point(p, i);
    let into = x - lf(a + Q_S);
    let (dx, dy) = (lf(a + Q_DX), lf(a + Q_DY));
    let (mut fx, mut fy) = (lf(a + Q_X) + dx * into, lf(a + Q_Y) + dy * into);
    let changes = l32(v + V_ASIDE) != 0;
    let (mut long, mut slant) = (length, 0.0);
    let (mut bx, mut by, mut heading) = (dx, dy, lf(a + Q_HEADING));
    if length > into || changes {
        let (mut rx, mut ry, tx, ty) = back_from(w, v, p, i, length - into);
        if changes {
            let was = l32(w.link(n + 1) + N_PATH);
            let from = w.point(was, i);
            let into = lf(w.link(n + 1) + N_S) - lf(from + Q_S);
            let (ax, ay) = (
                lf(from + Q_X) + lf(from + Q_DX) * into,
                lf(from + Q_Y) + lf(from + Q_DY) * into,
            );
            let (cx, cy, _, _) = back_from(w, v, was, i, length - into);
            let since = lf(v + V_ODO) - lf(v + V_SIDE_FROM);
            let (front, rear) = (aside(v, since), aside(v, since - length));
            fx += (ax - fx) * front;
            fy += (ay - fy) * front;
            rx += (cx - rx) * rear;
            ry += (cy - ry) * rear;
        }
        (bx, by) = (fx - rx, fy - ry);
        let chord = max(sqrt(bx * bx + by * by), 1e-9);
        (bx, by) = (bx / chord, by / chord);
        long = max(length, 2.0 * length - chord);
        let turned = max(abs(bx * dy - by * dx), abs(bx * ty - by * tx));
        slant = 0.5 * lf(w.class(v) + C_WIDTH) * turned;
        heading = atan2(by, bx);
    }
    sf(v + V_LONG, long);
    sf(v + V_SLANT, slant);
    sf(v + V_NOSE, fx);
    sf(v + V_NOSE + 8, fy);
    sf(v + V_WAY, bx);
    sf(v + V_WAY + 8, by);
    (fx - 0.5 * length * bx, fy - 0.5 * length * by, heading)
}

#[inline(always)]
pub fn ahead(w: World, v: u32, o: u32) -> f64 {
    let (dx, dy) = (lf(v + V_WAY), lf(v + V_WAY + 8));
    let (ox, oy) = (lf(o + V_WAY), lf(o + V_WAY + 8));
    let (x, y) = (
        lf(o + V_NOSE) - lf(v + V_NOSE),
        lf(o + V_NOSE + 8) - lf(v + V_NOSE + 8),
    );
    let rear = x * dx + y * dy - lf(o + V_LENGTH) * (ox * dx + oy * dy);
    rear - 0.5 * lf(w.class(o) + C_WIDTH) * abs(ox * dy - oy * dx)
}
