import http from 'node:http';
import { quadGlbWithImage, writeGlb, type Json } from './glb.ts';
import { decodeTiff16, encodePngRgb, truncatedTo8Bits } from './images.ts';

const DECODE = { tool: 'gltf-decode@1.0.0', path: '/gltf-decode' };
const FBX = { tool: 'fbx-convert@2020.3.7', path: '/fbx-convert' };

interface Request { params: Json; file: Buffer; side: Map<string, Buffer> }
function request(body: Json): Request {
  const uris: string[] = Array.isArray(body.params?.side) ? body.params.side.map(String) : [];
  return { params: body.params ?? {}, file: Buffer.from(String(body.inputs?.file ?? ''), 'base64'), side: new Map(uris.map((uri, i) => [uri, Buffer.from(String(body.inputs?.side?.[i] ?? ''), 'base64')])) };
}

function readsTheFallbackImage(r: Request): Buffer {
  const json = JSON.parse(r.file.toString('utf8')) as Json;
  const bin = r.side.get(json.buffers[0].uri);
  if (!bin) throw Error(`no side file holds the buffer ${json.buffers[0].uri}`);
  const kept = [...new Set<number>(json.textures.map((t: Json) => t.source))];
  const parts = [bin];
  let at = bin.length;
  json.images = kept.map((source) => {
    const bytes = r.side.get(json.images[source].uri)!;
    const pad = (4 - (at % 4)) % 4;
    parts.push(Buffer.alloc(pad), bytes);
    at += pad;
    json.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: bytes.length });
    at += bytes.length;
    return { bufferView: json.bufferViews.length - 1, mimeType: 'image/png' };
  });
  json.textures = json.textures.map((t: Json) => ({ source: kept.indexOf(t.source) }));
  delete json.extensionsUsed;
  delete json.extensionsRequired;
  delete json.buffers[0].uri;
  const out = Buffer.concat(parts);
  json.buffers[0].byteLength = out.length;
  return writeGlb(json, out);
}

function truncatesTo8Bits(r: Request): Buffer {
  const tiff = [...r.side].find(([uri]) => /\.tiff?$/i.test(uri));
  if (!tiff) throw Error('no side file is a TIFF');
  return quadGlbWithImage(encodePngRgb(truncatedTo8Bits(decodeTiff16(tiff[1]))));
}

const routes: Record<string, { tool: string; convert: (r: Request) => Buffer }> = {
  [DECODE.path]: { tool: DECODE.tool, convert: readsTheFallbackImage },
  [FBX.path]: { tool: FBX.tool, convert: truncatesTo8Bits },
};

const server = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', (d: Buffer) => chunks.push(d));
  req.on('end', () => {
    res.setHeader('content-type', 'application/json');
    if (req.method === 'GET' && req.url === '/report') { res.end(JSON.stringify({ weights: [], capabilities: Object.values(routes).map((r) => r.tool) })); return; }
    const route = routes[req.url ?? ''];
    if (req.method !== 'POST' || !route) { res.statusCode = 404; res.end('{}'); return; }
    try {
      const mesh = route.convert(request(JSON.parse(Buffer.concat(chunks).toString('utf8'))));
      const receipt = Buffer.from(JSON.stringify({ tool: route.tool }));
      res.end(JSON.stringify({ outputs: { mesh: mesh.toString('base64'), receipt: receipt.toString('base64') } }));
    } catch (e) { res.statusCode = 500; res.end(JSON.stringify({ error: e instanceof Error ? e.message : String(e) })); }
  });
});
server.listen(0, '127.0.0.1', () => process.stdout.write(`listening http://127.0.0.1:${(server.address() as { port: number }).port}\n`));
