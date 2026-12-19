import type { RegionOutlines } from '../domain/conditions';
import outlines from './slf-regions.json';

/**
 * The SLF avalanche warning regions' outlines (WSL Institute for Snow and Avalanche Research SLF,
 * CC BY 4.0), bundled: areas work in summer, offline and without a bulletin, and the bulletin only
 * brings ratings. `node scripts/slf-regions.mjs` writes them anew when the SLF changes its regions.
 */
export const REGION_OUTLINES = outlines as unknown as RegionOutlines;
