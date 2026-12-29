// A reading, never merged: the seconds the proof's listing of an issue's tagged test files takes
// (scripts/proof-runs.mjs, prepareRuns), read in full for every test file or only for the files whose
// own text, or the text of a file under the test paths they import, holds a tag of the issue.
import { createHash } from 'node:crypto';
import { isRustTestFile, isTestFile, listFiles, rustTags, show, tagsWithImports, testImports } from './proof-change.mjs';

const [variant, issue] = process.argv.slice(2);
const root = process.cwd(), want = `#${issue}.`, began = Date.now();
const all = listFiles(root), files = all.filter((path) => isTestFile(path) || isRustTestFile(path));
const listed = Date.now();
const tagged = (path) => (isRustTestFile(path) ? rustTags(path, show(root, null, path) ?? '') : tagsWithImports(root, null, path)).some((tag) => tag.startsWith(want));
const near = variant === 'full' ? files : files.filter((path) => isRustTestFile(path) || [...testImports(root, null, path).values()].some((text) => text.includes(want)));
const narrowed = Date.now();
const picked = near.filter(tagged).sort();
const seconds = (from, to) => ((to - from) / 1000).toFixed(1);
console.log(`READING ${variant} #${issue}: ${all.length} files listed in ${seconds(began, listed)} s; ${files.length} test files; narrowed to ${near.length} in ${seconds(listed, narrowed)} s; ${picked.length} tagged in ${seconds(narrowed, Date.now())} s; set ${createHash('sha256').update(picked.join('\n')).digest('hex').slice(0, 12)}`);
