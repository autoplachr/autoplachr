// Property 2: Preservation - deal pill, warm tag and CarImage source order are unchanged.
// **Validates: Requirements 3.10, 3.11**
//
// The CarImage recover() sequence (local copy -> remote -> placeholder after an error) needs a
// real <img> error event and React effects, which are not reachable from node without
// refactoring CarImage. That part is covered by the `photo-fallback` VISUAL_FLOWS step in
// scripts/visual-check.mjs and the reduced-motion visual baseline; this file covers the
// initial source choice, de-duplication and the priority / lazy split.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { freezeDate } from "./support/clock";
import {
  BADGE_RUNS, BADGE_SEED, badgeObservations, badgeVehicle, observeBadge, photoObservations, readFixture,
  type BadgeObservation, type PhotoObservation,
} from "./support/observe";
import { forAll } from "./support/gen";
import { marketValuation } from "../app/catalog";

freezeDate();

function registrationTag(value: string | undefined) {
  const reg = value?.trim() ?? "";
  const iso = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(reg);
  const slash = /^(\d{1,2})[./](\d{4})\.?$/.exec(reg);
  if (iso) return `Reg. ${iso[2]}/${iso[1]}`;
  if (slash) return `Reg. ${slash[1].padStart(2, "0")}/${slash[2]}`;
  return null;
}

describe("preservation-badges: deal pill and warm tag (3.10)", () => {
  test("seed and generated vehicles render the recorded pill and tag", () => {
    const fixture = readFixture<{ data: BadgeObservation[] }>("badges").data;
    assert.deepEqual(badgeObservations(), fixture);
  });

  test("deal pill only when meetsPublicBadge && showPriceBadge === true, thresholds 5 % / 10 %", async () => {
    await forAll(BADGE_RUNS, BADGE_SEED + 1, g => {
      const vehicle = badgeVehicle(g);
      const valuation = marketValuation(vehicle);
      const observed = observeBadge(vehicle);
      const eligible = vehicle.showPriceBadge === true && vehicle.price > 0 && valuation.meetsPublicBadge;
      assert.equal(observed.deal !== null, eligible, `pill shown=${observed.deal !== null}, eligible=${eligible}`);
      assert.equal(observed.renderedDeal, observed.deal?.label ?? null, "rendered pill matches dealPill()");
      if (vehicle.price > 0) assert.equal(valuation.meetsPublicBadge, vehicle.price * 100 <= valuation.medianMarketPrice * 95, "5 % threshold");
      if (observed.deal) {
        const strong = vehicle.price * 100 <= valuation.medianMarketPrice * 90;
        assert.equal(observed.deal.label, strong ? "Odlična cijena" : "Dobra cijena", "10 % threshold");
        assert.equal(observed.deal.strong, strong);
      }
    });
  });

  test("warm tag only for a real Reg. MM/YYYY or the pdv flag", async () => {
    await forAll(BADGE_RUNS, BADGE_SEED + 2, g => {
      const vehicle = badgeVehicle(g);
      const observed = observeBadge(vehicle);
      const expected = registrationTag(vehicle.registrationUntil) ?? (vehicle.flags.includes("pdv") ? "PDV (R1)" : null);
      assert.equal(observed.renderedTag, expected, `registrationUntil=${JSON.stringify(vehicle.registrationUntil)} flags=${vehicle.flags.join(",")}`);
    });
  });
});

describe("preservation-photos: CarImage source order and loading split (3.11)", () => {
  test("initial source is the local backup first, remote second, de-duplicated, placeholder when none", () => {
    const fixture = readFixture<{ data: PhotoObservation[] }>("photos").data;
    const actual = photoObservations();
    assert.deepEqual(actual, fixture);
    const by = new Map(actual.map(item => [item.name, item]));
    assert.equal(by.get("backup+remote")!.imgSrc, "/cars/commons/a.webp");
    assert.equal(by.get("remote only")!.imgSrc, "https://upload.wikimedia.org/b.jpg");
    assert.equal(by.get("backup equals src")!.imgSrc, "/cars/commons/d.webp");
    assert.equal(by.get("no photo")!.placeholder, true);
  });

  test("priority photos preload without lazy loading, every other photo is lazy + async with a shimmer", () => {
    for (const item of photoObservations().filter(photo => photo.imgSrc)) {
      const eager = item.name.endsWith("eager");
      assert.equal(item.lazy, !eager, item.name);
      assert.equal(item.preload, eager, item.name);
      assert.equal(item.shimmer, !eager, item.name);
      assert.equal(item.asyncDecoding, true, item.name);
    }
  });
});
