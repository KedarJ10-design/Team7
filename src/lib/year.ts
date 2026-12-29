/**
 * Read-only lookup of a Year record by its 4-digit calendar year label (e.g. "2026").
 * Used on GET endpoints for user-supplied ?year= so reads never mutate the Year table.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function findYearByLabel(client: any, yearNumber: number): Promise<{ id: string; label: string; isActive: boolean } | null> {
  return client.year.findUnique({ where: { label: String(yearNumber) } });
}

/**
 * Resolve or lazily create a Year record by its 4-digit calendar year label (e.g. "2026", "2027").
 * Prevents Dec -> Jan cross-year cycle deadlocks caused by relying on a single Year.isActive flag.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function getOrCreateYearByLabel(client: any, yearNumber: number): Promise<{ id: string; label: string; isActive: boolean }> {
  const label = String(yearNumber);
  const existing = await client.year.findUnique({ where: { label } });
  if (existing) {
    return existing;
  }

  try {
    return await client.year.upsert({
      where: { label },
      update: {},
      create: { label, isActive: false },
    });
  } catch {
    const retry = await client.year.findUnique({ where: { label } });
    if (retry) return retry;
    throw new Error(`Failed to resolve Year record for ${label}`);
  }
}
