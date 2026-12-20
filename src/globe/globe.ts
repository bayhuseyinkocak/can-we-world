import {
  BackSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Scene, SphereGeometry, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { LonLat } from '../types';
import { lonLatToVec3, uvToLonLat } from './pick';
import type { WorldTexture } from './worldTexture';

export const MIN_DIST = 1.15;
export const MAX_DIST = 4;
const TAP_MAX_PX = 10;
const BASE_FOV = 40;
const TAP_MAX_MS = 300;

/** The 3D globe: scene, camera, touch controls, tap picking and the render loop. */
export class Globe {
  readonly scene = new Scene();
  readonly camera: PerspectiveCamera;
  readonly renderer: WebGLRenderer;
  readonly controls: OrbitControls;
  readonly earth: Mesh<SphereGeometry, MeshBasicMaterial>;
  private tapListeners = new Set<(lonLat: LonLat | null) => void>();
  private frameListeners = new Set<(dt: number) => void>();
  private afterListeners = new Set<() => void>();
  private anim: { from: Vector3; to: Vector3; fromD: number; toD: number; t0: number; ms: number; done: () => void } | null = null;
  private last = performance.now();
  private fixedSize: { w: number; h: number } | null = null;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setClearColor('#06121f');
    this.camera = new PerspectiveCamera(BASE_FOV, 1, 0.01, 100);
    this.camera.position.copy(lonLatToVec3([30, 30], 2.8));
    this.earth = new Mesh(new SphereGeometry(1, 128, 64), new MeshBasicMaterial({ color: '#2a3440' }));
    this.scene.add(this.earth);
    const glow = new Mesh(new SphereGeometry(1.035, 64, 32), new MeshBasicMaterial({ color: '#3d8bff', transparent: true, opacity: 0.12, side: BackSide }));
    this.scene.add(glow);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = MIN_DIST;
    this.controls.maxDistance = MAX_DIST;
    this.controls.zoomSpeed = 0.8;
    this.controls.addEventListener('start', () => (this.anim = null));

    this.setupTap();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    document.addEventListener('visibilitychange', () => this.renderer.setAnimationLoop(document.hidden ? null : (t) => this.frame(t)));
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  get maxTextureSize(): number {
    return this.renderer.capabilities.maxTextureSize;
  }

  setTexture(tex: WorldTexture) {
    tex.texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.earth.material.map = tex.texture;
    this.earth.material.color.set('#ffffff');
    this.earth.material.needsUpdate = true;
  }

  onTap(cb: (lonLat: LonLat | null) => void): () => void {
    this.tapListeners.add(cb);
    return () => this.tapListeners.delete(cb);
  }

  onFrame(cb: (dt: number) => void): () => void {
    this.frameListeners.add(cb);
    return () => this.frameListeners.delete(cb);
  }

  /** Called right after each render (the drawing buffer is still valid for drawImage). */
  onAfterRender(cb: () => void): () => void {
    this.afterListeners.add(cb);
    return () => this.afterListeners.delete(cb);
  }

  /** Animates the camera to look at lonLat from the given distance. */
  flyTo(lonLat: LonLat, distance: number, ms = 1200): Promise<void> {
    return new Promise((done) => {
      const fromD = this.camera.position.length();
      this.anim = { from: this.camera.position.clone().normalize(), to: lonLatToVec3(lonLat), fromD, toD: distance, t0: performance.now(), ms, done };
    });
  }

  /** Frames a lon/lat box (west may exceed east across the antimeridian). */
  fitBox([[w, s], [e, n]]: [[number, number], [number, number]], ms = 1200): Promise<void> {
    const span = w > e ? e - w + 360 : e - w;
    let lon = w + span / 2;
    if (lon > 180) lon -= 360;
    const lat = (s + n) / 2;
    // Angular size to fit: vertical extent, or horizontal extent scaled by the screen's aspect.
    const ang = Math.max(n - s, (span * Math.cos((lat * Math.PI) / 180)) / Math.max(0.6, this.camera.aspect));
    const d = Math.min(3.6, Math.max(MIN_DIST + 0.05, 1 + ang / 36));
    return this.flyTo([lon, lat], d, ms);
  }

  /** Locks the drawing buffer to a fixed size (recording); null returns to following the element size. */
  setFixedSize(size: { w: number; h: number } | null) {
    this.fixedSize = size;
    this.canvas.classList.toggle('fixed-size', !!size);
    this.resize();
  }

  private resize() {
    const w = this.fixedSize?.w ?? this.canvas.clientWidth;
    const h = this.fixedSize?.h ?? this.canvas.clientHeight;
    if (!w || !h) return;
    if (this.fixedSize) this.renderer.setPixelRatio(1);
    else this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep the horizontal field of view in portrait, so the globe fits the narrow side.
    const base = (BASE_FOV * Math.PI) / 360;
    this.camera.fov = this.camera.aspect >= 1 ? BASE_FOV : (360 / Math.PI) * Math.atan(Math.tan(base) / this.camera.aspect);
    this.camera.updateProjectionMatrix();
  }

  private frame(t: number) {
    const dt = Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    if (this.anim) {
      const a = this.anim;
      const k = Math.min(1, (performance.now() - a.t0) / a.ms);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const dir = a.from.clone().lerp(a.to, e).normalize();
      if (dir.lengthSq() < 1e-6) dir.copy(a.to);
      this.camera.position.copy(dir.multiplyScalar(a.fromD + (a.toD - a.fromD) * e));
      this.camera.lookAt(0, 0, 0);
      if (k >= 1) {
        this.anim = null;
        a.done();
      }
    }
    const d = this.camera.position.length();
    this.controls.rotateSpeed = Math.max(0.08, (d - 1) * 0.5);
    this.controls.update();
    for (const cb of this.frameListeners) cb(dt);
    this.renderer.render(this.scene, this.camera);
    for (const cb of this.afterListeners) cb();
  }

  private setupTap() {
    const ray = new Raycaster();
    let down: { x: number; y: number; t: number; id: number } | null = null;
    let pointers = 0;
    this.canvas.addEventListener('pointerdown', (e) => {
      pointers++;
      down = pointers === 1 ? { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId } : null;
    });
    const up = (e: PointerEvent) => {
      pointers = Math.max(0, pointers - 1);
      if (!down || down.id !== e.pointerId) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      const quick = performance.now() - down.t < TAP_MAX_MS;
      down = null;
      if (moved > TAP_MAX_PX || !quick) return;
      const r = this.canvas.getBoundingClientRect();
      ray.setFromCamera(new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.camera);
      const hit = ray.intersectObject(this.earth)[0];
      const ll = hit?.uv ? uvToLonLat(hit.uv.x, hit.uv.y) : null;
      for (const cb of this.tapListeners) cb(ll);
    };
    this.canvas.addEventListener('pointerup', up);
    this.canvas.addEventListener('pointercancel', (e) => {
      pointers = Math.max(0, pointers - 1);
      if (down?.id === e.pointerId) down = null;
    });
  }
}
