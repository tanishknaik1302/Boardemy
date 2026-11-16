// Builds the engine comparison page (three-bvh-csg vs Manifold) into one self-contained HTML file.
//   dist/engine-compare.artifact.html  for publishing as an artifact
//   public/engine-compare.html          served by the local dev server
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const out = await build({
  entryPoints: ['src/compare/main.ts'],
  bundle: true,
  minify: true,
  format: 'esm', // manifold.js is an ES module (top-level await)
  target: 'es2022',
  write: false,
  legalComments: 'none',
  loader: { '.json': 'json', '.wasm': 'binary' },
  external: ['node:module'], // only reached when manifold.js runs under Node, never in the browser
  define: { 'import.meta.url': '"about:blank"' },
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const page = readFileSync('src/compare/template.html', 'utf8').replace('<script>/*__BUNDLE__*/</script>', () => `<script type="module">${js}</script>`);
mkdirSync('dist', { recursive: true });
writeFileSync('dist/engine-compare.artifact.html', page);
mkdirSync('public', { recursive: true });
writeFileSync(
  'public/engine-compare.html',
  `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n</head>\n<body>\n${page}\n</body>\n</html>\n`,
);
console.log(`built ${(page.length / 1024).toFixed(0)} KB`);
