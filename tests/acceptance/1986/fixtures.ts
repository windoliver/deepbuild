import { losslessAvif, losslessWebp } from './encoders.ts';
import { texturedQuad } from './glb.ts';
import type { Source } from './helpers.ts';
import { encodePngRgb, encodeTga, encodeTiff16, pixelsOf, type Pixels } from './images.ts';

export const LICENSE = { name: 'CC-BY-4.0 crate by the fixture author', allows: ['export', 'report'] as ('export' | 'report')[] };

export const ALBEDO: Pixels = pixelsOf(256, 256, 8, (x, y) => [x ^ (y >> 1), (x * y + 3 * y) & 255, (x * 7 + y * 13 + ((x * x) >> 5)) & 255]);
export const FALLBACK: Pixels = pixelsOf(2, 2, 8, (x, y) => [200 * x, 200 * y, 90]);
export const TGA_ALBEDO: Pixels = pixelsOf(64, 48, 8, (x, y) => [x * 4 + 1, (y * 5 + x) & 255, (x * y * 3) & 255]);
export const TIFF_ALBEDO: Pixels = pixelsOf(64, 48, 16, (x, y) => [(x << 10) | (y * 13 + 1), (y << 10) | (x * 29 + 7), (x * y * 97 + 4099) & 0xffff]);

export const albedoPng = (): Buffer => encodePngRgb(ALBEDO);
export const fallbackPng = (): Buffer => encodePngRgb(FALLBACK);

export interface GltfFiles { gltf: Buffer; bin: Buffer }
function quadGltf(images: object[], texture: object, extension: string, required: boolean): GltfFiles {
  const q = texturedQuad();
  q.json.buffers[0].uri = 'crate.bin';
  q.json.images = images;
  q.json.textures = [texture];
  q.json.extensionsUsed = [extension];
  if (required) q.json.extensionsRequired = [extension];
  return { gltf: Buffer.from(JSON.stringify(q.json, null, 2)), bin: q.bin };
}

export const webpGltf = (): GltfFiles =>
  quadGltf([{ uri: 'albedo-fallback.png', mimeType: 'image/png' }, { uri: 'albedo.webp', mimeType: 'image/webp' }], { source: 0, extensions: { EXT_texture_webp: { source: 1 } } }, 'EXT_texture_webp', false);

export const avifGltf = (): GltfFiles =>
  quadGltf([{ uri: 'albedo.avif', mimeType: 'image/avif' }], { extensions: { EXT_texture_avif: { source: 0 } } }, 'EXT_texture_avif', true);

export const objWithTga = (): { obj: Buffer; mtl: Buffer } => ({
  obj: Buffer.from(['mtllib crate.mtl', 'o crate', 'v -0.5 0 0.5', 'v 0.5 0 0.5', 'v 0.5 0 -0.5', 'v -0.5 0 -0.5', 'vt 0 0', 'vt 1 0', 'vt 1 1', 'vt 0 1', 'vn 0 1 0', 'usemtl paint', 'f 1/1/1 2/2/1 3/3/1 4/4/1', ''].join('\n')),
  mtl: Buffer.from(['newmtl paint', 'Ka 0 0 0', 'Kd 1 1 1', 'Ks 0 0 0', 'd 1', 'illum 1', 'map_Kd albedo.tga', ''].join('\n')),
});

export function fbxWithTiff(texture: string): Buffer {
  return Buffer.from(`; FBX 7.4.0 project file
FBXHeaderExtension:  {
	FBXHeaderVersion: 1003
	FBXVersion: 7400
	Creator: "acceptance-1986 fixture"
}
GlobalSettings:  {
	Version: 1000
	Properties70:  {
		P: "UpAxis", "int", "Integer", "",1
		P: "UpAxisSign", "int", "Integer", "",1
		P: "FrontAxis", "int", "Integer", "",2
		P: "FrontAxisSign", "int", "Integer", "",1
		P: "CoordAxis", "int", "Integer", "",0
		P: "CoordAxisSign", "int", "Integer", "",1
		P: "UnitScaleFactor", "double", "Number", "",100
	}
}
Definitions:  {
	Version: 100
	Count: 6
	ObjectType: "GlobalSettings" {
		Count: 1
	}
	ObjectType: "Model" {
		Count: 1
	}
	ObjectType: "Geometry" {
		Count: 1
	}
	ObjectType: "Material" {
		Count: 1
	}
	ObjectType: "Texture" {
		Count: 1
	}
	ObjectType: "Video" {
		Count: 1
	}
}
Objects:  {
	Geometry: 1001, "Geometry::crate", "Mesh" {
		Vertices: *12 {
			a: -0.5,0,0.5,0.5,0,0.5,0.5,0,-0.5,-0.5,0,-0.5
		}
		PolygonVertexIndex: *4 {
			a: 0,1,2,-4
		}
		GeometryVersion: 124
		LayerElementNormal: 0 {
			Version: 101
			Name: ""
			MappingInformationType: "ByPolygonVertex"
			ReferenceInformationType: "Direct"
			Normals: *12 {
				a: 0,1,0,0,1,0,0,1,0,0,1,0
			}
		}
		LayerElementUV: 0 {
			Version: 101
			Name: "UVMap"
			MappingInformationType: "ByPolygonVertex"
			ReferenceInformationType: "IndexToDirect"
			UV: *8 {
				a: 0,0,1,0,1,1,0,1
			}
			UVIndex: *4 {
				a: 0,1,2,3
			}
		}
		LayerElementMaterial: 0 {
			Version: 101
			Name: ""
			MappingInformationType: "AllSame"
			ReferenceInformationType: "IndexToDirect"
			Materials: *1 {
				a: 0
			}
		}
		Layer: 0 {
			Version: 100
			LayerElement:  {
				Type: "LayerElementNormal"
				TypedIndex: 0
			}
			LayerElement:  {
				Type: "LayerElementUV"
				TypedIndex: 0
			}
			LayerElement:  {
				Type: "LayerElementMaterial"
				TypedIndex: 0
			}
		}
	}
	Model: 1002, "Model::crate", "Mesh" {
		Version: 232
		Properties70:  {
		}
		Shading: T
		Culling: "CullingOff"
	}
	Material: 1003, "Material::paint", "" {
		Version: 102
		ShadingModel: "phong"
		MultiLayer: 0
		Properties70:  {
			P: "DiffuseColor", "Color", "", "A",1,1,1
		}
	}
	Texture: 1004, "Texture::albedo", "" {
		Type: "TextureVideoClip"
		Version: 202
		TextureName: "Texture::albedo"
		Media: "Video::albedo"
		FileName: "${texture}"
		RelativeFilename: "${texture}"
	}
	Video: 1005, "Video::albedo", "Clip" {
		Type: "Clip"
		Properties70:  {
			P: "Path", "KString", "XRefUrl", "", "${texture}"
		}
		UseMipMap: 0
		Filename: "${texture}"
		RelativeFilename: "${texture}"
	}
}
Connections:  {
	C: "OO",1002,0
	C: "OO",1001,1002
	C: "OO",1003,1002
	C: "OP",1004,1003, "DiffuseColor"
	C: "OO",1005,1004
}
`);
}

export async function webpAndAvifSources(): Promise<Source[]> {
  const webp = webpGltf();
  const avif = avifGltf();
  return [
    { name: 'crate-webp.gltf', bytes: webp.gltf, license: LICENSE },
    { name: 'crate-avif.gltf', bytes: avif.gltf, license: LICENSE },
    { name: 'crate.bin', bytes: webp.bin, license: LICENSE },
    { name: 'albedo-fallback.png', bytes: fallbackPng(), license: LICENSE },
    { name: 'albedo.webp', bytes: losslessWebp(albedoPng()), license: LICENSE },
    { name: 'albedo.avif', bytes: await losslessAvif(ALBEDO), license: LICENSE },
  ];
}

export const WEBP_SIDE = { 'crate.bin': 'crate.bin', 'albedo-fallback.png': 'albedo-fallback.png', 'albedo.webp': 'albedo.webp' };
export const AVIF_SIDE = { 'crate.bin': 'crate.bin', 'albedo.avif': 'albedo.avif' };

export function objAndFbxSources(): Source[] {
  const { obj, mtl } = objWithTga();
  return [
    { name: 'crate.obj', bytes: obj, license: LICENSE },
    { name: 'crate.mtl', bytes: mtl, license: LICENSE },
    { name: 'albedo.tga', bytes: encodeTga(TGA_ALBEDO), license: LICENSE },
    { name: 'crate.fbx', bytes: fbxWithTiff('albedo.tif'), license: LICENSE },
    { name: 'albedo.tif', bytes: encodeTiff16(TIFF_ALBEDO), license: LICENSE },
  ];
}

export const OBJ_SIDE = { 'crate.mtl': 'crate.mtl', 'albedo.tga': 'albedo.tga' };
export const FBX_SIDE = { 'albedo.tif': 'albedo.tif' };
