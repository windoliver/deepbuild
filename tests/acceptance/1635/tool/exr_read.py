import json
import os
import sys

import OpenEXR

path, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
parts = []
with OpenEXR.File(path, separate_channels=True) as f:
    for p, part in enumerate(f.parts):
        channels = {}
        for name, channel in part.channels.items():
            pixels = channel.pixels
            file = f"{p}-{name}.raw"
            with open(os.path.join(out, file), "wb") as raw:
                raw.write(pixels.astype(pixels.dtype.newbyteorder("<")).tobytes())
            channels[name] = {"dtype": str(pixels.dtype), "shape": list(pixels.shape), "file": file}
        header = part.header
        parts.append({
            "name": part.name(),
            "compression": str(header.get("compression")),
            "type": str(header.get("type")),
            "channels": channels,
        })
print(json.dumps({"parts": parts}))
