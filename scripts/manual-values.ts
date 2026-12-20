/**
 * Hand-entered values for countries the World Bank API has no data for.
 * Rough public estimates (latest available year); only used when the API returns nothing.
 */
export const MANUAL: Record<string, { pop?: number; gdp?: number }> = {
  va: { pop: 764, gdp: 21_000_000 },
  kp: { gdp: 28_000_000_000 },
};
