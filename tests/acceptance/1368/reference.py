import hashlib
import json
import math
import sys

import contourpy
import numpy as np

GRID = {"cols": 241, "rows": 161, "west": 20.0, "north": 47.0, "step": 0.005}
PLANE = {"base": 400.0, "per_col": 0.35, "per_row": -0.2}
BUMPS = [
    [380.0, 60.0, 50.0, 22.0],
    [320.0, 150.0, 40.0, 18.0],
    [-260.0, 105.0, 95.0, 20.0],
    [300.0, 190.0, 120.0, 25.0],
    [250.0, 55.0, 125.0, 16.0],
    [-200.0, 200.0, 50.0, 14.0],
    [180.0, 120.0, 140.0, 12.0],
]
INTERVAL = 50.0


def height(col, row):
    h = PLANE["base"] + PLANE["per_col"] * col + PLANE["per_row"] * row
    for a, cx, cy, r in BUMPS:
        dx = col - cx
        dy = row - cy
        h = h + a / (1.0 + (dx * dx + dy * dy) / (r * r))
    return h


def main(out_path):
    cols, rows, step = GRID["cols"], GRID["rows"], GRID["step"]
    z = np.empty((rows, cols), dtype=np.float32)
    for row in range(rows):
        for col in range(cols):
            z[row, col] = np.float32(height(float(col), float(row)))
    digest = hashlib.sha256(z.astype("<f4").tobytes()).hexdigest()
    lo, hi = float(z.min()), float(z.max())
    levels = [k * INTERVAL for k in range(math.floor(lo / INTERVAL) + 1, math.ceil(hi / INTERVAL)) if lo < k * INTERVAL < hi]
    on_level = [lv for lv in levels if np.any(z == np.float32(lv))]
    if on_level:
        raise SystemExit(f"a sample equals a level: {on_level}")
    lon = np.array([GRID["west"] + (c + 0.5) * step for c in range(cols)])
    lat = np.array([GRID["north"] - (r + 0.5) * step for r in range(rows)])
    gen = contourpy.contour_generator(lon, lat[::-1], z[::-1, :].astype(np.float64), name="serial", line_type="SeparateCode", corner_mask=False, quad_as_tri=False)
    per_level = []
    for level in levels:
        points, codes = gen.lines(level)
        closed = sum(1 for c in codes if c[-1] == 79)
        length = 0.0
        for p in points:
            d = np.diff(p, axis=0)
            length += float(np.sum(np.hypot(d[:, 0], d[:, 1])))
        per_level.append({"level": level, "lines": len(points), "closed": closed, "open": len(points) - closed, "length_deg": length})
    reading = {
        "tool": "contourpy",
        "version": contourpy.__version__,
        "numpy": np.__version__,
        "license": "BSD-3-Clause",
        "call": "contour_generator(lon, lat ascending, z f64 of the f32 heights, name=serial, line_type=SeparateCode, corner_mask=False, quad_as_tri=False).lines(level)",
        "generator": {"grid": GRID, "plane": PLANE, "bumps": BUMPS},
        "heights_sha256": digest,
        "range": [lo, hi],
        "interval": INTERVAL,
        "levels": levels,
        "per_level": per_level,
        "total": {
            "lines": sum(x["lines"] for x in per_level),
            "closed": sum(x["closed"] for x in per_level),
            "length_deg": sum(x["length_deg"] for x in per_level),
        },
    }
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(reading, f, indent=1)
        f.write("\n")


if __name__ == "__main__":
    main(sys.argv[1])
