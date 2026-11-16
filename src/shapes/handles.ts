/**
 * Selection handles for the 3D Designs editor: the blue frame, resize squares, the height square,
 * the lift cone and the three rotation arcs. Handles are meshes rescaled every frame so they keep
 * the same size on screen. HandleDrag turns pointer movement into changes to the shape.
 */
import * as THREE from 'three';
import type { Shape, Vec3 } from './types';

export type HandleKind = 'corner' | 'side' | 'top' | 'lift' | 'rotX' | 'rotY' | 'rotZ';
export interface HandleInfo { kind: HandleKind; sx: number; sz: number }

const DEG = Math.PI / 180;
const FRAME_BLUE = 0x2e7de0;
const AXIS_COLOR = { rotX: 0xe0463c, rotY: 0x2fa84f, rotZ: 0x2e7de0 } as const;

/** F = T(pos.x, pos.y + h/2, pos.z) · R(YXZ) · T(0, -h/2, 0): origin at the bottom centre, axes rotated with the shape. */
export function frameMatrix(s: Shape): THREE.Matrix4 {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(s.rot.x * DEG, s.rot.y * DEG, s.rot.z * DEG, 'YXZ'));
  return new THREE.Matrix4()
    .makeTranslation(s.pos.x, s.pos.y + s.size.y / 2, s.pos.z)
    .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
    .multiply(new THREE.Matrix4().makeTranslation(0, -s.size.y / 2, 0));
}

interface Item {
  mesh: THREE.Object3D;
  info: HandleInfo;
  /** Base position inside the shape frame (mm). */
  base: (s: Shape) => THREE.Vector3;
  /** Offset direction in the frame, applied at `offPx` screen pixels. */
  dir: THREE.Vector3;
  offPx: number;
  /** Size on screen in pixels (cube side, or arc radius). */
  px: number;
  /** For arcs: the decorative ring that sits on the corner. */
  arc?: { mesh: THREE.Object3D; cornerOf: (s: Shape) => THREE.Vector3 };
}

const cube = new THREE.BoxGeometry(1, 1, 1);
const cubeEdges = new THREE.EdgesGeometry(cube);
const sphere = new THREE.SphereGeometry(0.5, 14, 10);
const cone = new THREE.ConeGeometry(0.5, 1.1, 14);
const arcGeo = new THREE.TorusGeometry(1, 0.05, 6, 20, Math.PI / 2);

function onTop<T extends THREE.Object3D>(o: T, order = 1000): T {
  o.renderOrder = order;
  o.traverse((c) => {
    const m = (c as THREE.Mesh).material as THREE.Material | undefined;
    if (m) {
      m.depthTest = false;
      m.transparent = true;
    }
  });
  return o;
}

function squareHandle(fill: number): THREE.Object3D {
  const g = new THREE.Group();
  const m = new THREE.Mesh(cube, new THREE.MeshBasicMaterial({ color: fill }));
  const l = new THREE.LineSegments(cubeEdges, new THREE.LineBasicMaterial({ color: fill === 0xffffff ? 0x1a2230 : 0xffffff }));
  l.raycast = () => {};
  g.add(m, l);
  return onTop(g);
}

export class Handles {
  readonly group = new THREE.Group();
  private readonly frame = new THREE.Group();
  private readonly box: THREE.LineSegments;
  private readonly items: Item[] = [];
  private shape: Shape | null = null;
  private pickables: THREE.Object3D[] = [];

  constructor() {
    this.group.visible = false;
    this.frame.matrixAutoUpdate = false;
    this.box = onTop(
      new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0)), new THREE.LineBasicMaterial({ color: FRAME_BLUE, transparent: true, opacity: 0.9 })),
      900,
    );
    this.box.matrixAutoUpdate = false;
    this.box.raycast = () => {};
    this.group.add(this.box, this.frame);

    const w = (s: Shape) => s.size.x / 2;
    const d = (s: Shape) => s.size.z / 2;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        this.add(squareHandle(0xffffff), { kind: 'corner', sx, sz }, (s) => new THREE.Vector3(sx * w(s), 0, sz * d(s)), new THREE.Vector3(), 0, 8);
      }
    }
    for (const sx of [-1, 1]) this.add(squareHandle(0x1a2230), { kind: 'side', sx, sz: 0 }, (s) => new THREE.Vector3(sx * w(s), 0, 0), new THREE.Vector3(), 0, 7);
    for (const sz of [-1, 1]) this.add(squareHandle(0x1a2230), { kind: 'side', sx: 0, sz }, (s) => new THREE.Vector3(0, 0, sz * d(s)), new THREE.Vector3(), 0, 7);
    this.add(squareHandle(0xffffff), { kind: 'top', sx: 0, sz: 0 }, (s) => new THREE.Vector3(0, s.size.y, 0), new THREE.Vector3(), 0, 8);

    const coneMesh = onTop(new THREE.Mesh(cone, new THREE.MeshBasicMaterial({ color: 0x1a2230 })));
    this.add(coneMesh, { kind: 'lift', sx: 0, sz: 0 }, (s) => new THREE.Vector3(0, s.size.y, 0), new THREE.Vector3(0, 1, 0), 22, 11);

    const arcs: { kind: 'rotX' | 'rotY' | 'rotZ'; corner: (s: Shape) => THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3 }[] = [
      { kind: 'rotY', corner: (s) => new THREE.Vector3(s.size.x / 2, 0, s.size.z / 2), u: new THREE.Vector3(1, 0, 0), v: new THREE.Vector3(0, 0, 1) },
      { kind: 'rotX', corner: (s) => new THREE.Vector3(-s.size.x / 2, 0, s.size.z / 2), u: new THREE.Vector3(0, 0, 1), v: new THREE.Vector3(0, 1, 0) },
      { kind: 'rotZ', corner: (s) => new THREE.Vector3(s.size.x / 2, 0, -s.size.z / 2), u: new THREE.Vector3(1, 0, 0), v: new THREE.Vector3(0, 1, 0) },
    ];
    const R = 30;
    for (const a of arcs) {
      const color = AXIS_COLOR[a.kind];
      const ring = onTop(new THREE.Mesh(arcGeo, new THREE.MeshBasicMaterial({ color })), 950);
      ring.raycast = () => {};
      ring.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(a.u, a.v, new THREE.Vector3().crossVectors(a.u, a.v)));
      this.frame.add(ring);
      const grip = onTop(new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color })));
      const dir = a.u.clone().add(a.v).normalize();
      this.add(grip, { kind: a.kind, sx: 0, sz: 0 }, a.corner, dir, R, 12, { mesh: ring, cornerOf: a.corner });
    }
  }

  private add(mesh: THREE.Object3D, info: HandleInfo, base: Item['base'], dir: THREE.Vector3, offPx: number, px: number, arc?: Item['arc']) {
    mesh.userData.handle = info;
    this.frame.add(mesh);
    this.items.push({ mesh, info, base, dir, offPx, px, arc });
    this.pickables.push(mesh);
  }

  /** Show handles for one shape, or just a plain box for several. Pass null to hide. */
  show(shape: Shape | null, multi: THREE.Box3 | null) {
    this.shape = null;
    this.group.visible = false;
    if (shape) {
      this.shape = shape;
      this.group.visible = true;
      this.frame.visible = true;
      this.frame.matrix.copy(frameMatrix(shape));
      this.frame.matrixWorldNeedsUpdate = true;
      this.box.matrix.copy(frameMatrix(shape)).multiply(new THREE.Matrix4().makeScale(shape.size.x, shape.size.y, shape.size.z));
    } else if (multi && !multi.isEmpty()) {
      this.group.visible = true;
      this.frame.visible = false;
      const size = multi.getSize(new THREE.Vector3());
      this.box.matrix.makeTranslation((multi.min.x + multi.max.x) / 2, multi.min.y, (multi.min.z + multi.max.z) / 2).multiply(new THREE.Matrix4().makeScale(Math.max(size.x, 0.01), Math.max(size.y, 0.01), Math.max(size.z, 0.01)));
    }
    this.box.matrixWorldNeedsUpdate = true;
  }

  get active(): boolean {
    return this.group.visible && this.shape !== null;
  }

  /** Rescale to constant screen size. */
  layout(camera: THREE.PerspectiveCamera, viewportH: number) {
    const s = this.shape;
    if (!s || !this.group.visible) return;
    this.frame.matrix.copy(frameMatrix(s));
    const f = this.frame.matrix;
    const tmp = new THREE.Vector3();
    const perPx = (p: THREE.Vector3) => (camera.position.distanceTo(tmp.copy(p).applyMatrix4(f)) * 2 * Math.tan((camera.fov * DEG) / 2)) / Math.max(1, viewportH);
    for (const it of this.items) {
      const base = it.base(s);
      const k = perPx(base);
      it.mesh.position.copy(base).addScaledVector(it.dir, it.offPx * k);
      it.mesh.scale.setScalar(it.px * k);
      if (it.arc) {
        it.arc.mesh.position.copy(it.arc.cornerOf(s));
        it.arc.mesh.scale.setScalar(it.offPx * k);
      }
    }
    this.frame.updateMatrixWorld(true);
  }

  pick(raycaster: THREE.Raycaster): HandleInfo | null {
    if (!this.active) return null;
    const hits = raycaster.intersectObjects(this.pickables, true);
    for (const h of hits) {
      let o: THREE.Object3D | null = h.object;
      while (o && !o.userData.handle) o = o.parent;
      if (o) return o.userData.handle as HandleInfo;
    }
    return null;
  }

  dispose() {
    this.box.geometry.dispose();
  }
}

/* ───────────────────────── dragging ───────────────────────── */

export interface DragResult { patch: Partial<Shape>; label: string }
export interface DragMods { shift: boolean; alt: boolean }

const snapTo = (v: number, step: number) => (step > 0 ? Math.round(v / step) * step : v);
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const num = (n: number) => String(Math.round(n * 100) / 100);

export class HandleDrag {
  private readonly f0: THREE.Matrix4;
  private readonly f0inv: THREE.Matrix4;
  private readonly rot0: THREE.Quaternion;
  private readonly centre: THREE.Vector3;
  private readonly plane = new THREE.Plane();
  private readonly axis = new THREE.Vector3();
  private a0 = 0;
  private startHitY = 0;

  constructor(
    private readonly info: HandleInfo,
    private readonly start: Shape,
    ray0: THREE.Ray,
    camera: THREE.PerspectiveCamera,
  ) {
    this.f0 = frameMatrix(start);
    this.f0inv = this.f0.clone().invert();
    this.rot0 = new THREE.Quaternion().setFromEuler(new THREE.Euler(start.rot.x * DEG, start.rot.y * DEG, start.rot.z * DEG, 'YXZ'));
    this.centre = new THREE.Vector3(start.pos.x, start.pos.y + start.size.y / 2, start.pos.z);
    const k = info.kind;
    if (k === 'top' || k === 'lift') {
      const dir = camera.getWorldDirection(new THREE.Vector3());
      const n = new THREE.Vector3(dir.x, 0, dir.z);
      if (n.lengthSq() < 1e-6) n.set(0, 0, 1);
      this.plane.setFromNormalAndCoplanarPoint(n.normalize(), this.centre);
      const p = ray0.intersectPlane(this.plane, new THREE.Vector3());
      this.startHitY = p ? p.y : this.centre.y;
    } else if (k === 'rotX' || k === 'rotY' || k === 'rotZ') {
      this.axis.set(k === 'rotX' ? 1 : 0, k === 'rotY' ? 1 : 0, k === 'rotZ' ? 1 : 0);
      this.plane.setFromNormalAndCoplanarPoint(this.axis, this.centre);
      const p = ray0.intersectPlane(this.plane, new THREE.Vector3());
      this.a0 = p ? this.angleOf(p) : 0;
    }
  }

  private angleOf(p: THREE.Vector3): number {
    const v = p.clone().sub(this.centre);
    const b1 = Math.abs(this.axis.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(this.axis).normalize();
    const b2 = new THREE.Vector3().crossVectors(this.axis, b1);
    return Math.atan2(v.dot(b2), v.dot(b1));
  }

  update(ray: THREE.Ray, mods: DragMods, snap: number): DragResult | null {
    const s = this.start;
    switch (this.info.kind) {
      case 'corner':
      case 'side':
        return this.resize(ray, mods, snap);
      case 'top': {
        const p = ray.intersectPlane(this.plane, new THREE.Vector3());
        if (!p) return null;
        const ly = p.applyMatrix4(this.f0inv).y;
        const h = Math.max(0.1, r3(snapTo(ly, snap)));
        const o = new THREE.Vector3().setFromMatrixPosition(this.f0); // bottom centre stays fixed
        const c = o.clone().add(new THREE.Vector3(0, h / 2, 0).applyQuaternion(this.rot0));
        return { patch: { size: { ...s.size, y: h }, pos: { x: r3(c.x), y: r3(c.y - h / 2), z: r3(c.z) } }, label: `H ${num(h)} mm` };
      }
      case 'lift': {
        const p = ray.intersectPlane(this.plane, new THREE.Vector3());
        if (!p) return null;
        const y = Math.max(-200, r3(snapTo(s.pos.y + (p.y - this.startHitY), snap)));
        return { patch: { pos: { ...s.pos, y } }, label: `Lift ${num(y)} mm` };
      }
      default: {
        const p = ray.intersectPlane(this.plane, new THREE.Vector3());
        if (!p) return null;
        let d = this.angleOf(p) - this.a0;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        let deg = d / DEG;
        deg = mods.shift ? Math.round(deg) : Math.round(deg / 15) * 15;
        const q = new THREE.Quaternion().setFromAxisAngle(this.axis, deg * DEG).multiply(this.rot0);
        const e = new THREE.Euler().setFromQuaternion(q, 'YXZ');
        const rot: Vec3 = { x: r3(e.x / DEG), y: r3(e.y / DEG), z: r3(e.z / DEG) };
        return { patch: { rot }, label: `${deg > 0 ? '+' : ''}${deg}°` };
      }
    }
  }

  private resize(ray: THREE.Ray, mods: DragMods, snap: number): DragResult | null {
    const s = this.start;
    const local = ray.clone().applyMatrix4(this.f0inv);
    if (Math.abs(local.direction.y) < 1e-4) return null;
    const t = -local.origin.y / local.direction.y;
    if (t < 0) return null;
    const px = local.origin.x + t * local.direction.x;
    const pz = local.origin.z + t * local.direction.z;
    const { sx, sz } = this.info;
    const w0 = s.size.x;
    const d0 = s.size.z;
    // anchor: the opposite corner / edge, or the centre with Alt
    const ax = mods.alt ? 0 : -sx * (w0 / 2);
    const az = mods.alt ? 0 : -sz * (d0 / 2);
    let w = sx !== 0 ? Math.max(0.1, r3(snapTo(Math.abs(px - ax) * (mods.alt ? 2 : 1), snap))) : w0;
    let d = sz !== 0 ? Math.max(0.1, r3(snapTo(Math.abs(pz - az) * (mods.alt ? 2 : 1), snap))) : d0;
    let h = s.size.y;
    if (mods.shift && this.info.kind === 'corner') {
      const f = ((w / w0) + (d / d0)) / 2;
      w = Math.max(0.1, r3(w0 * f));
      d = Math.max(0.1, r3(d0 * f));
      h = Math.max(0.1, r3(s.size.y * f));
    }
    const cx = mods.alt ? 0 : sx !== 0 ? ax + sx * (w / 2) : 0;
    const cz = mods.alt ? 0 : sz !== 0 ? az + sz * (d / 2) : 0;
    // the new bottom centre, then the new box centre above it, then back to pos (bottom of the unrotated box)
    const o = new THREE.Vector3().setFromMatrixPosition(this.f0).add(new THREE.Vector3(cx, 0, cz).applyQuaternion(this.rot0));
    const c = o.add(new THREE.Vector3(0, h / 2, 0).applyQuaternion(this.rot0));
    const label = this.info.kind === 'side' ? (sx !== 0 ? `W ${num(w)} mm` : `D ${num(d)} mm`) : `W ${num(w)} × D ${num(d)} mm${h !== s.size.y ? ` × H ${num(h)} mm` : ''}`;
    return {
      patch: { size: { x: w, y: h, z: d }, pos: { x: r3(c.x), y: r3(c.y - h / 2), z: r3(c.z) } },
      label,
    };
  }
}
