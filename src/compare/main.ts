/**
 * Engine comparison page: the same designs grouped by three-bvh-csg (what BOARDEMY uses today) and by
 * Manifold, drawn side by side with the same camera. Gaps and tangled edges in the surface are drawn
 * in red, and each side lists what a slicer would care about.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { bakeGroupBvh, type BakeResult } from '../shapes/geometry';
import { bakeGroupManifold, initManifold } from '../shapes/csg-manifold';
import { outline } from '../lab3d/models';
import { DESIGNS, type TestDesign } from './designs';
import { meshReport, type MeshReport } from './report';

type Engine = 'bvh' | 'manifold';
interface Run { result: BakeResult | null; ms: number; report: MeshReport | null; error?: string }

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* ───────── running the engines ───────── */

function run(engine: Engine, d: TestDesign): Run {
  const t = performance.now();
  try {
    const result = engine === 'bvh' ? bakeGroupBvh(structuredClone(d.children)) : bakeGroupManifold(structuredClone(d.children));
    const ms = performance.now() - t;
    return { result, ms, report: result ? meshReport(result.geometry, result.base) : null };
  } catch (err) {
    return { result: null, ms: performance.now() - t, report: null, error: err instanceof Error ? err.message : String(err) };
  }
}

const results = new Map<string, Record<Engine, Run>>();
function resultsFor(d: TestDesign): Record<Engine, Run> {
  let r = results.get(d.id);
  if (!r) results.set(d.id, (r = { bvh: run('bvh', d), manifold: run('manifold', d) }));
  return r;
}

/* ───────── scene: one canvas, two side-by-side views, one camera ───────── */

const host = $('#views');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.setClearColor(0x000000, 0);
renderer.setScissorTest(true);
host.appendChild(renderer.domElement);

const camera = new THREE.PerspectiveCamera(30, 1, 1, 5000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.14;

function makeScene() {
  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xffffff, 0xb9b4aa, 1.35);
  const ambient = new THREE.AmbientLight(0xffffff, 0.45);
  const head = new THREE.DirectionalLight(0xffffff, 1.25);
  const fill = new THREE.DirectionalLight(0xffffff, 0.35);
  fill.position.set(-300, 500, -200);
  scene.add(hemi, ambient, head, head.target, fill);
  const model = new THREE.Group();
  scene.add(model);
  return { scene, hemi, ambient, head, model };
}
const views: Record<Engine, ReturnType<typeof makeScene>> = { bvh: makeScene(), manifold: makeScene() };

let showGaps = true;
let showTris = false;
let current = DESIGNS[0]!;

function dispose(o: THREE.Object3D) {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    m.geometry?.dispose();
    const mt = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mt)) mt.forEach((x) => x.dispose());
    else mt?.dispose();
  });
}

function buildModel(engine: Engine, r: Run) {
  const v = views[engine];
  v.model.children.slice().forEach((c) => {
    v.model.remove(c);
    dispose(c);
  });
  if (!r.result || !r.report) return;
  const { geometry, base, colors } = r.result;
  const ext = new THREE.Vector3(base.max.x - base.min.x, base.max.y - base.min.y, base.max.z - base.min.z);
  const mat = (c: string) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const material = geometry.groups.length > 1 ? colors.map(mat) : mat(colors[0] ?? '#e8453c');
  const g = geometry.clone();
  if (!g.getAttribute('normal')) g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.scale.copy(ext);
  const wrap = new THREE.Group();
  wrap.add(mesh);
  outline(wrap, css('--ws-edge') || '#23262b');
  v.model.add(wrap);
  if (showTris) {
    const wire = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: css('--wire') || '#1b2330', wireframe: true, transparent: true, opacity: 0.35 }));
    wire.scale.copy(ext);
    v.model.add(wire);
  }
  if (showGaps && r.report.problemEdges.length) {
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(r.report.problemEdges, 3));
    const lines = new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: css('--gap') || '#ff2d2d', depthTest: false, transparent: true, opacity: 0.95 }));
    lines.renderOrder = 10;
    v.model.add(lines);
  }
  v.model.position.set(0, -ext.y / 2, 0);
}

function fit() {
  const r = resultsFor(current);
  const b = (r.manifold.result ?? r.bvh.result)?.base;
  const size = b ? Math.max(b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z) : 40;
  const pr = panes.bvh.getBoundingClientRect();
  const aspect = pr.width / Math.max(1, pr.height);
  // tall, narrow panes (phones) need extra distance so wide models fit across
  const dist = (size / 2 / Math.tan((camera.fov * Math.PI) / 360)) * 1.9 * Math.max(1, 1.2 / aspect);
  camera.position.copy(new THREE.Vector3(0.75, 0.6, 1).normalize().multiplyScalar(dist));
  controls.target.set(0, 0, 0);
  controls.update();
}

function applyTheme() {
  const dark = css('--is-dark') === '1';
  for (const v of Object.values(views)) {
    v.hemi.color.set(dark ? '#c9d4e3' : '#ffffff');
    v.hemi.groundColor.set(dark ? '#2a3038' : '#b9b4aa');
    v.hemi.intensity = dark ? 1.15 : 1.35;
    v.ambient.intensity = dark ? 0.35 : 0.45;
    v.head.intensity = dark ? 1.5 : 1.25;
  }
  rebuild();
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

/* ───────── layout and loop ───────── */

const panes: Record<Engine, HTMLElement> = { bvh: $('#pane-bvh'), manifold: $('#pane-manifold') };

function resize() {
  const r = host.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
}
new ResizeObserver(resize).observe(host);

function frame() {
  requestAnimationFrame(frame);
  controls.update();
  const hr = host.getBoundingClientRect();
  renderer.setScissorTest(false);
  renderer.clear();
  renderer.setScissorTest(true);
  for (const e of ['bvh', 'manifold'] as const) {
    const pr = panes[e].getBoundingClientRect();
    const x = pr.left - hr.left, y = hr.bottom - pr.bottom, w = pr.width, h = pr.height;
    if (w < 2 || h < 2) continue;
    renderer.setViewport(x, y, w, h);
    renderer.setScissor(x, y, w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const v = views[e];
    v.head.position.copy(camera.position);
    v.head.target.position.copy(controls.target);
    renderer.render(v.scene, camera);
  }
}

/* ───────── panels ───────── */

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');

function statRows(r: Run, other: Run): string {
  if (r.error) return `<p class="err">Failed: ${escapeHtml(r.error)}</p>`;
  if (!r.report) return '<p class="err">Nothing left after cutting.</p>';
  const rep = r.report;
  const o = other.report;
  const better = (mine: number, theirs: number | undefined, lowerIsBetter = true) => (theirs === undefined || mine === theirs ? '' : (lowerIsBetter ? mine < theirs : mine > theirs) ? ' win' : ' lose');
  return `
    <div class="verdict ${rep.watertight ? 'ok' : 'bad'}">${rep.watertight ? 'Watertight: ready to slice' : 'Not watertight: slicer has to repair it'}</div>
    <dl>
      <div class="${better(r.ms, other.ms)}"><dt>Time to group</dt><dd>${r.ms < 10 ? r.ms.toFixed(1) : fmt(r.ms)} ms</dd></div>
      <div class="${better(rep.openEdges, o?.openEdges)}"><dt>Open edges (gaps)</dt><dd>${fmt(rep.openEdges)}</dd></div>
      <div class="${better(rep.badEdges, o?.badEdges)}"><dt>Tangled edges</dt><dd>${fmt(rep.badEdges)}</dd></div>
      <div class="${better(rep.triangles, o?.triangles)}"><dt>Triangles</dt><dd>${fmt(rep.triangles)}</dd></div>
      <div><dt>Volume</dt><dd>${fmt(rep.volume)} mm³</dd></div>
    </dl>`;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

function renderPanels() {
  const r = resultsFor(current);
  $('#stats-bvh').innerHTML = statRows(r.bvh, r.manifold);
  $('#stats-manifold').innerHTML = statRows(r.manifold, r.bvh);
  $('#note').textContent = current.note;
  document.querySelectorAll<HTMLButtonElement>('[data-design]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.design === current.id)));
}

function rebuild() {
  const r = resultsFor(current);
  buildModel('bvh', r.bvh);
  buildModel('manifold', r.manifold);
}

function show(d: TestDesign) {
  current = d;
  rebuild();
  renderPanels();
  fit();
}

function renderSummary() {
  const rows = DESIGNS.map((d) => {
    const r = resultsFor(d);
    const cell = (x: Run) =>
      x.report
        ? `<td class="num">${x.ms < 10 ? x.ms.toFixed(1) : fmt(x.ms)}</td><td class="num ${x.report.openEdges + x.report.badEdges ? 'bad' : 'ok'}">${fmt(x.report.openEdges + x.report.badEdges)}</td><td class="num">${fmt(x.report.triangles)}</td>`
        : '<td colspan="3" class="bad">failed</td>';
    return `<tr><th scope="row"><button class="link" data-design="${d.id}">${escapeHtml(d.title)}</button></th>${cell(r.bvh)}${cell(r.manifold)}</tr>`;
  });
  $('#summary tbody').innerHTML = rows.join('');
}

$('#designs').innerHTML = DESIGNS.map((d) => `<button type="button" class="chip" data-design="${d.id}">${escapeHtml(d.title)}</button>`).join('');
document.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-design]');
  if (b) {
    const d = DESIGNS.find((x) => x.id === b.dataset.design);
    if (d) show(d);
  }
});
$<HTMLInputElement>('#gaps').addEventListener('change', (e) => {
  showGaps = (e.target as HTMLInputElement).checked;
  rebuild();
});
$<HTMLInputElement>('#tris').addEventListener('change', (e) => {
  showTris = (e.target as HTMLInputElement).checked;
  rebuild();
});
$('#refit').addEventListener('click', fit);

/* ───────── start ───────── */

(async () => {
  try {
    await initManifold();
  } catch (err) {
    $('#loading').textContent = `Manifold could not start: ${err instanceof Error ? err.message : String(err)}`;
    return;
  }
  DESIGNS.forEach(resultsFor); // warm up both engines (first runs build caches), then time a clean pass
  results.clear();
  renderSummary();
  $('#loading').hidden = true;
  resize();
  applyTheme();
  show(DESIGNS[0]!);
  frame();
})();
