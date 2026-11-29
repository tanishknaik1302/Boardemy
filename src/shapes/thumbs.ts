/** Small preview pictures for the shape library tiles, drawn once with a throwaway renderer. */
import * as THREE from 'three';
import { outline } from '../lab3d/models';
import { defaultSize, unitGeometry, worldMatrix } from './geometry';
import { DEFAULT_COLOR, HOLE_COLOR, type Shape, type ShapeKind } from './types';

export interface TileSpec { key: string; kind: ShapeKind; hole?: boolean }

const css = (n: string) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

export function renderTileThumbs(items: TileSpec[], px = 112): Record<string, string> {
  const out: Record<string, string> = {};
  let renderer: THREE.WebGLRenderer | null = null;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(px, px, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    const dark = css('--is-dark') === '1';
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(dark ? '#c9d4e3' : '#ffffff', dark ? '#2a3038' : '#b9b4aa', dark ? 1.15 : 1.35), new THREE.AmbientLight(0xffffff, dark ? 0.35 : 0.45));
    const key = new THREE.DirectionalLight(0xffffff, dark ? 1.5 : 1.25);
    scene.add(key, key.target);
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 1000);
    const edge = css('--ws-edge') || '#23262b';
    for (const it of items) {
      const shape: Shape = {
        id: it.key, kind: it.kind, pos: { x: 0, y: 0, z: 0 }, size: defaultSize(it.kind), rot: { x: 0, y: 0, z: 0 },
        color: it.hole ? HOLE_COLOR : DEFAULT_COLOR, hole: !!it.hole, params: it.kind === 'text' ? { text: 'Aa' } : {}, flip: { x: false, y: false, z: false },
      };
      if (it.kind === 'text') shape.size = { x: 30, y: 8, z: 14 };
      const g = new THREE.Group();
      const mat = it.hole
        ? new THREE.MeshStandardMaterial({ color: HOLE_COLOR, transparent: true, opacity: 0.55, roughness: 0.9 })
        : new THREE.MeshStandardMaterial({ color: DEFAULT_COLOR, roughness: 0.6, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      const mesh = new THREE.Mesh(unitGeometry(shape), mat);
      g.add(mesh);
      g.matrixAutoUpdate = false;
      g.matrix.copy(worldMatrix(shape));
      if (it.hole) {
        const l = new THREE.LineSegments(new THREE.EdgesGeometry(mesh.geometry, 20), new THREE.LineBasicMaterial({ color: '#6d7882' }));
        mesh.add(l);
      } else outline(g, edge);
      scene.add(g);
      g.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g);
      const c = box.getCenter(new THREE.Vector3());
      const r = box.getSize(new THREE.Vector3()).length() / 2;
      const dir = new THREE.Vector3(0.7, 0.62, 0.9).normalize();
      cam.position.copy(c).addScaledVector(dir, (r / Math.sin((cam.fov * Math.PI) / 360)) * 1.02);
      cam.lookAt(c);
      key.position.copy(cam.position);
      key.target.position.copy(c);
      renderer.render(scene, cam);
      out[it.key] = renderer.domElement.toDataURL('image/png');
      scene.remove(g);
      g.traverse((o) => {
        const l = o as THREE.LineSegments;
        if (l.isLineSegments) l.geometry.dispose();
      });
      mat.dispose();
    }
  } catch {
    /* no WebGL: tiles fall back to text */
  } finally {
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
  return out;
}

const designThumbs = new Map<string, string>();

/**
 * A picture of a whole design (its top-level shapes, with their colours), for the tutorial cards.
 * Cached by `key`. Returns '' when there is no WebGL.
 */
export function renderDesignThumb(key: string, shapes: Shape[], w = 320, h = 220): string {
  const hit = designThumbs.get(`${key}|${w}|${h}|${css('--is-dark')}`);
  if (hit) return hit;
  let renderer: THREE.WebGLRenderer | null = null;
  let url = '';
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0x000000, 0);
    const dark = css('--is-dark') === '1';
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(dark ? '#c9d4e3' : '#ffffff', dark ? '#2a3038' : '#b9b4aa', dark ? 1.15 : 1.35), new THREE.AmbientLight(0xffffff, dark ? 0.35 : 0.45));
    const light = new THREE.DirectionalLight(0xffffff, dark ? 1.5 : 1.25);
    scene.add(light, light.target);
    const edge = css('--ws-edge') || '#23262b';
    const mats: THREE.Material[] = [];
    const matOf = (color: string) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
      mats.push(m);
      return m;
    };
    const root = new THREE.Group();
    for (const s of shapes) {
      if (s.hole) continue;
      const material = s.kind === 'group' && s.multicolor && s.params.colors?.length ? s.params.colors.map(matOf) : matOf(s.color);
      const g = new THREE.Group();
      g.add(new THREE.Mesh(unitGeometry(s), material));
      g.matrixAutoUpdate = false;
      g.matrix.copy(worldMatrix(s));
      outline(g, edge);
      root.add(g);
    }
    scene.add(root);
    root.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(root);
    const c = bb.getCenter(new THREE.Vector3());
    const r = bb.getSize(new THREE.Vector3()).length() / 2;
    const cam = new THREE.PerspectiveCamera(28, w / h, 0.1, 5000);
    const dir = new THREE.Vector3(0.75, 0.55, 1).normalize();
    cam.position.copy(c).addScaledVector(dir, (r / Math.sin((cam.fov * Math.PI) / 360)) * 1.05);
    cam.lookAt(c);
    light.position.copy(cam.position);
    light.target.position.copy(c);
    renderer.render(scene, cam);
    url = renderer.domElement.toDataURL('image/png');
    root.traverse((o) => {
      const l = o as THREE.LineSegments;
      if (l.isLineSegments) l.geometry.dispose();
    });
    mats.forEach((m) => m.dispose());
    designThumbs.set(`${key}|${w}|${h}|${css('--is-dark')}`, url);
  } catch {
    /* no WebGL: the card shows its drawing instead */
  } finally {
    renderer?.dispose();
    renderer?.forceContextLoss();
  }
  return url;
}
