interface Example { family: string; about: string; document: Record<string, unknown> }

export const EXAMPLES: readonly Example[] = [
  {
    family: "figure2d", about: "A 2D figure: one circle.",
    document: {"format":1,"profile":"figure","title":"Starter figure","description":"One accent circle on a 2D figure.","size":[640,360],"requires":{"modules":{"marks2d":"^1"}},"items":{"dot":{"id":"dot","kind":"circle@1","name":"Dot","order":"a0","params":{"center":[320,180],"r":60,"paint":{"fill":{"role":"accent"}}}}}},
  },
  {
    family: "scene3d", about: "A 3D scene: a box on a floor under a sun, seen through one camera.",
    document: {"format":1,"profile":"scene","title":"Starter scene","description":"A box on a floor, lit by the sun and seen through one camera.","size":[640,360],"camera":"cam","requires":{"modules":{"scene3d":"^1"}},"items":{"cam":{"id":"cam","kind":"camera@1","name":"Camera","order":"a0","params":{"projection":"perspective","position":[3,2,5],"target":[0,0.5,0],"fov":40}},"sun":{"id":"sun","kind":"light.sun@1","name":"Sun","order":"a1","params":{},"at":{"pos":[0,5,0]}},"floor":{"id":"floor","kind":"mark.box@1","name":"Floor","order":"a2","params":{"size":[6,0.1,6],"paint":{"fill":{"role":"muted"}}},"at":{"pos":[0,-0.05,0]}},"box":{"id":"box","kind":"mark.box@1","name":"Box","order":"a3","params":{"size":[1,1,1],"paint":{"fill":{"role":"accent"}}},"at":{"pos":[0,0.5,0]}}},"audit":{"support":{"floating":["floor"]}}},
  },
  {
    family: "physics", about: "A physics world: a ball dropped onto a floor, drawn by a scene.",
    document: {"format":1,"profile":"scene","title":"Starter physics","description":"A ball falls onto a floor in a physics world.","size":[640,360],"camera":"cam","transport":{"span":"1s","frame_rate":[60,1]},"requires":{"modules":{"scene3d":"^1","physics":"^1"}},"worlds":{"lab":{"kind":"physics.world@1","dimensions":3,"step_rate":120,"substeps":4,"gravity":[0,-9.81,0],"mode":"dynamic","capacity":{"bodies":2,"shapes":2,"joints":0,"contacts":16,"particles":0},"contact_materials":{"m":{"friction":0.5,"restitution":0.3,"density":1000}},"shapes":{"floor":{"kind":"box","half":[3,0.1,3]},"ball":{"kind":"sphere","radius":0.3}},"bodies":{"floor":{"kind":"static","shapes":[{"shape":"floor","contact_material":"m"}],"pose":{"pos":[0,-0.1,0]}},"ball":{"kind":"dynamic","shapes":[{"shape":"ball","contact_material":"m"}],"pose":{"pos":[0,2,0]}}},"outputs":{"ball":{"from":"ball","read":"pose","to":"items/ball/at"}}}},"items":{"cam":{"id":"cam","kind":"camera@1","name":"Camera","order":"a0","params":{"projection":"perspective","position":[3,2,5],"target":[0,0.8,0],"fov":40}},"floor":{"id":"floor","kind":"mark.box@1","name":"Floor","order":"a1","params":{"size":[6,0.2,6],"paint":{"fill":{"role":"muted"}}},"at":{"pos":[0,-0.1,0]}},"ball":{"id":"ball","kind":"mark.sphere@1","name":"Ball","order":"a2","params":{"size":[0.6,0.6,0.6],"paint":{"fill":{"role":"accent"}}},"at":{"pos":[0,2,0]}}}},
  },
  {
    family: "motion", about: "A motion sequence: a circle slid by one keyed channel.",
    document: {"format":1,"profile":"figure","title":"Starter motion","description":"A circle slides across the figure over two seconds.","size":[640,360],"transport":{"span":"2s","frame_rate":[60,1]},"requires":{"modules":{"marks2d":"^1","motion":"^1"}},"items":{"dot":{"id":"dot","kind":"circle@1","name":"Dot","order":"a0","params":{"center":[320,180],"r":40,"paint":{"fill":{"role":"accent"}}},"at":{"pos":[0,0,0]}}},"channels":{"slide":{"target":"items/dot/at/pos/0","type":"f32","keys":{"k0":{"t":"0s","value":-200,"interp":"linear"},"k1":{"t":"2s","value":200,"interp":"linear"}}}}},
  },
  {
    family: "play", about: "A playable piece: a slider the viewer drags drives a circle through a driver.",
    document: {"format":1,"profile":"figure","title":"Starter play","description":"A slider the viewer drags sets the radius of a circle.","size":[640,360],"requires":{"modules":{"marks2d":"^1","motion":"^1","input":"^1"}},"items":{"dot":{"id":"dot","kind":"circle@1","name":"Dot","order":"a0","params":{"center":[320,180],"r":40,"paint":{"fill":{"role":"accent"}}}}},"controls":{"size":{"kind":"slider","class":"document","label":"Size","role":"slider","range":[10,120],"default":40,"increment":1}},"drivers":{"grow":{"target":"items/dot/params/r","expr":"s","vars":{"s":"controls/size/value"}}}},
  },
];

export const example = (family: string): Example | undefined => EXAMPLES.find((e) => e.family === family);
