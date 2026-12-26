import ctypes
import json
import sys

library_path, model_path = sys.argv[1], sys.argv[2]
lib = ctypes.CDLL(library_path)
handle = ctypes.c_void_p
u32 = ctypes.c_uint32
u64 = ctypes.c_uint64

UNITS = ["micron", "millimeter", "centimeter", "inch", "foot", "meter"]


class Lib3mfError(Exception):
    pass


def last_error(instance):
    needed = u32(0)
    has = ctypes.c_bool(False)
    lib.lib3mf_getlasterror(instance, u32(0), ctypes.byref(needed), None, ctypes.byref(has))
    if not has.value:
        return ""
    buffer = ctypes.create_string_buffer(needed.value + 1)
    lib.lib3mf_getlasterror(instance, u32(needed.value + 1), ctypes.byref(needed), buffer, ctypes.byref(has))
    return buffer.value.decode("utf8", "replace")


def call(name, instance, *args):
    code = getattr(lib, name)(instance, *args)
    if code != 0:
        raise Lib3mfError(f"{name} returned {code}: {last_error(instance)}")


def version():
    major, minor, micro = u32(), u32(), u32()
    lib.lib3mf_getlibraryversion(ctypes.byref(major), ctypes.byref(minor), ctypes.byref(micro))
    return f"{major.value}.{minor.value}.{micro.value}"


class Transform(ctypes.Structure):
    _fields_ = [("fields", (ctypes.c_float * 3) * 4)]


class Position(ctypes.Structure):
    _fields_ = [("coordinates", ctypes.c_float * 3)]


class Triangle(ctypes.Structure):
    _fields_ = [("indices", ctypes.c_uint32 * 3)]


IDENTITY = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0], [0.0, 0.0, 0.0]]


def compose(inner, outer):
    rows = []
    for r in range(4):
        row = []
        for c in range(3):
            value = sum(inner[r][k] * outer[k][c] for k in range(3))
            if r == 3:
                value += outer[3][c]
            row.append(value)
        rows.append(row)
    return rows


def rows_of(transform):
    return [[float(transform.fields[r][c]) for c in range(3)] for r in range(4)]


def place(matrix, p):
    return [p[0] * matrix[0][c] + p[1] * matrix[1][c] + p[2] * matrix[2][c] + matrix[3][c] for c in range(3)]


def mesh_triangles(mesh, matrix):
    needed = u64(0)
    call("lib3mf_meshobject_getvertices", mesh, u64(0), ctypes.byref(needed), None)
    vertices = (Position * max(needed.value, 1))()
    call("lib3mf_meshobject_getvertices", mesh, u64(needed.value), ctypes.byref(needed), vertices)
    count = u64(0)
    call("lib3mf_meshobject_gettriangleindices", mesh, u64(0), ctypes.byref(count), None)
    triangles = (Triangle * max(count.value, 1))()
    call("lib3mf_meshobject_gettriangleindices", mesh, u64(count.value), ctypes.byref(count), triangles)
    points = [place(matrix, [float(c) for c in vertices[i].coordinates]) for i in range(needed.value)]
    return [[points[k] for k in triangles[t].indices] for t in range(count.value)]


def object_triangles(obj, matrix):
    is_mesh = ctypes.c_bool(False)
    call("lib3mf_object_ismeshobject", obj, ctypes.byref(is_mesh))
    if is_mesh.value:
        return mesh_triangles(obj, matrix)
    is_components = ctypes.c_bool(False)
    call("lib3mf_object_iscomponentsobject", obj, ctypes.byref(is_components))
    if not is_components.value:
        return []
    count = u32(0)
    call("lib3mf_componentsobject_getcomponentcount", obj, ctypes.byref(count))
    out = []
    for index in range(count.value):
        component = handle()
        call("lib3mf_componentsobject_getcomponent", obj, u32(index), ctypes.byref(component))
        child = handle()
        call("lib3mf_component_getobjectresource", component, ctypes.byref(child))
        transform = Transform()
        call("lib3mf_component_gettransform", component, ctypes.byref(transform))
        out += object_triangles(child, compose(rows_of(transform), matrix))
    return out


def read(path):
    data = open(path, "rb").read()
    model = handle()
    call_result = lib.lib3mf_createmodel(ctypes.byref(model))
    if call_result != 0:
        raise Lib3mfError(f"lib3mf_createmodel returned {call_result}")
    reader = handle()
    call("lib3mf_model_queryreader", model, b"3mf", ctypes.byref(reader))
    call("lib3mf_reader_setstrictmodeactive", reader, ctypes.c_bool(True))
    buffer = (ctypes.c_uint8 * len(data)).from_buffer_copy(data)
    error = None
    try:
        call("lib3mf_reader_readfrombuffer", reader, u64(len(data)), buffer)
    except Lib3mfError as e:
        error = str(e)
    warning_count = u32(0)
    call("lib3mf_reader_getwarningcount", reader, ctypes.byref(warning_count))
    warnings = []
    for index in range(warning_count.value):
        code = u32(0)
        needed = u32(0)
        lib.lib3mf_reader_getwarning(reader, u32(index), ctypes.byref(code), u32(0), ctypes.byref(needed), None)
        text = ctypes.create_string_buffer(needed.value + 1)
        lib.lib3mf_reader_getwarning(reader, u32(index), ctypes.byref(code), u32(needed.value + 1), ctypes.byref(needed), text)
        warnings.append({"code": code.value, "message": text.value.decode("utf8", "replace")})
    report = {"reader": f"lib3mf@{version()}", "error": error, "warnings": warnings, "unit": None, "items": []}
    if error is not None:
        return report
    unit = ctypes.c_int32(-1)
    call("lib3mf_model_getunit", model, ctypes.byref(unit))
    report["unit"] = UNITS[unit.value] if 0 <= unit.value < len(UNITS) else unit.value
    items = handle()
    call("lib3mf_model_getbuilditems", model, ctypes.byref(items))
    more = ctypes.c_bool(False)
    call("lib3mf_builditemiterator_movenext", items, ctypes.byref(more))
    while more.value:
        item = handle()
        call("lib3mf_builditemiterator_getcurrent", items, ctypes.byref(item))
        obj = handle()
        call("lib3mf_builditem_getobjectresource", item, ctypes.byref(obj))
        transform = Transform()
        call("lib3mf_builditem_getobjecttransform", item, ctypes.byref(transform))
        report["items"].append({"triangles": object_triangles(obj, rows_of(transform))})
        call("lib3mf_builditemiterator_movenext", items, ctypes.byref(more))
    return report


print(json.dumps(read(model_path)))
