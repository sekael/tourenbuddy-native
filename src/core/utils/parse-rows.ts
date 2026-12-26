import { createLogger } from '@/core/logging/logger';

const log = createLogger('ParseRows');

/** What `parseRows` needs of a Zod schema. */
interface RowSchema<T> {
  safeParse(
    row: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[] }[] } };
}

/**
 * The rows of a result set this build can read. A row it cannot read (a value from a newer
 * build, or one somebody wrote past the apps) is left out and logged: one such row must never
 * empty the whole list, least of all a list of other people's rows (#100).
 */
export function parseRows<T>(schema: RowSchema<T>, rows: unknown[] | null | undefined): T[] {
  const out: T[] = [];
  for (const row of rows ?? []) {
    const parsed = schema.safeParse(row);
    if (parsed.success) out.push(parsed.data);
    else
      log.warn(
        'Row left out, unreadable:',
        parsed.error.issues.map((i) => i.path.join('.')),
      );
  }
  return out;
}
