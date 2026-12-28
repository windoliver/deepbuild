extends SceneTree


func _initialize() -> void:
	var packed = load(OS.get_cmdline_user_args()[0])
	if not packed is PackedScene:
		print("READ " + JSON.stringify({"error": "the imported scene can't be loaded"}))
		quit()
		return
	var root: Node = packed.instantiate()
	var meshes := []
	var bodies := []
	for node in below(root, []):
		if node is MeshInstance3D and node.mesh != null:
			meshes.append({"path": String(root.get_path_to(node)), "triangles": triangles_of(node.mesh), "materials": materials_of(node)})
		if node is CollisionObject3D:
			bodies.append({"path": String(root.get_path_to(node)), "shapes": shapes_of(node)})
	print("READ " + JSON.stringify({"meshes": meshes, "bodies": bodies}))
	root.free()
	quit()


func below(node: Node, out: Array) -> Array:
	out.append(node)
	for child in node.get_children():
		below(child, out)
	return out


func triangles_of(mesh: Mesh) -> int:
	var count := 0
	for s in mesh.get_surface_count():
		var arrays := mesh.surface_get_arrays(s)
		var indices = arrays[Mesh.ARRAY_INDEX]
		count += (indices.size() if indices != null and indices.size() > 0 else arrays[Mesh.ARRAY_VERTEX].size()) / 3
	return count


func materials_of(node: MeshInstance3D) -> Array:
	var out := []
	for s in node.mesh.get_surface_count():
		var m := node.get_active_material(s)
		out.append({"name": m.resource_name if m != null else "", "base_color_map": m is BaseMaterial3D and m.albedo_texture != null})
	return out


func shapes_of(body: CollisionObject3D) -> Array:
	var out := []
	for child in below(body, []):
		if child is CollisionShape3D and child.shape is BoxShape3D:
			out.append({"kind": "box", "size": [child.shape.size.x, child.shape.size.y, child.shape.size.z]})
		elif child is CollisionShape3D and child.shape != null:
			out.append({"kind": child.shape.get_class(), "bounds": bounds_of(child.shape)})
	return out


func bounds_of(shape: Shape3D) -> Array:
	var points := PackedVector3Array()
	if shape is ConvexPolygonShape3D:
		points = shape.points
	elif shape is ConcavePolygonShape3D:
		points = shape.get_faces()
	if points.is_empty():
		return []
	var box := AABB(points[0], Vector3.ZERO)
	for p in points:
		box = box.expand(p)
	return [box.size.x, box.size.y, box.size.z]
