import { cellToBoundary } from 'h3-js';
import { CanvasTexture, DoubleSide, Mesh, MeshBasicMaterial, SphereGeometry, SRGBColorSpace } from 'three';
import type { Battlefield } from '../war/cells';
import { coverFit, type Rect } from './project';
import { FLAG_STRETCH } from './worldTexture';

const RADIUS = 1.002;
const MAX_PX = 2048;
const MARGIN_DEG = 1;

/**
 * The battlefield drawn on a partial sphere just above the globe, with its own canvas texture.
 * Both flags are fitted to the whole battlefield box, so a captured cell continues the winner's flag.
 */
export class WarOverlay {
  readonly mesh: Mesh<SphereGeometry, MeshBasicMaterial>;
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private texture: CanvasTexture;
  private west: number;
  private span: number;
  private north: number;
  private latSpan: number;
  private paths: Path2D[];
  private flagRects: [Rect, Rect];

  constructor(
    private scene: { add(m: Mesh): void; remove(m: Mesh): void },
    private bf: Battlefield,
    private flags: [HTMLImageElement | null, HTMLImageElement | null],
  ) {
    const [[w, s], [e, n]] = bf.box;
    const span = (w > e ? e - w + 360 : e - w) + 2 * MARGIN_DEG;
    this.west = w - MARGIN_DEG;
    this.span = Math.min(360, span);
    this.north = Math.min(90, n + MARGIN_DEG);
    const south = Math.max(-90, s - MARGIN_DEG);
    this.latSpan = this.north - south;
    const aspect = this.span / this.latSpan;
    this.canvas.width = aspect >= 1 ? MAX_PX : Math.max(256, Math.round(MAX_PX * aspect));
    this.canvas.height = aspect >= 1 ? Math.max(256, Math.round(MAX_PX / aspect)) : MAX_PX;
    this.ctx = this.canvas.getContext('2d')!;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;

    this.paths = bf.cells.map((c) => {
      const p = new Path2D();
      cellToBoundary(c, true).forEach(([lon, lat], i) => {
        const [x, y] = this.toPx(lon, lat);
        if (i === 0) p.moveTo(x, y);
        else p.lineTo(x, y);
      });
      p.closePath();
      return p;
    });
    const box: Rect = { x: 0, y: 0, width: this.canvas.width, height: this.canvas.height };
    this.flagRects = [0, 1].map((i) => coverFit({ w: flags[i]?.naturalWidth || 640, h: flags[i]?.naturalHeight || 480 }, box, FLAG_STRETCH)) as [Rect, Rect];

    const geo = new SphereGeometry(RADIUS, 96, 48, ((this.west + 180) / 360) * 2 * Math.PI, (this.span / 360) * 2 * Math.PI, ((90 - this.north) / 180) * Math.PI, (this.latSpan / 180) * Math.PI);
    this.mesh = new Mesh(geo, new MeshBasicMaterial({ map: this.texture, transparent: true, side: DoubleSide, depthWrite: false }));
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.paint(bf.initialOwner, null);
  }

  private toPx(lon: number, lat: number): [number, number] {
    let d = lon - this.west;
    while (d < -1e-9) d += 360;
    while (d > 360) d -= 360;
    return [(d / this.span) * this.canvas.width, ((this.north - lat) / this.latSpan) * this.canvas.height];
  }

  /** Repaints the changed cells and their neighbours (null = everything). */
  paint(owner: Uint8Array, changed: number[] | null) {
    const { ctx, bf } = this;
    let cells: Iterable<number>;
    if (changed === null) {
      ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      cells = bf.cells.keys();
    } else {
      if (!changed.length) return;
      const set = new Set<number>();
      for (const c of changed) {
        set.add(c);
        for (const j of bf.neighbors[c]) set.add(j);
      }
      cells = set;
    }
    const list = [...cells];
    for (const i of list) this.fillCell(i, owner[i]);
    ctx.lineWidth = Math.max(0.6, this.canvas.width / 2048);
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    for (const i of list) ctx.stroke(this.paths[i]);
    ctx.lineWidth = Math.max(1.5, this.canvas.width / 900);
    ctx.strokeStyle = 'rgba(255,214,102,0.95)';
    for (const i of list) if (this.isFront(i, owner)) ctx.stroke(this.paths[i]);
    this.texture.needsUpdate = true;
  }

  private isFront(i: number, owner: Uint8Array) {
    for (const j of this.bf.neighbors[i]) if (owner[j] !== owner[i]) return true;
    return false;
  }

  private fillCell(i: number, side: number) {
    const { ctx } = this;
    const img = this.flags[side];
    ctx.save();
    ctx.clip(this.paths[i]);
    if (img) {
      const r = this.flagRects[side];
      ctx.drawImage(img, r.x, r.y, r.width, r.height);
    } else {
      ctx.fillStyle = side === 0 ? '#d33' : '#36c';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    ctx.restore();
  }

  detach() {
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.texture.dispose();
  }
}
