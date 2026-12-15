import io
import json
import math
import os
import struct
import sys

import numpy as np
import OpenEXR
from PIL import Image

OUT = sys.argv[1]
BANDS = [0.001, 0.18, 1.0, 1000.0]
SKY_SIZE = (512, 256)
SUN = {"azimuth": 40.0, "elevation": 35.0, "radius": 2.5, "radiance": 1000.0, "sky": 1.0}
ISO_NAMESPACE = b"urn:iso:std:iso:ts:21496:-1\x00"


def write(name, data):
    with open(os.path.join(OUT, name), "wb") as f:
        f.write(data)


def bands_image():
    img = np.zeros((32, 64, 3), dtype=np.float32)
    for i, v in enumerate(BANDS):
        img[:, i * 16:(i + 1) * 16, :] = v
    return img


def direction(phi, theta):
    return np.stack([np.sin(theta) * np.sin(phi), np.cos(theta), -np.sin(theta) * np.cos(phi)], axis=-1)


def sun_sky():
    w, h = SKY_SIZE
    sub = 4
    xs = (np.arange(w * sub) + 0.5) / (w * sub)
    ys = (np.arange(h * sub) + 0.5) / (h * sub)
    phi, theta = np.meshgrid((xs - 0.5) * 2 * math.pi, ys * math.pi)
    d = direction(phi, theta)
    sun = direction(np.radians(SUN["azimuth"]), np.radians(90 - SUN["elevation"]))
    inside = (d * sun).sum(axis=-1) >= math.cos(math.radians(SUN["radius"]))
    cover = inside.reshape(h, sub, w, sub).mean(axis=(1, 3))
    v = SUN["sky"] + (SUN["radiance"] - SUN["sky"]) * cover
    return np.repeat(v[:, :, None], 3, axis=2).astype(np.float32)


def rgbe(img):
    m = img.max(axis=2)
    mant, exp = np.frexp(m)
    scale = np.where(m > 1e-32, mant * 256.0 / np.where(m > 1e-32, m, 1), 0)
    rgb = np.floor(img * scale[:, :, None]).astype(np.uint8)
    e = np.where(m > 1e-32, exp + 128, 0).astype(np.uint8)
    return np.concatenate([rgb, e[:, :, None]], axis=2)


def rle_channel(data):
    out = bytearray()
    i, n = 0, len(data)
    while i < n:
        j = i
        while j < n and j - i < 127 and data[j] == data[i]:
            j += 1
        if j - i >= 4:
            out += bytes([128 + (j - i), data[i]])
            i = j
            continue
        k = i
        while k < n and k - i < 128:
            r = k
            while r < n and r - k < 4 and data[r] == data[k]:
                r += 1
            if r - k >= 4:
                break
            k += 1
        out += bytes([k - i]) + bytes(data[i:k])
        i = k
    return bytes(out)


def radiance_rle(img):
    h, w, _ = img.shape
    px = rgbe(img)
    out = bytearray(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n" + f"-Y {h} +X {w}\n".encode())
    for y in range(h):
        out += bytes([2, 2, w >> 8, w & 255])
        for c in range(4):
            out += rle_channel(px[y, :, c].tobytes())
    return bytes(out)


def exr(path, img, compression, tiled=False):
    header = {"compression": compression, "type": OpenEXR.tiledimage if tiled else OpenEXR.scanlineimage}
    if tiled:
        td = OpenEXR.TileDescription()
        td.xSize, td.ySize, td.mode, td.roundingMode = 16, 16, OpenEXR.ONE_LEVEL, OpenEXR.ROUND_DOWN
        header["tiles"] = td
    with OpenEXR.File(header, {"RGB": img.astype(np.float16)}) as f:
        f.write(os.path.join(OUT, path))


def app2(payload):
    return b"\xff\xe2" + struct.pack(">H", len(payload) + 2) + payload


def after_app0(jpeg):
    assert jpeg[2:4] == b"\xff\xe0"
    return 4 + struct.unpack(">H", jpeg[4:6])[0]


def iso_metadata(base_headroom, alt_headroom, gain_min, gain_max, gamma):
    d = 1_000_000
    body = struct.pack(">HHB", 0, 0, 0x40)
    body += struct.pack(">IIII", round(base_headroom * d), d, round(alt_headroom * d), d)
    body += struct.pack(">iIiIIIiIiI", round(gain_min * d), d, round(gain_max * d), d, round(gamma * d), d, 0, d, 0, d)
    return ISO_NAMESPACE + body


def jpeg(arr, mode):
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, "JPEG", quality=100, subsampling=0)
    return buf.getvalue()


def gain_map_jpeg(base_rgb8, map8, meta, keep_metadata=True):
    base = jpeg(base_rgb8, "RGB")
    gmap = jpeg(map8, "L")
    if keep_metadata:
        at = after_app0(gmap)
        gmap = gmap[:at] + app2(meta) + gmap[at:]
    at = after_app0(base)
    iso_primary = app2(ISO_NAMESPACE + struct.pack(">HH", 0, 0)) if keep_metadata else b""

    def mpf(primary_len, tiff_start):
        entries = struct.pack(">IIIHH", 0x20030000, primary_len, 0, 0, 0)
        entries += struct.pack(">IIIHH", 0, len(gmap), primary_len - tiff_start, 0, 0)
        ifd = struct.pack(">H", 3)
        ifd += struct.pack(">HHI4s", 0xB000, 7, 4, b"0100")
        ifd += struct.pack(">HHII", 0xB001, 4, 1, 2)
        ifd += struct.pack(">HHII", 0xB002, 7, 32, 8 + 2 + 36 + 4)
        ifd += struct.pack(">I", 0)
        return app2(b"MPF\x00" + b"MM\x00\x2a" + struct.pack(">I", 8) + ifd + entries)

    probe = mpf(0, 0)
    primary_len = len(base) + len(iso_primary) + len(probe)
    tiff_start = at + len(iso_primary) + 4 + 4
    primary = base[:at] + iso_primary + mpf(primary_len, tiff_start) + base[at:]
    assert len(primary) == primary_len
    return primary + gmap


def srgb_encode(v):
    return np.where(v <= 0.0031308, 12.92 * v, 1.055 * np.power(v, 1 / 2.4) - 0.055)


def srgb_decode8(b):
    c = b / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def bc6h_unquantize_finish(q):
    unq = np.where(q == 0, 0, np.where(q == 1023, 0xFFFF, q * 64 + 32))
    return unq


WEIGHTS = np.array([0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64])


def bc6h_palette(e0, e1):
    a = bc6h_unquantize_finish(e0)
    b = bc6h_unquantize_finish(e1)
    v = ((64 - WEIGHTS[:, None]) * a[None, :] + WEIGHTS[:, None] * b[None, :] + 32) >> 6
    halves = ((v * 31) >> 6).astype(np.uint16)
    return halves.view(np.float16).astype(np.float32)


def bc6h_mode11(img):
    h, w, _ = img.shape
    half = img.astype(np.float16)
    bits = half.view(np.uint16).astype(np.int64)
    blocks = bytearray()
    decoded = np.zeros((h, w, 3), dtype=np.float32)
    for by in range(0, h, 4):
        for bx in range(0, w, 4):
            src = half[by:by + 4, bx:bx + 4].reshape(16, 3).astype(np.float32)
            hb = bits[by:by + 4, bx:bx + 4].reshape(16, 3)
            q = np.clip(np.round((hb - 15) / 31), 0, 1022).astype(np.int64)
            lum = (src * np.array([0.2126, 0.7152, 0.0722])).sum(axis=1)
            e0, e1 = q[int(np.argmin(lum))], q[int(np.argmax(lum))]
            pal = bc6h_palette(e0, e1)
            err = ((src[:, None, :] - pal[None, :, :]) ** 2).sum(axis=2)
            idx = np.argmin(err, axis=1)
            if idx[0] >= 8:
                e0, e1 = e1, e0
                idx = 15 - idx
                pal = bc6h_palette(e0, e1)
            value = 0x03
            at = 5
            for comp in list(e0) + list(e1):
                value |= int(comp) << at
                at += 10
            value |= int(idx[0]) << at
            at += 3
            for i in idx[1:]:
                value |= int(i) << at
                at += 4
            assert at == 128
            blocks += value.to_bytes(16, "little")
            decoded[by:by + 4, bx:bx + 4] = pal[idx].reshape(4, 4, 3)
    return bytes(blocks), decoded


def ktx2_bc6h(w, h, blocks):
    sample = struct.pack("<HBB4BII", 0, 127, 0x80, 0, 0, 0, 0, 0, 0x3F800000)
    block = struct.pack("<IHHBBBB4B8B", 0, 2, 24 + len(sample), 131, 1, 1, 0, 3, 3, 0, 0, 16, 0, 0, 0, 0, 0, 0, 0) + sample
    dfd = struct.pack("<I", 4 + len(block)) + block
    dfd_at = 80 + 24
    data_at = (dfd_at + len(dfd) + 15) // 16 * 16
    out = b"\xabKTX 20\xbb\r\n\x1a\n"
    out += struct.pack("<9I", 143, 1, w, h, 0, 0, 1, 1, 0)
    out += struct.pack("<IIIIQQ", dfd_at, len(dfd), 0, 0, 0, 0)
    out += struct.pack("<QQQ", data_at, len(blocks), len(blocks))
    out += dfd
    out += b"\x00" * (data_at - len(out))
    return out + blocks


def crafted_dwaa():
    yy, xx = np.mgrid[0:16, 0:32]
    img = np.stack([0.5 + 0.4 * np.sin(xx / 5.0), 0.5 + 0.4 * np.cos(yy / 4.0), 0.25 + xx * yy / 4096.0], axis=2).astype(np.float16)
    path = os.path.join(OUT, "dwaa-crafted.exr")
    with OpenEXR.File({"compression": OpenEXR.DWAA_COMPRESSION, "type": OpenEXR.scanlineimage}, {"RGB": img}) as f:
        f.write(path)
    data = bytearray(open(path, "rb").read())
    at = 8
    while data[at] != 0:
        name_end = data.index(0, at)
        type_end = data.index(0, name_end + 1)
        size = struct.unpack("<I", data[type_end + 1:type_end + 5])[0]
        at = type_end + 5 + size
    at += 1
    chunk = struct.unpack("<Q", data[at:at + 8])[0]
    fields = chunk + 8
    little = struct.unpack("<Q", data[fields:fields + 8])[0]
    order = "<" if little == 2 else ">"
    assert struct.unpack(order + "Q", data[fields:fields + 8])[0] == 2
    ac_count_at = fields + 8 * 8
    honest = struct.unpack(order + "Q", data[ac_count_at:ac_count_at + 8])[0]
    claimed = 1 << 40
    data[ac_count_at:ac_count_at + 8] = struct.pack(order + "Q", claimed)
    write("dwaa-crafted.exr", bytes(data))
    return {"chunk": 0, "chunk_offset": chunk, "ac_count_offset": ac_count_at, "byte_order": "little" if order == "<" else "big",
            "honest_ac_count": honest, "claimed_ac_count": claimed, "bytes": len(data), "capacity": 16 * 32 * 3}


def main():
    os.makedirs(OUT, exist_ok=True)
    img = bands_image()
    for name, c in [("none", OpenEXR.NO_COMPRESSION), ("rle", OpenEXR.RLE_COMPRESSION), ("zips", OpenEXR.ZIPS_COMPRESSION),
                    ("zip", OpenEXR.ZIP_COMPRESSION), ("piz", OpenEXR.PIZ_COMPRESSION), ("b44", OpenEXR.B44_COMPRESSION),
                    ("dwaa", OpenEXR.DWAA_COMPRESSION)]:
        exr(f"bands-{name}.exr", img, c)
    exr("bands-tiled.exr", img, OpenEXR.ZIP_COMPRESSION, tiled=True)
    parts = [OpenEXR.Part({"compression": OpenEXR.ZIP_COMPRESSION, "type": OpenEXR.scanlineimage}, {"RGB": (img * k).astype(np.float16)}, name=n)
             for n, k in (("beauty", 1.0), ("extra1", 2.0), ("extra2", 3.0))]
    with OpenEXR.File(parts) as f:
        f.write(os.path.join(OUT, "bands-multipart.exr"))

    base = np.full((16, 16, 3), 188, dtype=np.uint8)
    gmap = np.full((16, 16), 143, dtype=np.uint8)
    meta = iso_metadata(0.0, 4.0, 0.0, 4.0, 2.0)
    write("gainmap.jpg", gain_map_jpeg(base, gmap, meta))
    write("gainmap-stripped.jpg", gain_map_jpeg(base, gmap, meta, keep_metadata=False))

    sky = sun_sky()
    write("sky.hdr", radiance_rle(sky))
    exr("sky.exr", sky, OpenEXR.ZIP_COMPRESSION)
    base_linear = srgb_decode8(188)
    stops = np.log2(sky[:, :, 0] / base_linear)
    lo, hi = float(stops.min()), float(stops.max())
    sky_map = np.round((stops - lo) / (hi - lo) * 255).astype(np.uint8)
    sky_base = np.full((SKY_SIZE[1], SKY_SIZE[0], 3), 188, dtype=np.uint8)
    write("sky.jpg", gain_map_jpeg(sky_base, sky_map, iso_metadata(0.0, hi, lo, hi, 1.0)))
    blocks, decoded = bc6h_mode11(sky)
    write("sky.ktx2", ktx2_bc6h(SKY_SIZE[0], SKY_SIZE[1], blocks))
    source = sky.astype(np.float16).astype(np.float32)
    rel = np.abs(decoded - source).max(axis=2) / np.maximum(source.max(axis=2), 1e-6)
    stated = {"encoder": "tests/acceptance/1635/tool/fixtures.py bc6h_mode11 (BC6H unsigned, mode 11, one region, 10-bit endpoints)",
              "source": "sky.exr", "max_relative_error": float(rel.max())}
    write("sky.ktx2.json", (json.dumps(stated, indent=2) + "\n").encode())
    crafted = crafted_dwaa()
    write("dwaa-crafted.json", (json.dumps(crafted, indent=2) + "\n").encode())
    write("sky.json", (json.dumps({"size": list(SKY_SIZE), **SUN}, indent=2) + "\n").encode())


main()
