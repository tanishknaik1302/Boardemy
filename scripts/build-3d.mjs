// Builds the 3D editor into one self-contained HTML file (three.js, Manifold's WebAssembly and the app inlined).
//   dist/boardemy-3d.artifact.html  page content for publishing as an artifact
//   boardemy-3d.html                the same page with a full document wrapper: open it straight from disk
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const out = await build({
  entryPoints: ['src/lab3d/app.ts'],
  bundle: true,
  minify: true,
  format: 'esm', // manifold.js is an ES module (top-level await), so the page runs as <script type="module">
  target: 'es2022',
  write: false,
  legalComments: 'none',
  loader: { '.json': 'json', '.wasm': 'binary' }, // the .wasm bytes are inlined; initManifold() hands them over
  external: ['node:module'], // only reached when manifold.js runs under Node, never in the browser
  define: { 'import.meta.url': '"about:blank"' },
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const template = readFileSync('src/lab3d/template.html', 'utf8');
const page = template.replace('<script>/*__BUNDLE__*/</script>', () => `<script type="module">${js}</script>`);
if (!page.includes('<script type="module">')) throw new Error('bundle placeholder not found in template');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/boardemy-3d.artifact.html', page);
writeFileSync(
  'boardemy-3d.html',
  `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<style>body{margin:0}[hidden]{display:none!important}</style>\n</head>\n<body>\n${page}\n</body>\n</html>\n`,
);
mkdirSync('public', { recursive: true });
writeFileSync('public/boardemy-3d.html', readFileSync('boardemy-3d.html'));
console.log(`built ${(page.length / 1024).toFixed(0)} KB`);
