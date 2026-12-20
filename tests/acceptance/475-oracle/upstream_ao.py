import json
import struct
import sys
import types

API_PARTS = ('context', 'data', 'ops', 'types', 'props', 'utils')
TRACER_SETTINGS = ('device', 'samples', 'pixel_filter_type', 'use_denoising', 'use_adaptive_sampling', 'filter_width')

api = next(m for m in list(sys.modules.values()) if isinstance(m, types.ModuleType) and all(k in m.__dict__ for k in API_PARTS))
job = json.load(open(sys.argv[sys.argv.index('--') + 1]))
scene = api.context.scene


def path_tracer():
    for engine in api.types.RenderEngine.__subclasses__():
        name = getattr(engine, 'bl_idname', None)
        settings = getattr(scene, name.lower(), None) if name else None
        if settings is not None and all(hasattr(settings, k) for k in TRACER_SETTINGS):
            return name, settings
    raise SystemExit('no path-traced engine is registered')


def box_mesh(name, centre, size):
    lo = [c - s / 2 for c, s in zip(centre, size)]
    hi = [c + s / 2 for c, s in zip(centre, size)]
    corners = [(x, y, z) for z in (lo[2], hi[2]) for y in (lo[1], hi[1]) for x in (lo[0], hi[0])]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    mesh = api.data.meshes.new(name)
    mesh.from_pydata(corners, [], faces)
    mesh.update()
    return mesh


def place(name, data):
    item = api.data.objects.new(name, data)
    scene.collection.objects.link(item)
    return item


def occlusion_as_emission(reach, samples):
    material = api.data.materials.new('occlusion')
    material.use_nodes = True
    nodes = material.node_tree.nodes
    nodes.clear()
    occlusion = nodes.new('ShaderNodeAmbientOcclusion')
    occlusion.samples = samples
    occlusion.only_local = False
    occlusion.inside = False
    occlusion.inputs['Distance'].default_value = reach
    glow = nodes.new('ShaderNodeEmission')
    glow.inputs['Strength'].default_value = 1.0
    out = nodes.new('ShaderNodeOutputMaterial')
    material.node_tree.links.new(occlusion.outputs['AO'], glow.inputs['Color'])
    material.node_tree.links.new(glow.outputs['Emission'], out.inputs['Surface'])
    return material


for item in list(api.data.objects):
    api.data.objects.remove(item, do_unlink=True)

floor_mesh = api.data.meshes.new('floor')
half = job['floor'] / 2
floor_mesh.from_pydata([(-half, -half, 0), (half, -half, 0), (half, half, 0), (-half, half, 0)], [], [(0, 1, 2, 3)])
floor_mesh.update()
floor_mesh.materials.append(occlusion_as_emission(job['reach'], job['ao_samples']))
place('floor', floor_mesh)
place('box', box_mesh('box', job['box']['centre'], job['box']['size']))

view = job['view']
lens = api.data.cameras.new('cam')
lens.type = 'ORTHO'
lens.ortho_scale = view['width']
lens.sensor_fit = 'HORIZONTAL'
lens.clip_start = 0.01
lens.clip_end = 100.0
cam = place('cam', lens)
cam.location = (view['target'][0], view['target'][1], view['height'])
cam.rotation_euler = (0.0, 0.0, 0.0)
scene.camera = cam

engine, settings = path_tracer()
render = scene.render
render.engine = engine
render.resolution_x, render.resolution_y = view['size']
render.resolution_percentage = 100
render.use_border = True
render.use_crop_to_border = False
render.border_min_x, render.border_max_x = 0.0, 1.0
render.border_min_y, render.border_max_y = job['band']
render.film_transparent = False
render.use_persistent_data = False
render.image_settings.file_format = 'OPEN_EXR'
render.image_settings.color_depth = '32'
render.image_settings.exr_codec = 'NONE'
render.filepath = job['exr']
settings.device = 'CPU'
settings.samples = job['samples']
settings.use_adaptive_sampling = False
settings.use_denoising = False
settings.pixel_filter_type = 'BOX'
settings.filter_width = 1.0
settings.seed = job['seed']

api.ops.render.render(write_still=True)

image = api.data.images.load(job['exr'])
width, height = image.size
pixels = image.pixels[:]
with open(job['out'], 'wb') as plane:
    for row in range(height - 1, -1, -1):
        start = row * width * 4
        plane.write(struct.pack('<%df' % width, *pixels[start:start + width * 4:4]))
json.dump({'engine': engine, 'device': settings.device, 'samples': settings.samples, 'size': [width, height]}, open(job['out'] + '.json', 'w'))
