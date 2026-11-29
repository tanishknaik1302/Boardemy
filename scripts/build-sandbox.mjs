// Builds SANDBOX (the 3D designer on its own, plus Blockly blocks) into one self-contained HTML file.
//   dist/sandbox.artifact.html  page content for publishing as an artifact
//   public/sandbox.html         the same page with a full document wrapper (served by the dev server)
// The shapes-screen markup and CSS are taken from src/lab3d/template.html at build time, so the two apps stay in step.
import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const out = await build({
  entryPoints: ['src/sandbox/main.ts'],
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

const lab = readFileSync('src/lab3d/template.html', 'utf8');
const cut = (from, to) => {
  const a = lab.indexOf(from);
  const b = lab.indexOf(to, a);
  if (a < 0 || b < 0) throw new Error(`could not find ${from} … ${to} in src/lab3d/template.html`);
  return lab.slice(a, b + to.length);
};
const head = cut('<link rel="preconnect"', '</style>'); // fonts + all the shared CSS
const screen = cut('<section id="screen-shapes"', '</section>').replace(' hidden aria-label', ' aria-label');
const dialog = cut('<dialog id="s-dialog"', '</dialog>');

const template = readFileSync('src/sandbox/template.html', 'utf8');
const page = `<title>SANDBOX</title>\n${template
  .replace('<!--__SHAPES_HEAD__-->', () => head)
  .replace('<!--__SHAPES_SCREEN__-->', () => `${screen}\n${dialog}`)
  .replace('<script>/*__BUNDLE__*/</script>', () => `<script type="module">${js}</script>`)}`;
if (!page.includes('<script type="module">') || !page.includes('id="s-stage"')) throw new Error('placeholder not filled');
mkdirSync('dist', { recursive: true });
writeFileSync('dist/sandbox.artifact.html', page);
mkdirSync('public', { recursive: true });
writeFileSync(
  'public/sandbox.html',
  `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n<style>html,body{height:100%;margin:0}[hidden]{display:none!important}</style>\n</head>\n<body>\n${page}\n</body>\n</html>\n`,
);
console.log(`built sandbox ${(page.length / 1024).toFixed(0)} KB`);
