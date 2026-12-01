// Optimistic save races: stale responses never overwrite newer clicks, rollback is precise.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { toggleSavedVehicle, type SessionApi } from "../app/session-sync";
import type { Account } from "../app/account-api";

function accountWith(favorites: Account["favorites"]): Account {
  return {
    id: "acc-1",
    email: "dealer@example.test",
    profile: { name: "Axial Grupa", phone: "", oib: "", address: "", city: "", postalCode: "", county: "" },
    favorites,
    listings: [],
    unreadCount: 0,
  } as unknown as Account;
}

type Updater<T> = T | ((previous: T) => T);
type Cell<T> = { get: () => T; set: (next: Updater<T>) => void };
function cell<T>(initial: T): Cell<T> {
  let value = initial;
  return { get: () => value, set: next => { value = typeof next === "function" ? (next as (previous: T) => T)(value) : next; } };
}

function asApi(fn: (endpoint: string) => Promise<unknown>): SessionApi {
  return fn as SessionApi;
}

function harness(initialFavorites: Account["favorites"], api: SessionApi) {
  const account = cell<Account | null | undefined>(accountWith(initialFavorites));
  const saved = cell<string[]>(initialFavorites.map(f => f.id));
  const notices: string[] = [];
  return { account, saved, notices,
    deps: {
      api, account: account.get(), savedIds: saved.get(), saved: saved.get(),
      priceOf: () => 100,
      refresh: async () => {},
      setAccount: (next: Updater<Account | null | undefined>) => account.set(next),
      setSaved: (ids: string[]) => saved.set(ids),
      writeGuestIds: () => {},
      setNotice: (message: string) => { notices.push(message); },
    },
  };
}

describe("optimistic save toggle races", () => {
  test("a stale failure does not roll back a newer click on the same listing", async () => {
    let rejectFirst!: (error: unknown) => void;
    let favoriteCalls = 0;
    const api = asApi(async endpoint => {
      if (endpoint === "favorite") {
        favoriteCalls++;
        if (favoriteCalls === 1) return new Promise((_resolve, reject) => { rejectFirst = reject; });
        return Promise.resolve({ ok: true });
      }
      if (endpoint === "account") return Promise.resolve(accountWith([{ id: "A", price: 100, priceAlert: true }]));
      return Promise.resolve({}) as never;
    });
    const h = harness([], api);
    const first = toggleSavedVehicle({ ...h.deps, isCurrent: () => false }, "A");
    const second = toggleSavedVehicle({ ...h.deps, isCurrent: () => true }, "A");
    await second;
    rejectFirst(new Error("stale failure"));
    await first;
    assert.deepEqual(h.notices, [], "the superseded request must not show an error toast");
    assert.ok(h.saved.get().includes("A"), "newer save wins");
  });

  test("an older account read cannot unsave a newer listing", async () => {
    let resolveOldAccount!: (value: Account) => void;
    const api = asApi(async endpoint => {
      if (endpoint === "favorite") return Promise.resolve({ ok: true });
      if (endpoint === "account") {
        return new Promise<Account>(resolve => {
          if (!resolveOldAccount) resolveOldAccount = resolve;
          else resolve(accountWith([
            { id: "A", price: 100, priceAlert: true },
            { id: "B", price: 100, priceAlert: true },
          ]));
        });
      }
      return Promise.resolve({}) as never;
    });
    const h = harness([], api);
    const older = toggleSavedVehicle({ ...h.deps, isSessionCurrent: () => false }, "B");
    const newer = toggleSavedVehicle({ ...h.deps, isSessionCurrent: () => true }, "A");
    await newer;
    resolveOldAccount(accountWith([{ id: "B", price: 100, priceAlert: true }]));
    await older;
    const ids = h.account.get()!.favorites.map(f => f.id).sort();
    assert.deepEqual(ids, ["A", "B"], "both successful toggles survive stale account snapshots");
  });

  test("rollback restores the original favourite entry verbatim", async () => {
    const api = asApi(async endpoint => endpoint === "favorite"
      ? Promise.reject(new Error("offline"))
      : Promise.resolve(accountWith([])));
    const original = { id: "A", price: 24900, priceAlert: false };
    const h = harness([original, { id: "B", price: 8100, priceAlert: true }], api);
    await toggleSavedVehicle({ ...h.deps, originalFavorite: original }, "A");
    assert.deepEqual(h.notices, ["Promjena nije spremljena."]);
    assert.deepEqual(h.account.get()!.favorites, [original, { id: "B", price: 8100, priceAlert: true }]);
    assert.deepEqual(h.saved.get(), ["A", "B"]);
  });
});
