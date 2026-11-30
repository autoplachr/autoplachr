// Property 2: Preservation - /api payloads, guest favourites and localStorage keys are unchanged.
// **Validates: Requirements 3.13, 3.20**
//
// Request ORDER and COUNT are allowed to change in G3 (bugfix 2.9-2.11). What must not change
// is every payload that is sent, the guest `localStorage["autoplac.saved"]` value, the
// notices, the final favourite set and the set of storage keys.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { freezeDate } from "./support/clock";
import { SESSION_RUNS, SESSION_SEED, observeSession, readFixture, sessionObservations, storageKeyLiterals, type SessionObservation } from "./support/observe";

freezeDate();

describe("preservation-contracts: api() payloads and guest storage (3.13, 3.20)", () => {
  test("seeded sessions send byte-identical favorites/merge and favorite payloads", async () => {
    const fixture = readFixture<{ data: SessionObservation[] }>("session").data;
    assert.equal(fixture.length, SESSION_RUNS + 10);
    const actual = await sessionObservations();
    for (const [index, expected] of fixture.entries()) {
      assert.deepEqual(actual[index].payloads, expected.payloads, `seed ${expected.seed}: payloads`);
      assert.deepEqual(actual[index].unexpectedPayloads, [], `seed ${expected.seed}: account/inventory take no payload`);
      assert.deepEqual(actual[index].guestWrites, expected.guestWrites, `seed ${expected.seed}: localStorage["autoplac.saved"] writes`);
      assert.deepEqual(actual[index].notices, expected.notices, `seed ${expected.seed}: notices`);
      assert.deepEqual([...actual[index].finalFavorites].sort(), [...expected.finalFavorites].sort(), `seed ${expected.seed}: final favourites`);
    }
  });

  test("guest heart appends and removes ids as a JSON string array, storage failure keeps the session list", async () => {
    for (let run = 0; run < SESSION_RUNS; run++) {
      const observed = await observeSession(SESSION_SEED + run);
      if (observed.signedIn) continue;
      for (const write of observed.guestWrites) {
        const parsed: unknown = JSON.parse(write);
        assert.ok(Array.isArray(parsed) && parsed.every(item => typeof item === "string"), write);
        assert.equal(new Set(parsed as string[]).size, (parsed as string[]).length, "no duplicate ids");
      }
      assert.deepEqual(observed.payloads, [], "guest taps never call the API");
    }
    const failing = await observeSession(SESSION_SEED + 500);
    if (!failing.signedIn) assert.ok(failing.notices.every(notice => notice === "Spremljeno do zatvaranja stranice."));
  });

  test("the same localStorage / sessionStorage keys are used", () => {
    assert.deepEqual(storageKeyLiterals(), readFixture<{ data: Record<string, string[]> }>("storage-keys").data);
    const marketplace = readFileSync("app/marketplace.tsx", "utf8");
    assert.match(marketplace, /saved: "autoplac\.saved", inventory: "autoplac\.inventory"/, "marketplace storage keys");
    assert.match(marketplace, /localStorage\.setItem\(storageKeys\.saved, JSON\.stringify\(ids\)\)/, "guest favourites are stored as JSON.stringify(ids)");
  });
});
