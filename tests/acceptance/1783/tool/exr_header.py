import json
import sys

import OpenEXR


def box(b):
    return [[int(v) for v in b[0]], [int(v) for v in b[1]]]


parts = []
with OpenEXR.File(sys.argv[1], header_only=True) as f:
    for part in f.parts:
        header = part.header
        parts.append({
            "dataWindow": box(header["dataWindow"]),
            "displayWindow": box(header["displayWindow"]),
            "strings": {k: v for k, v in header.items() if isinstance(v, str)},
        })
print(json.dumps({"parts": parts}))
