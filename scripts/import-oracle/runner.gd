extends SceneTree

const RUNNER_VERSION := "3"
const PLAYER := "PATH:AnimationPlayer"
const PARAMS := {
	"bake_fps": "animation/fps",
	"trimming": "animation/trimming",
	"remove_unchanging_tracks": "animation/remove_immutable_tracks",
	"root_scale": "nodes/root_scale",
	"apply_root_scale": "nodes/apply_root_scale",
	"name_suffixes": "nodes/use_name_suffixes",
	"node_type_suffixes": "nodes/use_node_type_suffixes",
	"generate_lods": "meshes/generate_lods",
}
const INVERTED := {"bones_kept_as_nodes": "nodes/import_as_skeleton_bones"}
const PLAYER_PARAMS := {"key_optimization": "optimizer/enabled", "key_compression": "compression/enabled"}

var work := ""
var count := 0
var held: Node = null


func _initialize() -> void:
	work = OS.get_cmdline_user_args()[0]
	while true:
		var line := read_line()
		if line.is_empty():
			break
		var request = JSON.parse_string(line)
		if typeof(request) != TYPE_DICTIONARY:
			answer({"error": "a request is one JSON object a line"})
			continue
		match request.get("op", ""):
			"describe":
				answer(describe())
			"reset":
				reset()
				answer({"reset": true})
			"import":
				answer(imported(request))
			_:
				answer({"error": "unknown op %s" % request.get("op", "")})
	reset()
	quit()


func read_line() -> String:
	var bytes := PackedByteArray()
	while true:
		var got := OS.read_buffer_from_stdin(1)
		if got.is_empty():
			break
		if got[0] == 10:
			return bytes.get_string_from_utf8()
		bytes.append_array(got)
	return bytes.get_string_from_utf8()


func answer(reply: Dictionary) -> void:
	print(JSON.stringify(reply, "", true, true))


func reset() -> void:
	if held != null:
		held.free()
		held = null
	count += 1


func project(files: Dictionary) -> String:
	var dir := work.path_join("p%d" % count)
	DirAccess.make_dir_recursive_absolute(dir)
	files["project.godot"] = "config_version=5\n\n[application]\n\nconfig/name=\"import oracle\"\n"
	for name in files:
		var f := FileAccess.open(dir.path_join(name), FileAccess.WRITE)
		f.store_string(files[name])
		f.close()
	return dir


func run_import(dir: String) -> Dictionary:
	var output := []
	var status := OS.execute(OS.get_executable_path(), ["--headless", "--path", dir, "--import"], output, true)
	var plain := RegEx.create_from_string("\\x1b\\[[0-9;]*[A-Za-z]|[\\x00-\\x08\\x0b-\\x1f\\x7f]")
	return {"status": status, "log": plain.sub("\n".join(output), "", true)}


func describe() -> Dictionary:
	var dir := project({"scene.gltf": "{\"asset\":{\"version\":\"2.0\"},\"scene\":0,\"scenes\":[{\"nodes\":[]}]}"})
	run_import(dir)
	var cf := ConfigFile.new()
	var options := []
	if cf.load(dir.path_join("scene.gltf.import")) == OK and cf.has_section("params"):
		options = Array(cf.get_section_keys("params"))
	count += 1
	var info := Engine.get_version_info()
	return {
		"importer": {"name": Engine.get_copyright_info()[0]["name"], "version": "%s %s" % [info["string"], info["hash"]]},
		"runner": {"version": RUNNER_VERSION},
		"options": options,
	}


func settings_file(settings: Dictionary) -> String:
	var lines := ["[remap]", "", "importer=\"scene\"", "", "[params]", ""]
	for key in PARAMS:
		if settings.has(key):
			lines.append("%s=%s" % [PARAMS[key], var_to_str(settings[key])])
	for key in INVERTED:
		if settings.has(key):
			lines.append("%s=%s" % [INVERTED[key], var_to_str(not settings[key])])
	lines.append("gltf/naming_version=2")
	var player := {}
	for key in PLAYER_PARAMS:
		if settings.has(key):
			player[PLAYER_PARAMS[key]] = settings[key]
	if not player.is_empty():
		lines.append("_subresources=%s" % var_to_str({"nodes": {PLAYER: player}}))
	return "\n".join(lines) + "\n"


func imported(request: Dictionary) -> Dictionary:
	var source := FileAccess.get_file_as_string(request.get("gltf", ""))
	var gltf = JSON.parse_string(source)
	if typeof(gltf) != TYPE_DICTIONARY:
		return {"error": "the glTF can't be read"}
	var settings: Dictionary = request.get("settings", {})
	var dir := project({"scene.gltf": source, "scene.gltf.import": settings_file(settings)})
	var ran := run_import(dir)
	var status: int = ran["status"]
	var cf := ConfigFile.new()
	if cf.load(dir.path_join("scene.gltf.import")) != OK or not cf.has_section_key("remap", "path"):
		return {"error": "the import wrote no result (exit %d)" % status}
	var scene_path: String = dir.path_join(String(cf.get_value("remap", "path")).trim_prefix("res://"))
	var packed = ResourceLoader.load(scene_path, "", ResourceLoader.CACHE_MODE_IGNORE)
	if not packed is PackedScene:
		return {"error": "the imported scene can't be loaded (exit %d)" % status}
	held = packed.instantiate()
	var index := {}
	var nodes: Array = gltf.get("nodes", [])
	for i in nodes.size():
		var name := String(nodes[i].get("name", ""))
		for key in [name, name.validate_node_name(), name.replace(":", "_").replace("/", "_")]:
			if not index.has(key):
				index[key] = i
	var reply := read_scene(held, index)
	reply["applied"] = applied(cf, reply["players"])
	reply["log"] = ran["log"]
	reply.erase("players")
	return reply


func applied(cf: ConfigFile, players: Dictionary) -> Dictionary:
	var out := {}
	for key in PARAMS:
		out[key] = cf.get_value("params", PARAMS[key], null)
	for key in INVERTED:
		var value = cf.get_value("params", INVERTED[key], null)
		out[key] = null if value == null else not value
	var sub: Dictionary = cf.get_value("params", "_subresources", {})
	var player_settings: Dictionary = sub.get("nodes", {})
	var animations := {}
	for player in players:
		var own: Dictionary = player_settings.get("PATH:%s" % player, {})
		for clip in players[player]:
			animations[clip] = {"key_optimization": own.get("optimizer/enabled"), "key_compression": own.get("compression/enabled")}
	out["animations"] = animations
	return out


func matrix(t: Transform3D) -> Array:
	var b := t.basis
	return [b.x.x, b.x.y, b.x.z, 0.0, b.y.x, b.y.y, b.y.z, 0.0, b.z.x, b.z.y, b.z.z, 0.0, t.origin.x, t.origin.y, t.origin.z, 1.0]


func vector(v: Vector3) -> Array:
	return [v.x, v.y, v.z]


func world_of(root: Node, node: Node) -> Transform3D:
	var t := Transform3D.IDENTITY
	var at := node
	while at != null and at != root:
		if at is Node3D:
			t = at.transform * t
		at = at.get_parent()
	return t


func global_pose(skel: Skeleton3D, bone: int) -> Transform3D:
	var parent := skel.get_bone_parent(bone)
	var local := skel.get_bone_pose(bone)
	return local if parent < 0 else global_pose(skel, parent) * local


func mapped_above(root: Node, node: Node, index: Dictionary):
	var at := node.get_parent()
	while at != null and at != root:
		if index.has(String(at.name)):
			return index[String(at.name)]
		at = at.get_parent()
	return null


func all_nodes(node: Node, out: Array) -> Array:
	for child in node.get_children():
		out.append(child)
		all_nodes(child, out)
	return out


func body_type(node: Node):
	if node is Area3D:
		return "trigger"
	if node is AnimatableBody3D or node is CharacterBody3D:
		return "kinematic"
	if node is StaticBody3D:
		return "static"
	if node is RigidBody3D:
		return "kinematic" if node.freeze and node.freeze_mode == RigidBody3D.FREEZE_MODE_KINEMATIC else "dynamic"
	return null


func material_on(shape: CollisionShape3D):
	for child in shape.get_children():
		if child is MeshInstance3D and child.mesh != null:
			for surface in child.mesh.get_surface_count():
				var material = child.get_active_material(surface)
				if material != null:
					return material.resource_name
	return null


func triangles_of(mesh: Mesh) -> int:
	var count := 0
	for surface in mesh.get_surface_count():
		var arrays := mesh.surface_get_arrays(surface)
		var indices = arrays[Mesh.ARRAY_INDEX]
		count += (indices.size() if indices != null else arrays[Mesh.ARRAY_VERTEX].size()) / 3
	return count


func level_groups(everything: Array, index: Dictionary) -> Array:
	var level := RegEx.create_from_string("^(.+)_LOD(\\d+)$")
	var groups := {}
	for node in everything:
		var found := level.search(String(node.name))
		if node is MeshInstance3D and node.mesh != null and found != null:
			var key := "%d/%s" % [node.get_parent().get_instance_id(), found.get_string(1)]
			if not groups.has(key):
				groups[key] = {}
			groups[key][int(found.get_string(2))] = node
	var out := []
	for key in groups:
		var levels: Array = groups[key].keys()
		levels.sort()
		var triangles := []
		for k in levels:
			triangles.append(triangles_of(groups[key][k].mesh))
		out.append({"node": index.get(String(groups[key][levels[0]].name)), "triangles": triangles})
	return out


func materials_of(everything: Array) -> Array:
	var names := []
	for node in everything:
		if node is MeshInstance3D and node.mesh != null:
			for surface in node.mesh.get_surface_count():
				var material = node.get_active_material(surface)
				if material != null and not material.resource_name.is_empty() and not names.has(material.resource_name):
					names.append(material.resource_name)
	names.sort()
	return names


func shape_of(shape: Shape3D) -> Dictionary:
	if shape is BoxShape3D:
		return {"kind": "box", "size": [shape.size.x, shape.size.y, shape.size.z]}
	if shape is SphereShape3D:
		return {"kind": "sphere", "radius": shape.radius}
	if shape is CapsuleShape3D:
		return {"kind": "capsule", "radius": shape.radius, "height": shape.height}
	if shape is CylinderShape3D:
		return {"kind": "cylinder", "radius": shape.radius, "height": shape.height}
	return {"kind": shape.get_class() if shape != null else "none"}


func read_scene(root: Node, index: Dictionary) -> Dictionary:
	var nodes := []
	var meshes := []
	var skins := []
	var seen_skins := []
	var bodies := []
	var shapes := []
	var bind := {}
	var clips := []
	var players := {}
	var skeletons := []
	var everything := all_nodes(root, [])
	for node in everything:
		var own = index.get(String(node.name))
		if own != null and not node is CollisionShape3D and not node is BoneAttachment3D:
			var world := world_of(root, node)
			var row := {"node": own, "name": String(node.name), "parent": mapped_above(root, node, index), "origin": vector(world.origin), "world": matrix(world)}
			if node is MeshInstance3D and node.mesh != null:
				var box: AABB = world * node.mesh.get_aabb()
				row["bounds"] = {"min": vector(box.position), "max": vector(box.end)}
			nodes.append(row)
		if node is MeshInstance3D and own != null:
			meshes.append(own)
		if node is CollisionObject3D and own != null:
			bodies.append({"node": own, "type": body_type(node)})
		if node is CollisionShape3D:
			var at = own if own != null else mapped_above(root, node, index)
			var row := shape_of(node.shape)
			row["node"] = at
			row["origin"] = vector(world_of(root, node).origin)
			row["material"] = material_on(node)
			shapes.append(row)
		if node is Skeleton3D:
			skeletons.append(node)
		if node is AnimationPlayer:
			players[String(root.get_path_to(node))] = Array(node.get_animation_list())
	for skel in skeletons:
		var base := world_of(root, skel)
		for bone in skel.get_bone_count():
			var bone_index = index.get(skel.get_bone_name(bone))
			var parent = skel.get_bone_parent(bone)
			var above = index.get(skel.get_bone_name(parent)) if parent >= 0 else mapped_above(root, skel, index)
			var rest: Transform3D = base * skel.get_bone_global_rest(bone)
			nodes.append({"node": bone_index, "name": skel.get_bone_name(bone), "parent": above, "origin": vector(rest.origin), "world": matrix(rest)})
			bind[str(bone_index)] = matrix(rest)
		for node in everything:
			if node is MeshInstance3D and node.skin != null and skel.is_ancestor_of(node) and not seen_skins.has(node.skin):
				seen_skins.append(node.skin)
				var joints := []
				for b in node.skin.get_bind_count():
					var name: String = node.skin.get_bind_name(b)
					if name.is_empty():
						name = skel.get_bone_name(node.skin.get_bind_bone(b))
					joints.append(index.get(name))
				skins.append({"joints": joints})
	for path in players:
		var player: AnimationPlayer = root.get_node(path)
		var animated: Node = player.get_node(player.root_node)
		for clip in players[path]:
			clips.append(clip_of(root, animated, player.get_animation(clip), String(clip), skeletons, index))
	nodes.sort_custom(func(a, b): return a["node"] < b["node"])
	meshes.sort()
	return {"nodes": nodes, "meshes": meshes, "skins": skins, "bind": bind, "clips": clips, "bodies": bodies, "shapes": shapes, "lods": level_groups(everything, index), "materials": materials_of(everything), "players": players}


func clip_of(root: Node, animated: Node, anim: Animation, name: String, skeletons: Array, index: Dictionary) -> Dictionary:
	var times := []
	for track in anim.get_track_count():
		for k in anim.track_get_key_count(track):
			var t := anim.track_get_key_time(track, k)
			if not times.has(t):
				times.append(t)
	times.sort()
	var worlds := {}
	for skel in skeletons:
		for bone in skel.get_bone_count():
			worlds[str(index.get(skel.get_bone_name(bone)))] = []
	for t in times:
		for skel in skeletons:
			skel.reset_bone_poses()
		for track in anim.get_track_count():
			var path := anim.track_get_path(track)
			var target := animated.get_node_or_null(NodePath(path.get_concatenated_names()))
			if not target is Skeleton3D or path.get_subname_count() == 0:
				continue
			var bone: int = target.find_bone(path.get_subname(0))
			if bone < 0:
				continue
			match anim.track_get_type(track):
				Animation.TYPE_POSITION_3D:
					target.set_bone_pose_position(bone, anim.position_track_interpolate(track, t))
				Animation.TYPE_ROTATION_3D:
					target.set_bone_pose_rotation(bone, anim.rotation_track_interpolate(track, t))
				Animation.TYPE_SCALE_3D:
					target.set_bone_pose_scale(bone, anim.scale_track_interpolate(track, t))
		for skel in skeletons:
			var base := world_of(root, skel)
			for bone in skel.get_bone_count():
				worlds[str(index.get(skel.get_bone_name(bone)))].append(matrix(base * global_pose(skel, bone)))
	return {"name": name, "length": anim.length, "loop": anim.loop_mode != Animation.LOOP_NONE, "times": times, "worlds": worlds}
