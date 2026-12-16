import json
import sys

import numpy as np
import OpenEXR
from PIL import Image, ImageDraw

SCALE = 4
GAP = 8
LABEL_W = 150
HEAD_H = 22
BG = (44, 46, 52)
INK = (235, 236, 240)
PALETTE = [(230, 159, 0), (86, 180, 233), (0, 158, 115), (240, 228, 66), (0, 114, 178), (213, 94, 0), (204, 121, 167)]


def channels_of(path):
    with OpenEXR.File(path, separate_channels=True) as f:
        part = f.parts[0]
        manifest = part.header.get("manifest")
        return {name: c.pixels for name, c in part.channels.items()}, manifest


def srgb(v):
    v = np.clip(v, 0.0, 1.0)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.power(v, 1 / 2.4) - 0.055)


def color_cell(ch):
    rgb = np.stack([ch["color.R"], ch["color.G"], ch["color.B"]], axis=-1).astype(np.float32)
    return (srgb(rgb) * 255 + 0.5).astype(np.uint8)


def id_cell(ch):
    ids = ch["id.ID"].astype(np.int64)
    out = np.zeros(ids.shape + (3,), np.uint8)
    for v in np.unique(ids):
        if v:
            out[ids == v] = PALETTE[(int(v) - 1) % len(PALETTE)]
    return out


def matte_layer(ch, name):
    found = [k for k in ch if k == f"matte.{name}" or k.startswith(f"matte.{name}.")]
    return ch[found[0]].astype(np.float32) if found else None


def gray_cell(v):
    g = (np.clip(v, 0.0, 1.0) * 255 + 0.5).astype(np.uint8)
    return np.stack([g, g, g], axis=-1)


def missing_cell(shape):
    out = np.zeros(shape + (3,), np.uint8)
    out[:, :] = (70, 72, 80)
    return out


def big(cell):
    return Image.fromarray(cell).resize((cell.shape[1] * SCALE, cell.shape[0] * SCALE), Image.NEAREST)


spec = json.load(open(sys.argv[1]))
readings = []
rows = []
for row in spec["rows"]:
    ch, manifest = channels_of(row["path"])
    shape = ch["id.ID"].shape
    cells = [("color", color_cell(ch), False), ("id", id_cell(ch), False)]
    reading = {"label": row["label"], "channels": sorted(ch), "manifest": manifest, "mattes": {}}
    for name in row["mattes"]:
        v = matte_layer(ch, name)
        cells.append((f"matte.{name}", gray_cell(v) if v is not None else missing_cell(shape), v is None))
        if v is not None:
            reading["mattes"][name] = {f"{x},{y}": round(float(v[y, x]), 4) for x, y in row["probes"]}
    readings.append(reading)
    rows.append((row["label"], cells))

cell_w = max(c.shape[1] for _, cells in rows for _, c, _ in cells) * SCALE
cell_h = max(c.shape[0] for _, cells in rows for _, c, _ in cells) * SCALE
columns = max(len(cells) for _, cells in rows)
sheet = Image.new("RGB", (LABEL_W + columns * (cell_w + GAP), len(rows) * (cell_h + HEAD_H + GAP)), BG)
draw = ImageDraw.Draw(sheet)
for r, (label, cells) in enumerate(rows):
    y = r * (cell_h + HEAD_H + GAP)
    draw.text((8, y + HEAD_H + cell_h // 2 - 6), label, fill=INK)
    for c, (title, cell, missing) in enumerate(cells):
        x = LABEL_W + c * (cell_w + GAP)
        draw.text((x, y + 4), title, fill=INK)
        sheet.paste(big(cell), (x, y + HEAD_H))
        if missing:
            draw.text((x + 8, y + HEAD_H + cell_h // 2 - 6), "no such layer", fill=INK)
sheet.save(spec["out"])
print(json.dumps(readings))
