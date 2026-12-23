export function strays(spec) {
  const { params } = spec.job.params;
  const { patch } = JSON.parse(Buffer.from(spec.outputs.fit, 'base64').toString('utf8'));
  return patch.flatMap(({ op, path, value }, i) => {
    const param = params.find((p) => p.path === path);
    if (op !== 'set') return [`the patch's op on ${path} is ${op}, not set`];
    if (!param) return [`the patch sets ${path}, which isn't in params`];
    if (patch.findIndex((o) => o.path === path) !== i) return [`the patch sets ${path} twice`];
    return value >= param.min && value <= param.max ? [] : [`the patch sets ${path} to ${value}, outside ${param.min} to ${param.max}`];
  });
}
