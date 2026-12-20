import { geoEquirectangular, type GeoProjection } from 'd3-geo';

export interface Rect { x: number; y: number; width: number; height: number }
export const TINY_PX_AREA = 36;

/** Equirectangular projection filling a w×h canvas (lon −180..180 → 0..w, lat 90..−90 → 0..h). */
export function makeProjection(w: number, h: number): GeoProjection {
  return geoEquirectangular().scale(w / (2 * Math.PI)).translate([w / 2, h / 2]).precision(0.1);
}

/** Converts a d3.geoBounds box to canvas pixels. Boxes crossing the antimeridian (west > east) keep their true width. */
export function lonLatBoxToPx(b: [[number, number], [number, number]], w: number, h: number): Rect {
  const [[west, south], [east, north]] = b;
  const lonSpan = west > east ? east - west + 360 : east - west;
  return {
    x: ((west + 180) / 360) * w,
    y: ((90 - north) / 180) * h,
    width: (lonSpan / 360) * w,
    height: ((north - south) / 180) * h,
  };
}

/**
 * Scales an image to fully cover the box, centered. With maxStretch > 1 the image aspect may be
 * stretched up to that factor towards the box aspect first, so long, thin countries show the whole flag.
 */
export function coverFit(img: { w: number; h: number }, box: Rect, maxStretch = 1): Rect {
  const a = img.w / img.h;
  const target = box.width / box.height;
  const aspect = Math.min(Math.max(target, a / maxStretch), a * maxStretch);
  const w = aspect;
  const h = 1;
  const s = Math.max(box.width / w, box.height / h);
  const width = w * s;
  const height = h * s;
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

export function isTiny(pxArea: number): boolean {
  return pxArea < TINY_PX_AREA;
}
