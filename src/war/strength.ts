import type { Strength } from '../types';
import { W_GDP, W_MIL, W_POP } from './config';

export interface WorldMax { pop: number; gdp: number; mil: number }

export function worldMax(all: Record<string, Strength>): WorldMax {
  const v = Object.values(all);
  return { pop: Math.max(...v.map((s) => s.pop)), gdp: Math.max(...v.map((s) => s.gdp)), mil: Math.max(...v.map((s) => s.mil)) };
}

/** S = 0.5·√(mil/max) + 0.3·√(gdp/max) + 0.2·√(pop/max). Square roots soften the gap between giants and middle powers. */
export function strengthScore(s: Strength, max: WorldMax): number {
  return W_MIL * Math.sqrt(s.mil / max.mil) + W_GDP * Math.sqrt(s.gdp / max.gdp) + W_POP * Math.sqrt(s.pop / max.pop);
}

/** A's share of the pair's combined strength (pA). */
export function pairShare(a: Strength, b: Strength, max: WorldMax): number {
  const sa = strengthScore(a, max);
  const sb = strengthScore(b, max);
  return sa / (sa + sb);
}

/** Side A's share of an alliance war: the sum of its members' scores over everyone's. */
export function allianceShare(scoresA: number[], scoresB: number[]): number {
  const a = scoresA.reduce((s, x) => s + x, 0);
  const b = scoresB.reduce((s, x) => s + x, 0);
  return a / (a + b);
}
