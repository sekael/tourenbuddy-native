import { z } from 'zod';

import type { AvalancheRating, Bulletin, DangerLevel, RegionRating } from '../domain/conditions';

/**
 * The SLF avalanche bulletin (WSL Institute for Snow and Avalanche Research SLF, CC BY 4.0): the
 * rating of every warning region, about 130 kB compressed. The device loads it whole and finds a
 * tour's region in the bundled outlines (`regions.ts`), so the SLF never learns where a tour is.
 */
const TIMEOUT_MS = 20_000;

export type BulletinLanguage = 'de' | 'en';

const LEVELS: Record<string, DangerLevel> = {
  low: 1,
  moderate: 2,
  considerable: 3,
  high: 4,
  very_high: 5,
};

const featureSchema = z.object({
  properties: z.object({
    regions: z.array(z.object({ regionID: z.string(), name: z.string() })),
    validTime: z.object({ endTime: z.string() }).optional(),
    publicationTime: z.string().optional(),
    nextUpdate: z.string().optional(),
    dangerRatings: z
      .array(
        z.object({
          mainValue: z.string(),
          customData: z
            .object({ CH: z.object({ subdivision: z.string().optional() }).optional() })
            .optional(),
        }),
      )
      .optional(),
    avalancheProblems: z
      .array(
        z.object({
          problemType: z.string(),
          customData: z
            .object({ CH: z.object({ coreZoneText: z.string().optional() }).optional() })
            .optional(),
        }),
      )
      .optional(),
  }),
});
const bulletinSchema = z.object({ features: z.array(featureSchema) });

type Properties = z.infer<typeof featureSchema>['properties'];

function ratingOf(properties: Properties): AvalancheRating | null {
  // SLF rates a whole region by one level per day (`all_day`); the first is the day's.
  const main = properties.dangerRatings?.[0];
  const level = main ? LEVELS[main.mainValue] : undefined;
  if (!main || !level) return null;
  const subdivision = main.customData?.CH?.subdivision;
  const problems = properties.avalancheProblems ?? [];
  return {
    level,
    subdivision:
      subdivision === 'minus' || subdivision === 'neutral' || subdivision === 'plus'
        ? subdivision
        : null,
    problems: problems.map((p) => p.problemType),
    coreZones: [
      ...new Set(problems.map((p) => p.customData?.CH?.coreZoneText).filter((x) => !!x)),
    ] as string[],
  };
}

const latest = (times: (string | undefined)[]) =>
  times.reduce<string | null>((a, b) => (b && (!a || b > a) ? b : a), null);
const earliest = (times: (string | undefined)[]) =>
  times.reduce<string | null>((a, b) => (b && (!a || b < a) ? b : a), null);

/** The bulletin as the app keeps it; throws on a shape it doesn't know. */
export function toBulletin(body: unknown): Bulletin {
  const { features } = bulletinSchema.parse(body);
  const regions: Record<string, RegionRating> = {};
  for (const { properties } of features) {
    const rating = ratingOf(properties);
    for (const r of properties.regions) regions[r.regionID] = { name: r.name, rating };
  }
  const props = features.map((f) => f.properties);
  // The day the ratings hold for ends at 17:00 local, the same date in UTC.
  const end = latest(props.map((p) => p.validTime?.endTime));
  return {
    // No rated region at all (summer): a day long past, so no tour reads a rating from it.
    day: end ? end.slice(0, 10) : '1970-01-01',
    published: latest(props.map((p) => p.publicationTime)),
    nextUpdate: earliest(props.map((p) => p.nextUpdate)),
    regions: end ? regions : {},
  };
}

export async function fetchBulletin(language: BulletinLanguage): Promise<Bulletin> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(`https://aws.slf.ch/api/bulletin/caaml/${language}/geojson`, {
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`SLF ${response.status}`);
    return toBulletin(await response.json());
  } finally {
    clearTimeout(timer);
  }
}
