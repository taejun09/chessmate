import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => join(root, ...p), out = (...p) => at('dist', ...p);
const { version } = JSON.parse(await readFile(at('node_modules/three/package.json'), 'utf8'));
const html = await readFile(at('public/index.html'), 'utf8');
if (!html.includes(`/vendor/three-${version}/build/three.module.js`)) throw new Error(`index.html의 three 버전이 ${version}과 달라요`);

await rm(out(), { recursive: true, force: true });
await cp(at('public'), out(), { recursive: true, filter: (p) => !p.endsWith('.DS_Store') && !p.includes('/fonts/pretendard') });
await cp(at('public/fonts/pretendard'), out('fonts/pretendard-1.3.9'), { recursive: true });
await cp(at('node_modules/chess.js/dist/esm/chess.js'), out('vendor/chess.js'));

const queue = [...html.matchAll(/\/vendor\/three-[^/]+\/([\w/.-]+\.js)/g)].map((m) => m[1]), done = new Set();
while (queue.length) {
  const path = queue.pop();
  if (done.has(path)) continue;
  done.add(path);
  const code = await readFile(at('node_modules/three', path), 'utf8');
  await mkdir(dirname(out(`vendor/three-${version}`, path)), { recursive: true });
  await writeFile(out(`vendor/three-${version}`, path), code);
  for (const m of code.matchAll(/\bfrom\s*['"](\.[^'"]+)['"]/g)) queue.push(posix.join(posix.dirname(path), m[1]));
}
await cp(at('node_modules/three/LICENSE'), out(`vendor/three-${version}/LICENSE.txt`));
await cp(at('node_modules/chess.js/LICENSE'), out('vendor/chess.js.LICENSE.txt'));
await writeFile(out('_headers'), `/*
  X-Content-Type-Options: nosniff
/vendor/three-*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
/fonts/pretendard-1.3.9/*
  ! Cache-Control
  Cache-Control: public, max-age=31536000, immutable
`);
console.log(`dist 준비 완료 (three ${version}, 모듈 ${done.size}개)`);
