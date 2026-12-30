import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, transform } from 'esbuild';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => join(root, ...p), out = (...p) => at('dist', ...p);
const text = (...p) => readFile(at(...p), 'utf8');

await rm(out(), { recursive: true, force: true });
await mkdir(out('fonts'), { recursive: true });
for (const name of ['icon.svg', 'logo.svg', 'voice', 'fonts/LICENSE.txt']) await cp(at('public', name), out(name), { recursive: true });
await cp(at('public/fonts/pretendard'), out('fonts/pretendard-1.3.9'), { recursive: true });
await cp(at('node_modules/three/LICENSE'), out('vendor/three.LICENSE.txt'));
await cp(at('node_modules/chess.js/LICENSE'), out('vendor/chess.js.LICENSE.txt'));

const { metafile } = await build({
  entryPoints: [at('public/app.js')], outdir: out('assets'), absWorkingDir: root,
  bundle: true, splitting: true, format: 'esm', minify: true, target: 'es2022', metafile: true,
  entryNames: '[name]-[hash]', chunkNames: '[name]-[hash]',
  plugins: [{
    name: 'site-paths',
    setup(b) {
      b.onResolve({ filter: /^\/vendor\/chess\.js$/ }, () => ({ path: at('node_modules/chess.js/dist/esm/chess.js') }));
      b.onResolve({ filter: /^\/[\w-]+\.js$/ }, ({ path }) => ({ path: at('public', path) }));
    },
  }],
});
const files = Object.entries(metafile.outputs), [entry, main] = files.find(([, f]) => f.entryPoint === 'public/app.js');
const url = (path) => path.replace(/^dist/, '');
const first = main.imports.filter((i) => i.kind === 'import-statement').map((i) => url(i.path));

const fonts = {};
for (const name of ['title', 'text']) {
  const data = await readFile(at(`public/fonts/${name}.woff2`));
  fonts[`/fonts/${name}.woff2`] = `/assets/${name}-${createHash('sha256').update(data).digest('hex').slice(0, 8)}.woff2`;
  await writeFile(out(fonts[`/fonts/${name}.woff2`]), data);
}
const hashed = (s) => Object.entries(fonts).reduce((all, [from, to]) => all.replaceAll(from, to), s);
const faces = (await text('public/fonts/fonts.css')).split('\n'), rare = faces.filter((l) => l.includes('/pretendard-1.3.9/'));
await writeFile(out('fonts/fonts.css'), faces.filter((l) => !l.startsWith('@') || rare.includes(l)).join('\n'));
const css = hashed((await transform(faces.filter((l) => l.startsWith('@') && !rare.includes(l)).join('\n') + await text('public/style.css'), { loader: 'css', minify: true, target: ['chrome110', 'safari16', 'firefox115'] })).code.trim());

const swap = (html, from, to) => {
  if (!from.test(html)) throw new Error(`HTML에서 찾지 못했어요: ${from}`);
  return html.replace(from, () => to);
};
for (const name of ['index.html', '404.html']) {
  let html = hashed(await text('public', name));
  html = swap(html, /<link rel="stylesheet" href="\/style\.css">/, `<style>${css}</style>`);
  html = swap(html, /<link rel="stylesheet" href="\/fonts\/fonts\.css">/, '<link rel="stylesheet" href="/fonts/fonts.css" media="print" onload="this.media=\'all\'">');
  if (name === 'index.html') {
    html = html.replace(/<link rel="modulepreload"[^>]*>\n/g, '');
    html = swap(html, /<script type="importmap">.*?<\/script>/, [url(entry), ...first].map((f) => `<link rel="modulepreload" href="${f}">`).join('\n'));
    html = swap(html, /src="\/app\.js"/, `src="${url(entry)}"`);
  }
  await writeFile(out(name), html);
}
const forever = (path) => `${path}\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n`;
await writeFile(out('_headers'), `/*\n  X-Content-Type-Options: nosniff\n${forever('/assets/*')}${forever('/fonts/pretendard-1.3.9/*')}`);
console.log(files.map(([path, f]) => `${url(path)} ${Math.round(f.bytes / 1024)}KB`).join('\n'));
