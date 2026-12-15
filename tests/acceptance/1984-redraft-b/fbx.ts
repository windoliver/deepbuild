const VERSION = 7400;
const HEADER = Buffer.from('4b617964617261204642582042696e6172792020001a00', 'hex');
const FILE_ID = Buffer.from('28b32aebb624ccc2bfc8b02aa92bfcf1', 'hex');
const CREATION_TIME = '1970-01-01 10:00:00:000';
const FOOTER_ID = Buffer.from('fabcab09d0c8d466b176fb831cf7267e', 'hex');
const FOOTER_MAGIC = Buffer.from('f85a8c6adef5d97eece90ce3758f290b', 'hex');
const NULL_RECORD = Buffer.alloc(13);

interface FbxNode { name: string; props: Buffer[]; children: FbxNode[] }
const node = (name: string, props: Buffer[], children: FbxNode[] = []): FbxNode => ({ name, props, children });

const typed = (code: string, body: Buffer): Buffer => Buffer.concat([Buffer.from(code, 'latin1'), body]);
function int32(v: number): Buffer { const b = Buffer.alloc(4); b.writeInt32LE(v); return typed('I', b); }
function int64(v: bigint): Buffer { const b = Buffer.alloc(8); b.writeBigInt64LE(v); return typed('L', b); }
function float64(v: number): Buffer { const b = Buffer.alloc(8); b.writeDoubleLE(v); return typed('D', b); }
function lengthPrefixed(code: string, bytes: Buffer): Buffer { const n = Buffer.alloc(4); n.writeUInt32LE(bytes.length); return typed(code, Buffer.concat([n, bytes])); }
const text = (v: string): Buffer => lengthPrefixed('S', Buffer.from(v, 'latin1'));
const raw = (bytes: Buffer): Buffer => lengthPrefixed('R', bytes);
function array(code: string, values: number[], width: number, write: (b: Buffer, v: number, at: number) => void): Buffer {
  const data = Buffer.alloc(values.length * width);
  values.forEach((v, i) => write(data, v, i * width));
  const head = Buffer.alloc(12);
  head.writeUInt32LE(values.length, 0);
  head.writeUInt32LE(0, 4);
  head.writeUInt32LE(data.length, 8);
  return typed(code, Buffer.concat([head, data]));
}
const float64Array = (values: number[]): Buffer => array('d', values, 8, (b, v, at) => b.writeDoubleLE(v, at));
const int32Array = (values: number[]): Buffer => array('i', values, 4, (b, v, at) => b.writeInt32LE(v, at));

function encodeNode(n: FbxNode, offset: number): Buffer {
  const name = Buffer.from(n.name, 'latin1');
  const props = Buffer.concat(n.props);
  const start = offset + 13 + name.length + props.length;
  const children: Buffer[] = [];
  let at = start;
  for (const child of n.children) { const b = encodeNode(child, at); children.push(b); at += b.length; }
  if (n.children.length) { children.push(NULL_RECORD); at += NULL_RECORD.length; }
  const head = Buffer.alloc(13);
  head.writeUInt32LE(at, 0);
  head.writeUInt32LE(n.props.length, 4);
  head.writeUInt32LE(props.length, 8);
  head.writeUInt8(name.length, 12);
  return Buffer.concat([head, name, props, ...children]);
}

const intProperty = (name: string, v: number): FbxNode => node('P', [text(name), text('int'), text('Integer'), text(''), int32(v)]);
const doubleProperty = (name: string, v: number): FbxNode => node('P', [text(name), text('double'), text('Number'), text(''), float64(v)]);

export interface FbxMesh { name: string; positions: [number, number, number][]; polygons: number[][] }
export interface FbxFrame { unitScaleFactor: number; upAxis: number; upAxisSign: number; frontAxis: number; frontAxisSign: number; coordAxis: number; coordAxisSign: number }

export function binaryFbx(mesh: FbxMesh, frame: FbxFrame): Buffer {
  const geometryId = 1_000_001n;
  const modelId = 2_000_002n;
  const documentId = 3_000_003n;
  const polygonIndices = mesh.polygons.flatMap((p) => p.map((v, i) => (i === p.length - 1 ? -v - 1 : v)));
  const stamp = node('CreationTimeStamp', [], [
    node('Version', [int32(1000)]), node('Year', [int32(1970)]), node('Month', [int32(1)]), node('Day', [int32(1)]),
    node('Hour', [int32(10)]), node('Minute', [int32(0)]), node('Second', [int32(0)]), node('Millisecond', [int32(0)]),
  ]);
  const top: FbxNode[] = [
    node('FBXHeaderExtension', [], [
      node('FBXHeaderVersion', [int32(1003)]), node('FBXVersion', [int32(VERSION)]), node('EncryptionType', [int32(0)]), stamp,
      node('Creator', [text('deepbuild acceptance 1984 redraft b')]),
    ]),
    node('FileId', [raw(FILE_ID)]),
    node('CreationTime', [text(CREATION_TIME)]),
    node('Creator', [text('deepbuild acceptance 1984 redraft b')]),
    node('GlobalSettings', [], [
      node('Version', [int32(1000)]),
      node('Properties70', [], [
        intProperty('UpAxis', frame.upAxis), intProperty('UpAxisSign', frame.upAxisSign),
        intProperty('FrontAxis', frame.frontAxis), intProperty('FrontAxisSign', frame.frontAxisSign),
        intProperty('CoordAxis', frame.coordAxis), intProperty('CoordAxisSign', frame.coordAxisSign),
        intProperty('OriginalUpAxis', frame.upAxis), intProperty('OriginalUpAxisSign', frame.upAxisSign),
        doubleProperty('UnitScaleFactor', frame.unitScaleFactor), doubleProperty('OriginalUnitScaleFactor', frame.unitScaleFactor),
      ]),
    ]),
    node('Documents', [], [
      node('Count', [int32(1)]),
      node('Document', [int64(documentId), text('Scene'), text('Scene')], [node('RootNode', [int64(0n)])]),
    ]),
    node('Definitions', [], [
      node('Version', [int32(100)]), node('Count', [int32(3)]),
      node('ObjectType', [text('GlobalSettings')], [node('Count', [int32(1)])]),
      node('ObjectType', [text('Model')], [node('Count', [int32(1)])]),
      node('ObjectType', [text('Geometry')], [node('Count', [int32(1)])]),
    ]),
    node('Objects', [], [
      node('Geometry', [int64(geometryId), text(`${mesh.name}\u0000\u0001Geometry`), text('Mesh')], [
        node('Vertices', [float64Array(mesh.positions.flat())]),
        node('PolygonVertexIndex', [int32Array(polygonIndices)]),
        node('GeometryVersion', [int32(124)]),
      ]),
      node('Model', [int64(modelId), text(`${mesh.name}\u0000\u0001Model`), text('Mesh')], [
        node('Version', [int32(232)]),
        node('Culling', [text('CullingOff')]),
      ]),
    ]),
    node('Connections', [], [
      node('C', [text('OO'), int64(geometryId), int64(modelId)]),
      node('C', [text('OO'), int64(modelId), int64(0n)]),
    ]),
  ];
  const version = Buffer.alloc(4);
  version.writeUInt32LE(VERSION);
  const parts: Buffer[] = [HEADER, version];
  let at = HEADER.length + version.length;
  for (const n of top) { const b = encodeNode(n, at); parts.push(b); at += b.length; }
  parts.push(NULL_RECORD, FOOTER_ID, Buffer.alloc(4));
  at += NULL_RECORD.length + FOOTER_ID.length + 4;
  const pad = (16 - (at % 16)) % 16 || 16;
  parts.push(Buffer.alloc(pad), version, Buffer.alloc(120), FOOTER_MAGIC);
  return Buffer.concat(parts);
}
