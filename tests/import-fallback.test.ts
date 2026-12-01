// Regression guard: importer must surface real error bodies, never the generic Supabase string.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { isUsableImport, readImportError } from "../app/classifieds-import";

describe("importer error unwrapping", () => {
  test("reads the real message from a Supabase FunctionsHttpError context", async () => {
    const response = new Response(JSON.stringify({ message: "Prijavite se za uvoz oglasa." }), { status: 401 });
    const error = Object.assign(new Error("Edge Function returned a non-2xx status code"), { context: response });
    assert.equal(await readImportError(error), "Prijavite se za uvoz oglasa.");
  });

  test("never surfaces the generic FunctionsHttpError message", async () => {
    const error = Object.assign(new Error("Edge Function returned a non-2xx status code"), { context: new Response("") });
    assert.equal(await readImportError(error), "Uvoz trenutno nije dostupan.");
  });

  test("a URL import without photos is not usable; pasted text without photos is", () => {
    const vehicle = { make: "BMW", model: "320d" } as never;
    assert.equal(isUsableImport({ vehicle }, { url: "https://www.njuskalo.hr/auti/x" }), false);
    assert.equal(isUsableImport({ vehicle, photos: [{ src: "https://example.test/a.jpg" }] as never }, { url: "https://www.njuskalo.hr/auti/x" }), true);
    assert.equal(isUsableImport({ vehicle }, { rawContent: "BMW 320d" }), true);
    assert.equal(isUsableImport({ vehicle, blocked: true, message: "blocked" }, { rawContent: "BMW 320d" }), false);
  });
});
