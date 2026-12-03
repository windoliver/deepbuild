export default async function* cases(source) {
  for await (const event of source) {
    if (event.type !== 'test:pass' && event.type !== 'test:fail') continue;
    const { name, nesting, file, details, skip, todo } = event.data;
    if (details?.type === 'suite') continue;
    const error = details?.error;
    yield `${JSON.stringify({
      state: event.type === 'test:pass' ? 'pass' : 'fail',
      name, nesting, file: file ?? null,
      skip: skip ?? false, todo: todo ?? false,
      failureType: error?.failureType ?? null,
      message: String(error?.cause?.message ?? error?.message ?? ''),
    })}\n`;
  }
}
