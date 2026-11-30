// Seeded generators for property tests (no dependency): mulberry32 plus vehicle,
// search-state and session-script arbitraries, and a test-side stableEqual.
import { cities, emptyEquipment, flags, fuels, gears, type Vehicle } from "../../app/catalog";
import { bodyFilters, catalogSorts, initialSearch, type Search } from "../../app/search";
import type { Account, FavoriteEntry } from "../../app/account-api";

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Gen {
  readonly next: () => number;
  constructor(readonly seed: number) { this.next = mulberry32(seed); }
  int(min: number, max: number) { return min + Math.floor(this.next() * (max - min + 1)); }
  bool(p = 0.5) { return this.next() < p; }
  pick<T>(items: readonly T[]): T { return items[this.int(0, items.length - 1)]; }
  subset<T>(items: readonly T[], max = items.length): T[] {
    return this.shuffle(items).slice(0, this.int(0, Math.min(max, items.length)));
  }
  shuffle<T>(items: readonly T[]): T[] {
    const copy = [...items];
    for (let i = copy.length - 1; i > 0; i--) { const j = this.int(0, i); [copy[i], copy[j]] = [copy[j], copy[i]]; }
    return copy;
  }
  array<T>(make: (index: number) => T, min: number, max: number): T[] {
    return Array.from({ length: this.int(min, max) }, (_, index) => make(index));
  }
}

const MAKES = [["BMW", "Serija 3"], ["Audi", "A4"], ["Volkswagen", "Golf"], ["Škoda", "Octavia"], ["Mercedes-Benz", "C-klasa"], ["Toyota", "Corolla"]] as const;
const BODIES = ["Limuzina", "Karavan", "SUV / Terenac", "Hatchback / Kompakt", "Coupé"] as const;

export function vehicle(g: Gen, id = "gen-" + g.int(1, 1e9)): Vehicle {
  const [make, model] = g.pick(MAKES);
  const year = g.int(2008, 2025);
  return {
    id, make, model, title: `${make} ${model}`, trim: g.pick(["", "Sport", "Comfort", "RS"]),
    price: g.int(30, 900) * 100, date: `${year}-${String(g.int(1, 12)).padStart(2, "0")}-01`,
    km: g.int(0, 350) * 1000, kw: g.int(50, 300), cc: g.pick([999, 1498, 1968, 2993]), co2: g.int(0, 220),
    fuel: g.pick(fuels), gear: g.pick(gears), drive: g.pick(["Prednji", "Stražnji", "4x4"]),
    bodyType: g.pick(BODIES), city: g.pick(cities), seller: g.pick(["Auto Centar", "Privatni prodavač", "Salon Zagreb"]),
    dealer: g.bool(), verified: g.bool(), showPriceBadge: g.bool(), phone: "+385 1 000 0000",
    flags: g.subset(flags, 2), photos: [], equipment: emptyEquipment(),
  };
}

export function vehicles(g: Gen, min = 0, max = 30): Vehicle[] {
  return g.array(index => vehicle(g, "gen-" + index + "-" + g.int(1, 1e6)), min, max);
}

/** Copy of `list` with a random subset of entries changed in content (same id). */
export function mutate(g: Gen, list: Vehicle[]): { next: Vehicle[]; changed: Set<string> } {
  const changed = new Set<string>();
  const next = list.map(item => {
    const copy = structuredClone(item);
    if (g.bool(0.25)) { copy.price += 100; changed.add(item.id); }
    return copy;
  });
  return { next, changed };
}

export function search(g: Gen): Search {
  return {
    ...initialSearch,
    upit: g.bool(0.2) ? g.pick(["bmw", "golf", "octavia", "dizel"]) : "",
    karoserija: g.subset(bodyFilters.map(item => item.id), 2),
    cijena: g.bool(0.3) ? String(g.int(5, 60) * 1000) : "",
    km: g.bool(0.3) ? String(g.int(5, 30) * 10000) : "",
    marke: g.subset(MAKES.map(([make]) => make), 2),
    opcije: g.bool(0.2) ? ["cvh"] : [],
    sortiranje: g.pick(catalogSorts),
    samoPrilike: g.bool(0.1),
  };
}

export function account(g: Gen, favoriteIds: string[]): Account {
  return {
    id: "acc-" + g.int(1, 1e6), email: "kupac@example.test", verified: true, moderator: false, listings: [],
    favorites: favoriteIds.map((id): FavoriteEntry => ({ id, price: g.int(30, 900) * 100 })),
    profile: { type: "private", name: "Test", city: "Zagreb", county: "Grad Zagreb", phone: "", alerts: false, analytics: false },
  };
}

export type HeartTap = { id: string; fail: boolean };
export type SessionScript = {
  signedIn: boolean;
  guestIds: string[];
  accountFavorites: string[];
  inventory: Vehicle[];
  taps: HeartTap[];
  /** Resolve inventory before (true) or after (false) the account response. */
  inventoryFirst: boolean;
};

export function sessionScript(g: Gen): SessionScript {
  const inventory = vehicles(g, 3, 12);
  const ids = inventory.map(item => item.id);
  return {
    signedIn: g.bool(0.7),
    guestIds: g.bool(0.4) ? g.subset(ids, 3).filter(Boolean) : [],
    accountFavorites: g.subset(ids, 4),
    inventory,
    taps: g.array(() => ({ id: g.pick(ids), fail: g.bool(0.25) }), 1, 4),
    inventoryFirst: g.bool(),
  };
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.keys(value as object).sort().map(key => [key, sortKeys((value as Record<string, unknown>)[key])]));
  }
  return value;
}
/** Key-order-insensitive deep equality for plain JSON data. */
export function stableEqual(a: unknown, b: unknown) {
  return JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
}

/** Runs `property` for `runs` seeds; failures name the seed so they can be replayed. */
export async function forAll(runs: number, baseSeed: number, property: (g: Gen, run: number) => void | Promise<void>) {
  for (let run = 0; run < runs; run++) {
    const seed = baseSeed + run;
    try { await property(new Gen(seed), run); }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw Object.assign(new Error(`property failed for seed ${seed} (run ${run}): ${message}`), { cause: error });
    }
  }
}
