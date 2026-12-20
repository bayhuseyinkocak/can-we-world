import { geoArea, geoBounds, geoContains, geoDistance } from 'd3-geo';
import { Vector3 } from 'three';
import type { CountryFeature } from '../data/load';
import type { LonLat } from '../types';

const DEG = Math.PI / 180;
const TINY_RADIUS_DEG = 1.5;
/** Taps this close to a tiny-country marker pick it even inside a neighbour's outline (enclaves like Vatican). */
const TINY_PRIORITY_DEG = 0.3;

interface Entry { code: string; feature: CountryFeature; boxes: [[number, number], [number, number]][] }
export interface PickIndex { entries: Entry[]; tiny: { code: string; lonLat: LonLat }[] }

export function uvToLonLat(u: number, v: number): LonLat {
  return [u * 360 - 180, v * 180 - 90];
}

/** Same layout as three.js SphereGeometry with phiStart 0 (u = 0 at lon −180). */
export function lonLatToVec3([lon, lat]: LonLat, r = 1): Vector3 {
  const phi = ((lon + 180) / 360) * 2 * Math.PI;
  const theta = ((90 - lat) / 180) * Math.PI;
  return new Vector3(-Math.cos(phi) * Math.sin(theta) * r, Math.cos(theta) * r, Math.sin(phi) * Math.sin(theta) * r);
}

export function vec3ToLonLat(v: Vector3): LonLat {
  const n = v.clone().normalize();
  const lat = 90 - Math.acos(Math.max(-1, Math.min(1, n.y))) / DEG;
  let phi = Math.atan2(n.z, -n.x);
  if (phi < 0) phi += 2 * Math.PI;
  return [(phi / (2 * Math.PI)) * 360 - 180, lat];
}

export function buildPickIndex(features: Map<string, CountryFeature>, tiny: { code: string; lonLat: LonLat }[]): PickIndex {
  const entries: Entry[] = [];
  for (const [code, feature] of features) {
    const g = feature.geometry;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    entries.push({ code, feature, boxes: polys.map((coordinates) => geoBounds({ type: 'Polygon', coordinates })) });
  }
  // Smallest first, so enclaves (Lesotho, San Marino) win over the country around them.
  entries.sort((a, b) => geoArea(a.feature) - geoArea(b.feature));
  return { entries, tiny };
}

function inBox([lon, lat]: LonLat, [[w, s], [e, n]]: [[number, number], [number, number]]): boolean {
  if (lat < s - 0.01 || lat > n + 0.01) return false;
  return w <= e ? lon >= w - 0.01 && lon <= e + 0.01 : lon >= w - 0.01 || lon <= e + 0.01;
}

/** Country under a point: polygon hit first, else the nearest tiny-country marker within 1.5°. */
export function countryAt(ll: LonLat, index: PickIndex): string | null {
  const near = nearestTiny(ll, index, TINY_PRIORITY_DEG);
  if (near) return near;
  for (const e of index.entries) if (e.boxes.some((b) => inBox(ll, b)) && geoContains(e.feature, ll)) return e.code;
  return nearestTiny(ll, index, TINY_RADIUS_DEG);
}

function nearestTiny(ll: LonLat, index: PickIndex, maxDeg: number): string | null {
  let best: string | null = null;
  let bestD = maxDeg * DEG;
  for (const t of index.tiny) {
    const d = geoDistance(ll, t.lonLat);
    if (d < bestD) {
      bestD = d;
      best = t.code;
    }
  }
  return best;
}
