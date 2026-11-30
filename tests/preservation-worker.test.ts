// Property 2 / Property 8: Preservation - worker redirects, 404s, shell fallback and headers.
// **Validates: Requirements 3.8, 3.19**
//
// Runs worker/index.mjs with a fake ASSETS binding and no DB (one case adds a D1 stand-in that
// knows one live UUID, the only way the /oglas/<uuid> shell branch is reachable).
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFixture, workerObservations, WORKER_REQUESTS, type WorkerObservation } from "./support/observe";

const header = (item: WorkerObservation, name: string) => item.headers.find(([key]) => key === name)?.[1] ?? null;

describe("preservation-worker: responses equal the F baseline (3.8, 3.19)", () => {
  test("every request gives the recorded status, headers and body", async () => {
    const fixture = readFixture<{ data: WorkerObservation[] }>("worker").data;
    assert.equal(fixture.length, WORKER_REQUESTS.length);
    const actual = await workerObservations();
    for (const [index, expected] of fixture.entries()) assert.deepEqual(actual[index], expected, expected.request);
  });

  test("legacy URLs answer with 301 to the same targets", async () => {
    const byRequest = new Map((await workerObservations()).map(item => [item.request, item]));
    const expect301 = {
      "GET /?oglas=bmw-320d-g20-m-sport-xdrive-2021-zagreb-g20": "/oglas/bmw-320d-g20-m-sport-xdrive-2021-zagreb-g20",
      "GET /oglasi/audi-a4?izvor=stari": "/oglas/audi-a4?izvor=stari",
      "GET /rabljena-vozila/grad/zagreb?sortiranje=lowest": "/grad/zagreb?sortiranje=lowest",
      "GET /uvjeti-koristenja": "/opci-uvjeti",
      "GET /privatnost?ref=footer": "/politika-privatnosti?ref=footer",
    };
    for (const [request, location] of Object.entries(expect301)) {
      const item = byRequest.get(request)!;
      assert.equal(item.status, 301, request);
      assert.equal(header(item, "location"), location, request);
    }
  });

  test("unknown detail slugs get the noindex 404, /oglas/* shell fallbacks carry noindex", async () => {
    const byRequest = new Map((await workerObservations()).map(item => [item.request, item]));
    const missing = byRequest.get("GET /oglas/nepostojeci-oglas")!;
    assert.equal(missing.status, 404);
    assert.ok(missing.noindex);
    assert.equal(header(missing, "cache-control"), "no-store");
    assert.equal(byRequest.get("HEAD /oglas/nepostojeci-oglas")!.status, 404);
    assert.equal(byRequest.get("GET /oglas/1b4e28ba-2fa1-41d2-883f-0016d3cca427")!.status, 404, "UUID without DB");
    for (const request of ["GET /oglas/", "GET /oglas/1b4e28ba-2fa1-41d2-883f-0016d3cca427 (DB)"]) {
      const shell = byRequest.get(request)!;
      assert.equal(shell.status, 200, request);
      assert.ok(shell.noindex, `${request} must be noindex`);
    }
    const account = byRequest.get("GET /racun")!;
    assert.equal(account.status, 200);
    assert.equal(account.noindex, false, "non-listing shell routes are not marked noindex");
  });

  test("security headers and CSP are on every response", async () => {
    const fixture = readFixture<{ data: WorkerObservation[] }>("worker").data;
    const csp = header(fixture[0], "content-security-policy");
    assert.ok(csp && csp.includes("default-src 'self'"));
    for (const item of await workerObservations()) {
      assert.equal(header(item, "content-security-policy"), csp, item.request);
      for (const name of ["x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy", "x-xss-protection", "content-security-policy-report-only"]) {
        assert.equal(header(item, name), header(fixture[0], name), `${item.request}: ${name}`);
      }
    }
  });
});
