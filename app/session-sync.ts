// Session data flow for the marketplace shell: account + inventory loading, guest favourite
// merge and the heart (save) toggle. Pure functions with an injected `api` and state setters,
// so the request sequence can be tested without React or a backend.
import type { Account } from "./account-api";
import type { Vehicle } from "./catalog";

export type SessionApi = <T = unknown>(endpoint: string, data?: object) => Promise<T>;
type SetState<T> = (value: T | ((previous: T) => T)) => void;

export type GuestMergeDeps = {
  api: SessionApi;
  /** Guest favourite ids from `localStorage["autoplac.saved"]` (strings only). */
  readGuestIds: () => string[];
  /** Removes the guest favourites from storage and clears the in-memory guest list. */
  clearGuestIds: () => void;
  /** Every vehicle the client knows about (remote, locally published, seeds), for prices. */
  knownVehicles: () => Vehicle[];
};

export async function mergeGuestFavorites(deps: GuestMergeDeps, currentAccount: Account | null) {
  if (!currentAccount) return;
  const guestIds = deps.readGuestIds();
  if (!guestIds.length) return;
  const allKnown = deps.knownVehicles();
  const items = guestIds.map(id => ({
    id,
    price: allKnown.find(v => v.id === id)?.price ?? 0,
  }));
  try {
    await deps.api("favorites/merge", { items });
    deps.clearGuestIds();
  } catch {
    // Keep guest favorites intact if offline
  }
}

export type RefreshDeps = GuestMergeDeps & {
  setAccount: SetState<Account | null | undefined>;
  setRemote: SetState<Vehicle[]>;
  setLoadedInventory: (loaded: boolean) => void;
  setAccountError: (message: string) => void;
};

/** Loads account and inventory; rejects when either request fails. */
export async function refreshSession(deps: RefreshDeps) {
  const [current, inventory] = await Promise.all([deps.api<Account | null>("account"), deps.api<Vehicle[]>("inventory")]);
  if (current) await mergeGuestFavorites(deps, current);
  const reloaded = current ? await deps.api<Account | null>("account") : null;
  deps.setAccount(reloaded);
  deps.setRemote(inventory);
  deps.setLoadedInventory(true);
  deps.setAccountError("");
}

export type ToggleSavedDeps = {
  api: SessionApi;
  account: Account | null | undefined;
  savedIds: string[];
  /** Guest list (`saved` state). */
  saved: string[];
  priceOf: (id: string) => number;
  refresh: () => Promise<void>;
  setAccount: SetState<Account | null | undefined>;
  setSaved: (ids: string[]) => void;
  /** Persists the guest list; throws when storage is unavailable. */
  writeGuestIds: (ids: string[]) => void;
  setNotice: (message: string) => void;
  /** Latest-click guard. A false value means a newer toggle for this listing owns the final state. */
  isCurrent?: () => boolean;
  /** Live snapshot used to roll back only the failing listing, never unrelated newer clicks. */
  current?: () => { ids: string[]; account: Account | null | undefined };
  /** Global sequence guard: an older account read must not overwrite a newer listing's toggle. */
  isSessionCurrent?: () => boolean;
  /** Original favourite entry, restored verbatim on rollback (keeps priceAlert and price). */
  originalFavorite?: Account["favorites"][number];
};

/** Stable identity for an unchanged id set — the navbar count must not rebuild it every render. */
export function nextSavedIds(previous: string[] | undefined, favorites: Account["favorites"] | undefined, saved: string[]): string[] {
  const source: readonly (string | { id?: string })[] = favorites ?? saved;
  const next: string[] = [];
  for (const item of source) {
    const id = typeof item === "string" ? item : item?.id;
    if (typeof id === "string" && !next.includes(id)) next.push(id);
  }
  if (previous && previous.length === next.length && previous.every((id, index) => id === next[index])) return previous;
  return next;
}

/**
 * Optimistic save toggle. Every local write happens synchronously, before the first
 * `await`, so the heart fill and the navbar badge change in the click's own frame.
 * The remote request is fire-and-forget; stale responses are ignored and only the
 * newest click can trigger a rollback.
 */
export function toggleSavedVehicle(deps: ToggleSavedDeps, id: string): Promise<void> {
  const currentIds = nextSavedIds(deps.savedIds, deps.account?.favorites, deps.saved);
  const wasSaved = currentIds.includes(id);
  const save = !wasSaved;
  const nextIds = save ? [...currentIds, id] : currentIds.filter(item => item !== id);

  // --- zero-latency local update -------------------------------------------------------
  deps.setSaved(nextIds);
  if (deps.account) {
    const favorites = deps.account.favorites.filter(item => item.id !== id);
    if (save) favorites.unshift({ id, price: deps.priceOf(id), priceAlert: true });
    deps.setAccount({ ...deps.account, favorites });
  } else {
    try { deps.writeGuestIds(nextIds); }
    catch { deps.setNotice("Spremljeno do zatvaranja stranice."); }
  }

  if (!deps.account) return Promise.resolve();

  const latest = () => deps.isCurrent?.() ?? true;
  return deps.api("favorite", { id, saved: save, price: deps.priceOf(id) })
    .then(async () => {
      if (!latest()) return;
      // A lightweight authoritative read; a full inventory refresh would undo newer clicks.
      const fresh = await deps.api<Account | null>("account");
      if (latest() && (deps.isSessionCurrent?.() ?? true)) deps.setAccount(fresh);
    })
    .catch(() => {
      if (!latest()) return;
      const snapshot = deps.current?.();
      const baseIds = snapshot?.ids ?? nextSavedIds(deps.savedIds, deps.account?.favorites, deps.saved);
      deps.setSaved(wasSaved
        ? (baseIds.includes(id) ? baseIds : [...baseIds, id])
        : baseIds.filter(item => item !== id));
      if (deps.account) {
        const baseAccount = snapshot?.account ?? deps.account;
        const favorites = baseAccount.favorites.filter(item => item.id !== id);
        if (wasSaved) favorites.unshift(deps.originalFavorite ?? { id, price: deps.priceOf(id), priceAlert: true });
        deps.setAccount({ ...baseAccount, favorites });
      }
      deps.setNotice("Promjena nije spremljena.");
    });
}
