import json
import sys

from mathutils import Vector


def loaded_module_with(*names):
    for module in list(sys.modules.values()):
        try:
            if all(name in vars(module) for name in names):
                return module
        except Exception:
            pass
    raise SystemExit("the reference has no loaded module with " + ", ".join(names))


tool = loaded_module_with("app", "data", "context", "ops", "types")
world_to_camera_view = loaded_module_with("world_to_camera_view").world_to_camera_view

source, sink = sys.argv[sys.argv.index("--") + 1:][:2]
with open(source) as handle:
    spec = json.load(handle)

scene = tool.context.scene
lens = tool.data.cameras.new("reference")
eye = tool.data.objects.new("reference", lens)
scene.collection.objects.link(eye)
scene.camera = eye
scene.render.resolution_percentage = 100
scene.render.pixel_aspect_x = 1
scene.render.pixel_aspect_y = 1

frames = []
for frame in spec["frames"]:
    width, height = frame["size"]
    words = frame["camera"]
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    lens.type = "PERSP"
    lens.lens = words["lens"]
    lens.sensor_width = words["sensor_width"]
    lens.sensor_height = words["sensor_height"]
    lens.sensor_fit = words["sensor_fit"]
    lens.shift_x = words["shift_x"]
    lens.shift_y = words["shift_y"]
    eye.rotation_mode = "XYZ"
    eye.location = words["location"]
    eye.rotation_euler = words["rotation_euler"]
    tool.context.view_layer.update()
    px = []
    for point in frame["points"]:
        ndc = world_to_camera_view(scene, eye, Vector(point))
        px.append([ndc.x * width, (1.0 - ndc.y) * height])
    frames.append({"id": frame["id"], "px": px})

with open(sink, "w") as handle:
    json.dump({"version": tool.app.version_string, "frames": frames}, handle)
