extends SceneTree

var entries: Array = []
var cameras: Array[Camera3D] = []


func _initialize() -> void:
	entries = JSON.parse_string(FileAccess.get_file_as_string(OS.get_cmdline_user_args()[0]))
	for entry in entries:
		var viewport := SubViewport.new()
		viewport.size = Vector2i(int(entry["size"][0]), int(entry["size"][1]))
		root.add_child(viewport)
		var camera := Camera3D.new()
		var written: Dictionary = entry["written"]
		for word in written:
			camera.set(word, engine_value(word, written[word]))
		viewport.add_child(camera)
		camera.make_current()
		cameras.append(camera)


func engine_value(word: String, value: Variant) -> Variant:
	if word == "keep_aspect":
		return ClassDB.class_get_integer_constant("Camera3D", value)
	if word == "position":
		return Vector3(value[0], value[1], value[2])
	return value


func _process(_delta: float) -> bool:
	var seen := []
	for i in entries.size():
		var camera := cameras[i]
		var points := []
		for point in entries[i]["points"]:
			var at := camera.unproject_position(Vector3(point[0], point[1], point[2]))
			points.append([at.x, at.y])
		var viewport := camera.get_viewport().get_visible_rect().size
		seen.append({"id": entries[i]["id"], "viewport": [viewport.x, viewport.y], "fov": camera.fov, "keep_aspect": camera.keep_aspect, "near": camera.near, "far": camera.far, "points": points})
	var out := FileAccess.open(OS.get_cmdline_user_args()[1], FileAccess.WRITE)
	out.store_string(JSON.stringify({"version": Engine.get_version_info(), "cases": seen}))
	out.close()
	quit()
	return true
