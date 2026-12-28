use deep_canvas::camera::Vec3;
use deep_canvas::ops::sqrt;

use super::Affine3;

pub(super) fn rotation_of(m: &Affine3) -> [Vec3; 3] {
    let mut out = [[0.0; 3]; 3];
    for j in 0..3 {
        let l = sqrt(m[0][j] * m[0][j] + m[1][j] * m[1][j] + m[2][j] * m[2][j]);
        for (i, row) in out.iter_mut().enumerate() {
            row[j] = if l > 0.0 {
                m[i][j] / l
            } else {
                f64::from(u8::from(i == j))
            };
        }
    }
    out
}
