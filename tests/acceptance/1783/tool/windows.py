import os
import sys

import numpy as np
import OpenEXR

OUT = sys.argv[1]
DISPLAY = (257, 129)
DATA = ((37, 19), (137, 81))
FILL = 0.25
MARK = 4.0
OVERHANG = 8
RING = 9.0


def write(name, data_window, rgb):
    header = {
        "compression": OpenEXR.ZIP_COMPRESSION,
        "type": OpenEXR.scanlineimage,
        "displayWindow": (np.array([0, 0], dtype=np.int32), np.array([DISPLAY[0] - 1, DISPLAY[1] - 1], dtype=np.int32)),
        "dataWindow": (np.array(data_window[0], dtype=np.int32), np.array(data_window[1], dtype=np.int32)),
    }
    channels = {c: rgb[:, :, i].astype(np.float16) for i, c in enumerate("RGB")}
    with OpenEXR.File(header, channels) as f:
        f.write(os.path.join(OUT, name))


def offset_inside():
    (x0, y0), (x1, y1) = DATA
    img = np.full((y1 - y0 + 1, x1 - x0 + 1, 3), FILL, dtype=np.float32)
    for y, x in ((0, 0), (0, -1), (-1, 0), (-1, -1)):
        img[y, x, :] = MARK
    write("window-offset.exr", DATA, img)


def overhanging():
    w, h = DISPLAY
    img = np.full((h + 2 * OVERHANG, w + 2 * OVERHANG, 3), RING, dtype=np.float32)
    img[OVERHANG:OVERHANG + h, OVERHANG:OVERHANG + w, :] = FILL
    write("window-overhang.exr", ((-OVERHANG, -OVERHANG), (w - 1 + OVERHANG, h - 1 + OVERHANG)), img)


os.makedirs(OUT, exist_ok=True)
offset_inside()
overhanging()
