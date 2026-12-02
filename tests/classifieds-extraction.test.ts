import assert from "node:assert/strict";
import { test } from "node:test";
import { parseClassifieds } from "../src/lib/classifieds-parse";
import { equipmentFor, equipmentId } from "../src/data/equipment-catalog";
import { evaluateMarketPrice, valuationInputFromVehicle } from "../src/lib/price-engine";

const ad = `Audi A6 45TDI quattro
Osnovne informacije
Marka automobila
Audi
Model automobila
A6
Tip automobila
45TDI
Vrsta motora
Diesel
Vrsta pogona: Prednji
Godina proizvodnje: 2019.
Registriran do: 03/2027
Radni obujam: 2967 cm3
Prijeđeni kilometri: 110.000 km
Snaga motora: 170 kW
Metalik boja: Metalik
Dodatna oprema
Virtual Cockpit
Matrix LED
Opis oglasa
DOSTUPNO ODMAH!
Prva registracija 5/2020. Vozilo ima 48V mild-hybrid sustav i servisnu knjigu.
Servis upravo napravljen. Moguća zamjena za jeftinije vozilo.
Panorama, grijanje sjedala, rikverc kamera, ACC i električni prtljažnik.
Cijena s PDV-om. Pisano jamstvo 12 mjeseci uz nadoplatu.
Kontakt: 091/216-0909 ili https://example.com/vozila.
Slični oglasi
Novi auto uz jamstvo uključeno u cijenu
`;

const edgeParserPath = "../supabase/functions/_shared/parse.ts";
for (const [name, parse] of [
  ["web", async (text: string) => parseClassifieds(text).vehicle],
  ["edge", async (text: string) => (await import(edgeParserPath)).parseListing(text).vehicle as ReturnType<typeof parseClassifieds>["vehicle"]],
] as const) {
  test(`${name} imports source specs, seller notes, proofs and catalog equipment`, async () => {
    const vehicle = await parse(ad);
    assert.equal(vehicle.fuel, "Dizel");
    assert.equal(vehicle.drive, "4×4");
    assert.equal(vehicle.variant, "45TDI");
    assert.equal(vehicle.cylinders, 6);
    assert.equal(vehicle.colorFinish, "Metalik");
    assert.equal(vehicle.firstRegistration, "2020-03");
    assert.equal(vehicle.registrationUntil, "03/2027");
    assert.match(vehicle.description, /DOSTUPNO ODMAH![\s\S]*Servis upravo napravljen\. Moguća zamjena[\s\S]*jamstvo 12 mjeseci uz nadoplatu\./);
    assert.doesNotMatch(vehicle.description, /091|https|Slični oglasi/);
    assert.deepEqual(vehicle.flags, ["pdv", "cvh"]);
    assert.deepEqual(vehicle.valueProofs, ["service-major"]);
    const options = equipmentFor({ make: vehicle.make!, model: vehicle.model!, date: vehicle.firstRegistration, variant: vehicle.variant, fuel: vehicle.fuel });
    const selectedIds = options.filter(option => vehicle.equipment.map(equipmentId).includes(option.id)).map(option => option.id);
    for (const label of ["Pogon 4×4 / AWD", "Panoramski krov", "Digitalni kokpit", "Matrix LED", "Grijana sjedala", "Kamera za vožnju unatrag", "Adaptivni tempomat", "Električna vrata prtljažnika"]) {
      assert.ok(selectedIds.includes(equipmentId(label)), label);
    }
    assert.ok(vehicle.trim!.split(" • ").length >= 3 && vehicle.trim!.split(" • ").length <= 6);
    const valuation = evaluateMarketPrice(valuationInputFromVehicle({
      make: vehicle.make!, model: vehicle.model!, kw: vehicle.kw!, km: vehicle.km!, gear: "Automatski", fuel: "Dizel",
      date: vehicle.firstRegistration, variant: vehicle.variant, drive: vehicle.drive, catalogEquipment: selectedIds,
    }));
    assert.ok(valuation.equipmentCount > 1);
  });
}
