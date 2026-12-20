import { geoArea, geoBounds, geoCentroid, geoPath, type GeoPath } from 'd3-geo';
import { CanvasTexture, LinearMipmapLinearFilter, SRGBColorSpace } from 'three';
import type { CountryFeature } from '../data/load';
import type { LonLat } from '../types';
import { getFlag } from './flags';
import { coverFit, isTiny, lonLatBoxToPx, makeProjection, type Rect } from './project';

export const FLAG_STRETCH = 2.5;

/** 8192 px only on desktop-class GPUs: on tablets it costs ~300 MB and re-uploads 32 Mpx on every tap. */
export function pickTextureSize(maxTextureSize: number, touchDevice: boolean): 4096 | 8192 {
  return !touchDevice && maxTextureSize >= 8192 ? 8192 : 4096;
}
export const COLORS = { ocean: '#0b1e33', land: '#2a3440', border: 'rgba(255,255,255,0.35)', tinyVisited: '#f5b942' };

interface Piece { geo: GeoJSON.Polygon; rect: Rect; wraps: boolean }
interface Shape { code: string; feature: CountryFeature; pieces: Piece[]; rect: Rect; pxArea: number }

/** Equirectangular world map canvas used as the globe texture. Visited countries are filled with their flag. */
export class WorldTexture {
  readonly canvas: HTMLCanvasElement;
  readonly texture: CanvasTexture;
  readonly width: number;
  readonly height: number;
  private ctx: CanvasRenderingContext2D;
  private path: GeoPath;
  private shapes: Shape[] = [];
  private visited = new Set<string>();

  constructor(size: 4096 | 8192, features: Map<string, CountryFeature>) {
    this.width = size;
    this.height = size / 2;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: false })!;
    this.path = geoPath(makeProjection(this.width, this.height), this.ctx);
    const areaPath = geoPath(makeProjection(this.width, this.height));
    for (const [code, feature] of features) {
      const g = feature.geometry;
      const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      const pieces = polys.map((coordinates): Piece => {
        const geo: GeoJSON.Polygon = { type: 'Polygon', coordinates };
        const b = geoBounds(geo);
        return { geo, rect: lonLatBoxToPx(b, this.width, this.height), wraps: b[0][0] > b[1][0] };
      });
      this.shapes.push({ code, feature, pieces, rect: union(pieces.map((p) => p.rect)), pxArea: areaPath.area(feature) });
    }
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearMipmapLinearFilter;
  }

  /** Tiny countries (under ~36 px² on the texture) get a tappable dot instead. */
  tinyMarkers(): { code: string; lonLat: LonLat }[] {
    return this.shapes.filter((s) => isTiny(s.pxArea)).map((s) => {
      const biggest = s.pieces.reduce((a, b) => (geoArea(b.geo) > geoArea(a.geo) ? b : a));
      return { code: s.code, lonLat: geoCentroid(biggest.geo) as LonLat };
    });
  }

  async redrawAll(visited: Set<string>): Promise<void> {
    this.visited = new Set(visited);
    await this.preload(this.visited);
    this.paint({ x: 0, y: 0, width: this.width, height: this.height });
    this.texture.needsUpdate = true;
  }

  async redrawCountry(code: string, visited: boolean): Promise<void> {
    if (visited) this.visited.add(code);
    else this.visited.delete(code);
    await this.preload(new Set([code]));
    const shape = this.shapes.find((s) => s.code === code);
    if (!shape) return;
    for (const p of shape.pieces) {
      const r = pad(p.rect, 2);
      this.paint(r);
      if (r.x + r.width > this.width) this.paint({ ...r, x: r.x - this.width });
    }
    this.texture.needsUpdate = true;
  }

  private flags = new Map<string, HTMLImageElement>();
  private async preload(codes: Set<string>) {
    await Promise.all([...codes].filter((c) => !this.flags.has(c)).map(async (c) => this.flags.set(c, await getFlag(c))));
  }

  /** Repaints everything inside the clip rectangle. */
  private paint(clip: Rect) {
    const { ctx } = this;
    ctx.save();
    ctx.beginPath();
    ctx.rect(clip.x, clip.y, clip.width, clip.height);
    ctx.clip();
    ctx.fillStyle = COLORS.ocean;
    ctx.fillRect(clip.x, clip.y, clip.width, clip.height);
    const hit = this.shapes.filter((s) => s.pieces.some((p) => intersects(p.rect, clip) || (p.wraps && intersects({ ...p.rect, x: p.rect.x - this.width }, clip))));
    ctx.fillStyle = COLORS.land;
    for (const s of hit) {
      ctx.beginPath();
      this.path(s.feature);
      ctx.fill();
    }
    for (const s of hit) if (this.visited.has(s.code)) this.drawFlag(s);
    ctx.strokeStyle = COLORS.border;
    ctx.lineWidth = Math.max(1, this.width / 8192);
    ctx.lineJoin = 'round';
    for (const s of hit) {
      ctx.beginPath();
      this.path(s.feature);
      ctx.stroke();
    }
    this.drawTinyDots(hit);
    ctx.restore();
  }

  private tinyCache: { code: string; lonLat: LonLat }[] | null = null;
  private drawTinyDots(hit: Shape[]) {
    this.tinyCache ??= this.tinyMarkers();
    const codes = new Set(hit.map((s) => s.code));
    const r = 5 * (this.width / 8192) + 1.5;
    const { ctx } = this;
    for (const t of this.tinyCache) {
      if (!codes.has(t.code)) continue;
      const x = ((t.lonLat[0] + 180) / 360) * this.width;
      const y = ((90 - t.lonLat[1]) / 180) * this.height;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = this.visited.has(t.code) ? COLORS.tinyVisited : COLORS.land;
      ctx.fill();
      ctx.lineWidth = r * 0.35;
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.stroke();
    }
  }

  private drawFlag(s: Shape) {
    const img = this.flags.get(s.code);
    if (!img) return;
    const { ctx } = this;
    for (const p of s.pieces) {
      const r = coverFit({ w: img.naturalWidth || 640, h: img.naturalHeight || 480 }, p.rect, FLAG_STRETCH);
      ctx.save();
      ctx.beginPath();
      this.path(p.geo);
      ctx.clip();
      ctx.drawImage(img, r.x, r.y, r.width, r.height);
      if (p.wraps) ctx.drawImage(img, r.x - this.width, r.y, r.width, r.height);
      ctx.restore();
    }
  }
}

function union(rs: Rect[]): Rect {
  const x0 = Math.min(...rs.map((r) => r.x));
  const y0 = Math.min(...rs.map((r) => r.y));
  const x1 = Math.max(...rs.map((r) => r.x + r.width));
  const y1 = Math.max(...rs.map((r) => r.y + r.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}
function pad(r: Rect, n: number): Rect {
  return { x: r.x - n, y: r.y - n, width: r.width + 2 * n, height: r.height + 2 * n };
}
function intersects(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}
