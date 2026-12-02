import type { WorkingHours } from "./working-hours";

/**
 * Public dealer directory. Demo salons were removed for launch: the directory is
 * populated from verified dealer profiles only (see `src/lib/public-catalog.ts`).
 * Keeping an empty source of truth prevents seeded names, phones or banners from
 * ever reaching JSON-LD, sitemap or the public imenik.
 */
export type DealershipDirectoryEntry = {
  slug: string;
  name: string;
  city: string;
  county: string;
  address: string;
  phone: string;
  email: string;
  hours: string;
  workingHours: WorkingHours;
  badges: readonly string[];
  bannerImage: string;
  description: string;
  foundedYear: number;
};

export const DEALERSHIP_DIRECTORY: readonly DealershipDirectoryEntry[] = [];

export const DEALERSHIP_BY_NAME: Record<string, DealershipDirectoryEntry> = {};

export function findDealershipBySlug(slug: string): DealershipDirectoryEntry | undefined {
  return DEALERSHIP_DIRECTORY.find(d => d.slug === slug);
}

export const DIRECTORY_CITIES = ["Svi gradovi"] as const;
