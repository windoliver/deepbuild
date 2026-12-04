use deep_canvas::registry::Registrar;

pub fn of(kind: &str) -> Option<&'static str> {
    Some(match kind {
        "mark.box@1" => "a solid box in 3D, sized in meters, painted and lit",
        "mark.cylinder@1" => "a solid cylinder in 3D standing on its axis, painted and lit",
        "mark.sphere@1" => "a solid sphere in 3D sized in meters, painted and lit",
        "mark.line@1" => "a polyline in 3D through points or a mesh's edges, with width, dashes, ends and a trail",
        "mark.point@1" => "dots in 3D at given positions, or a point cloud from a depth video's frame",
        "mark.text@1" => "text placed in 3D, facing the camera or fixed in the scene, sized in px or m",
        "mark.image@1" => "a picture on one quad in 3D by asset hash, facing the camera or fixed",
        "light.sun@1" => "the key light: shines along its local -Z, shades the solids and casts cascaded shadows",
        "light.point@1" => "a light that shines every way from a point, fading over its range",
        "light.spot@1" => "a cone of light from a point, fading over its range",
        "light.area@1" => "light given off by a lit surface, for soft light and glowing screens",
        "light.probe@1" => "captures bounced light and reflections in a part of the scene for the surfaces in it",
        "material@1" => "a surface's look in 3D: color, metal, roughness, texture maps, water, mirror or subsurface",
        "sky@1" => "the sky behind a 3D scene: atmosphere, sun, stars, fog and environment light",
        "puff@1" => "a soft cloud sprite lit by the sun, drawn as a depth-sorted soft particle",
        "slab@1" => "a slab from an outline or a size, with thickness, rounded corners, bevel and groove",
        "lathe@1" => "a solid of revolution: an outline turned about an axis, with ribs, bands and thread",
        "extrude@1" => "an outline pushed into depth, with holes, bevel and twist, or swept along a path",
        "tube@1" => "a round tube along a path or curve, with a radius, twist and caps",
        "ball@1" => "a tessellated sphere of a given radius and segment count",
        "coil@1" => "a helical spring of wire: its radius, pitch, wire thickness and turns",
        "plate@1" => "a flat or height-mapped surface from an outline or grid, such as terrain and its covers",
        "display@1" => "a screen in a bezel that shows an inset view, sized in meters",
        "hull@1" => "the convex hull of a set of points or of another item's parts",
        "surface@1" => "a surface from formulas in u and v, or an implicit one, with grid lines and colors",
        "tree@1" => "a branching tree grown from a seed: levels, length, radius, split angle and gravity",
        "curve@1" => "a smooth path through points in 3D that tubes, sweeps, cameras and objects follow",
        "mesh.asset@1" => "a mesh from a glTF asset by hash and node, shared by every item naming it",
        "mesh.sequence@1" => "a baked sequence of meshes played over time, such as cloth or a splash",
        "mesh.logic@1" => "a mesh a logic item writes during play, chunk by chunk, into fixed-size arrays",
        "mesh.ribbon@1" => "a ribbon between two anchors along an arc or a curve, value × scale m wide, flat or round, its dashes marching from `from` to `to`",
        "cutaway@1" => "cuts the scene away past up to four planes to show what is inside",
        "instance@1" => "many copies of an item, placed by columns, a scatter or a logic item's rows",
        "effect@1" => "a GPU effect anchored in the scene: flare, depth of field, plumes, arcs or airflow",
        "test.attrs@1" => "a fixture box carrying the attributes its params list, for test builds",
        "arch.wall@1" => "a wall between two points, with thickness and height, cut by its openings",
        "arch.opening@1" => "a door or window cut into a wall at a distance along it, with sill and swing",
        "arch.slab@1" => "a floor or deck from an outline, with holes such as a stair's well",
        "arch.roof@1" => "a roof of a named type such as gable, hip or shed, with pitch and overhang",
        "arch.stair@1" => "a stair of a given rise and width, straight or turning, with rails",
        "arch.zone@1" => "a named room or area on a floor, from an outline with holes",
        "arch.level@1" => "a storey of a building: its elevation and height",
        "arch.guard_rail@1" => "a rail around a slab's edge, skipping the sides that meet walls",
        "arch.bay_frame@1" => "a timber frame of columns and beams on a grid of bays, with purlins",
        "arch.bracket@1" => "a stepped bracket set on a column head or between two columns of a bay frame",
        _ => return None,
    })
}

pub fn describe<'r>(r: &'r mut Registrar, kind: &str) -> &'r mut Registrar {
    match of(kind) {
        Some(text) => r.described(text),
        None => r,
    }
}
