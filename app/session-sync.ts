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
};

export async function toggleSavedVehicle(deps: ToggleSavedDeps, id: string) {
  if (deps.account) {
    try {
      await deps.api("favorite", { id, saved: !deps.savedIds.includes(id), price: deps.priceOf(id) });
      await deps.refresh();
    } catch (error) { deps.setNotice(error instanceof Error ? error.message : "Promjena nije spremljena."); }
    return;
  }
  const next = deps.saved.includes(id) ? deps.saved.filter(item => item !== id) : [...deps.saved, id];
  try { deps.writeGuestIds(next); }
  catch { deps.setNotice("Spremljeno do zatvaranja stranice."); }
  deps.setSaved(next);
}
